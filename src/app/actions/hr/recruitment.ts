"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";
import { createStaff } from "@/app/dashboard/human-resources/employees/directory/actions";
import type { Department, Prisma } from "@prisma/client";

/*
 * HR > Recruitment. Everything is scoped to the signed-in school (getActor().tenantId).
 *
 * Job opening status values: "Active" (shown as Open), "Draft", "Closed". "Active" is the schema default and is
 * what Employees layout stats and the API overview count as an open position.
 * Applicant stages: Applied -> Shortlisted -> Interview -> Offered -> Hired | Rejected.
 * Onboarding has no applicant/staff columns yet, so `steps` holds { applicantId, staffId, items: Step[] }.
 */

const DEPARTMENTS: Department[] = ["ACADEMICS", "ADMINISTRATION", "TRANSPORT", "KITCHEN", "SUPPORT"];
const JOB_TYPES = ["Full-Time", "Part-Time", "Contract", "Internship"];
const JOB_STATUSES = ["Active", "Draft", "Closed"];
const OPEN_STATUSES = ["Active", "Open", "ACTIVE", "OPEN"];
const STAGES = ["Applied", "Shortlisted", "Interview", "Offered", "Hired", "Rejected"];
const INTERVIEW_STATUSES = ["Scheduled", "Completed", "Passed", "Rejected", "Canceled"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9 ]{9,15}$/;
const TX = { maxWait: 15000, timeout: 30000 };

type Errors = Record<string, string>;
type Fail = { success: false; error: string; fieldErrors?: Errors };

function fail(error: string, fieldErrors?: Errors): Fail {
  return { success: false, error, fieldErrors };
}

function errMessage(error: unknown) {
  const e = error as { code?: string; message?: string };
  if (e?.code === "P2002") return "A record with these details already exists.";
  return e?.message || "Something went wrong.";
}

/** Older rows used other stage names; show them in the current pipeline. */
function normalizeStage(s: string) {
  if (s === "Reviewing") return "Shortlisted";
  if (s === "Interviewing") return "Interview";
  return STAGES.includes(s) ? s : "Applied";
}

/* ------------------------------------------------------------------ layout stats */

export async function getRecruitmentLayoutStats() {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  try {
    const [activeOpenings, totalApplicants, scheduledInterviews, onboardings] = await Promise.all([
      prisma.jobOpening.count({ where: { tenantId, status: { in: OPEN_STATUSES } } }),
      prisma.applicant.count({ where: { tenantId, status: { notIn: ["Hired", "Rejected"] } } }),
      prisma.interview.count({ where: { tenantId, status: "Scheduled", scheduledDate: { gte: new Date() } } }),
      prisma.onboarding.findMany({ where: { tenantId }, select: { progress: true } }),
    ]);
    return { activeOpenings, totalApplicants, scheduledInterviews, inOnboarding: onboardings.filter((o) => o.progress < 100).length };
  } catch (error) {
    console.error("getRecruitmentLayoutStats failed:", error);
    return { activeOpenings: 0, totalApplicants: 0, scheduledInterviews: 0, inOnboarding: 0 };
  }
}

/* ------------------------------------------------------------------ job openings */

export type JobInput = { title: string; department: string; type: string; location: string; status: string };

async function jobRow(tenantId: string, id: string) {
  const j = await prisma.jobOpening.findFirst({
    where: { id, tenantId },
    include: { applicants: { select: { id: true, status: true } } },
  });
  return j;
}

export async function getJobOpenings() {
  const actor = await getActor();
  const jobs = await prisma.jobOpening.findMany({
    where: { tenantId: actor.tenantId },
    orderBy: { createdAt: "desc" },
    include: { applicants: { select: { id: true, status: true } } },
  });
  const names = await userNames(actor.tenantId, jobs.map((j) => j.createdById));
  return jobs.map((j) => ({ ...j, createdByName: j.createdById ? names.get(j.createdById) ?? null : null }));
}

function validateJob(input: JobInput) {
  const errors: Errors = {};
  const title = (input.title || "").trim();
  const location = (input.location || "").trim();
  const department = (input.department || "").toUpperCase();
  if (!title) errors.title = "Job title is required.";
  else if (title.length > 120) errors.title = "Keep the title under 120 characters.";
  if (!location) errors.location = "Location is required.";
  if (!DEPARTMENTS.includes(department as Department)) errors.department = "Choose a department.";
  if (!JOB_TYPES.includes(input.type)) errors.type = "Choose an employment type.";
  if (!JOB_STATUSES.includes(input.status)) errors.status = "Choose a status.";
  return { errors, values: { title, location, department: department as Department, type: input.type, status: input.status } };
}

export async function createJobOpening(input: JobInput) {
  const actor = await getActor();
  try {
    const { errors, values } = validateJob(input);
    if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", errors);
    const dup = await prisma.jobOpening.findFirst({
      where: { tenantId: actor.tenantId, title: { equals: values.title, mode: "insensitive" }, status: { in: [...OPEN_STATUSES, "Draft"] } },
      select: { id: true },
    });
    if (dup) return fail("Please fix the highlighted fields.", { title: "An open or draft posting with this title already exists." });
    // JobOpening.department is the role's department, so ownership is stamped by hand (no stampCreate spread).
    const job = await prisma.jobOpening.create({
      data: { tenantId: actor.tenantId, ...values, createdById: actor.userId, updatedById: actor.userId },
    });
    await audit(actor, "CREATE", "JobOpening", job.id, { title: job.title, status: job.status });
    return { success: true as const, data: { ...(await jobRow(actor.tenantId, job.id))!, createdByName: actor.name }, message: `"${job.title}" posted.` };
  } catch (error) {
    console.error("createJobOpening failed:", error);
    return fail(errMessage(error));
  }
}

export async function updateJobOpening(id: string, input: JobInput) {
  const actor = await getActor();
  try {
    const current = await prisma.jobOpening.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!current) return fail("Job opening not found in this school.");
    const { errors, values } = validateJob(input);
    if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", errors);
    await prisma.jobOpening.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...values, updatedById: actor.userId } });
    const changed = (Object.keys(values) as (keyof typeof values)[]).filter((k) => String(current[k] ?? "") !== String(values[k]));
    await audit(actor, "UPDATE", "JobOpening", id, { changed, status: values.status });
    const row = await jobRow(actor.tenantId, id);
    return { success: true as const, data: row!, message: `"${values.title}" saved.` };
  } catch (error) {
    console.error("updateJobOpening failed:", error);
    return fail(errMessage(error));
  }
}

export async function deleteJobOpening(id: string) {
  const actor = await getActor();
  try {
    const job = await prisma.jobOpening.findFirst({ where: { id, tenantId: actor.tenantId }, include: { _count: { select: { applicants: true } } } });
    if (!job) return fail("Job opening not found in this school.");
    // Deleting would cascade-delete every applicant and interview; keep the history and close the posting instead.
    if (job._count.applicants > 0) {
      return fail(`"${job.title}" has ${job._count.applicants} applicant(s). Set its status to Closed instead of deleting it.`);
    }
    await prisma.jobOpening.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "JobOpening", id, { title: job.title });
    return { success: true as const, message: `"${job.title}" deleted.` };
  } catch (error) {
    console.error("deleteJobOpening failed:", error);
    return fail(errMessage(error));
  }
}

/* ------------------------------------------------------------------ applicants */

const applicantInclude = {
  jobOpening: { select: { id: true, title: true, department: true, status: true } },
  interviews: { select: { id: true, scheduledDate: true, status: true }, orderBy: { scheduledDate: "desc" as const } },
} satisfies Prisma.ApplicantInclude;

async function applicantRow(tenantId: string, id: string) {
  const a = await prisma.applicant.findFirst({ where: { id, tenantId }, include: applicantInclude });
  return a ? { ...a, status: normalizeStage(a.status) } : null;
}

export async function getApplicantsData() {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const [applicants, jobs, onboardings, staffNumbers] = await Promise.all([
    prisma.applicant.findMany({ where: { tenantId }, include: applicantInclude, orderBy: { createdAt: "desc" } }),
    prisma.jobOpening.findMany({ where: { tenantId }, orderBy: { title: "asc" }, select: { id: true, title: true, status: true, department: true } }),
    prisma.onboarding.findMany({ where: { tenantId }, select: { id: true, steps: true } }),
    prisma.staff.findMany({ where: { tenantId, employeeNumber: { startsWith: "EMP" } }, select: { employeeNumber: true } }),
  ]);
  const onboardingByApplicant = new Map<string, { onboardingId: string; staffId: string | null }>();
  onboardings.forEach((o) => {
    const meta = readSteps(o.steps);
    if (meta.applicantId) onboardingByApplicant.set(meta.applicantId, { onboardingId: o.id, staffId: meta.staffId });
  });
  const maxNo = staffNumbers.reduce((m, s) => {
    const n = /^EMP(\d+)$/.exec(s.employeeNumber);
    return n ? Math.max(m, Number(n[1])) : m;
  }, 1000);
  return {
    applicants: applicants.map((a) => ({ ...a, status: normalizeStage(a.status), onboarding: onboardingByApplicant.get(a.id) ?? null })),
    jobs,
    nextEmployeeNumber: `EMP${maxNo + 1}`,
  };
}

export type ApplicantInput = { firstName: string; lastName: string; email: string; phone?: string; jobOpeningId: string; status?: string };

async function validateApplicant(tenantId: string, input: ApplicantInput, editingId?: string) {
  const errors: Errors = {};
  const firstName = (input.firstName || "").trim();
  const lastName = (input.lastName || "").trim();
  const email = (input.email || "").trim().toLowerCase();
  const phone = (input.phone || "").trim();
  if (!firstName) errors.firstName = "First name is required.";
  if (!lastName) errors.lastName = "Last name is required.";
  if (!email) errors.email = "Email is required.";
  else if (!EMAIL_RE.test(email)) errors.email = "Enter a valid email address.";
  if (phone && !PHONE_RE.test(phone)) errors.phone = "Enter a valid phone number (e.g. 0712345678).";
  const job = input.jobOpeningId
    ? await prisma.jobOpening.findFirst({ where: { id: input.jobOpeningId, tenantId }, select: { id: true, status: true } })
    : null;
  if (!job) errors.jobOpeningId = "Choose a job opening.";
  else if (!editingId && !OPEN_STATUSES.includes(job.status)) errors.jobOpeningId = "This posting is not open for applications.";
  if (job && email && !errors.email) {
    const dup = await prisma.applicant.findFirst({
      where: { tenantId, jobOpeningId: job.id, email: { equals: email, mode: "insensitive" }, ...(editingId ? { NOT: { id: editingId } } : {}) },
      select: { id: true },
    });
    if (dup) errors.email = "This person has already applied for this opening.";
  }
  return { errors, values: { firstName, lastName, email, phone: phone || null, jobOpeningId: input.jobOpeningId } };
}

export async function createApplicant(input: ApplicantInput) {
  const actor = await getActor();
  try {
    const { errors, values } = await validateApplicant(actor.tenantId, input);
    const status = input.status || "Applied";
    if (["Hired"].includes(status) || !STAGES.includes(status)) errors.status = "New applicants start at Applied, Shortlisted, Interview or Offered.";
    if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", errors);
    const a = await prisma.applicant.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...values, status } });
    await audit(actor, "CREATE", "Applicant", a.id, { name: `${a.firstName} ${a.lastName}`, jobOpeningId: a.jobOpeningId });
    return { success: true as const, data: { ...(await applicantRow(actor.tenantId, a.id))!, onboarding: null }, message: `${a.firstName} ${a.lastName} added.` };
  } catch (error) {
    console.error("createApplicant failed:", error);
    return fail(errMessage(error));
  }
}

export async function updateApplicant(id: string, input: ApplicantInput) {
  const actor = await getActor();
  try {
    const current = await prisma.applicant.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!current) return fail("Applicant not found in this school.");
    const { errors, values } = await validateApplicant(actor.tenantId, input, id);
    if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", errors);
    await prisma.applicant.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...values, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "Applicant", id, { changed: (Object.keys(values) as (keyof typeof values)[]).filter((k) => String(current[k] ?? "") !== String(values[k] ?? "")) });
    return { success: true as const, data: (await applicantRow(actor.tenantId, id))!, message: `${values.firstName} ${values.lastName} saved.` };
  } catch (error) {
    console.error("updateApplicant failed:", error);
    return fail(errMessage(error));
  }
}

/** Moves an applicant along the pipeline. Hiring goes through hireApplicant (it creates the staff record). */
export async function updateApplicantStage(id: string, stage: string) {
  const actor = await getActor();
  try {
    if (!STAGES.includes(stage)) return fail("Unknown stage.");
    if (stage === "Hired") return fail("Use Hire to hire an applicant (it creates the staff record and onboarding checklist).");
    const current = await prisma.applicant.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!current) return fail("Applicant not found in this school.");
    if (current.status === "Hired") return fail(`${current.firstName} ${current.lastName} is already hired; manage them in Onboarding / Employees.`);
    await prisma.applicant.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status: stage, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "Applicant", id, { stage: { from: current.status, to: stage } });
    return { success: true as const, data: (await applicantRow(actor.tenantId, id))!, message: `${current.firstName} ${current.lastName} moved to ${stage}.` };
  } catch (error) {
    console.error("updateApplicantStage failed:", error);
    return fail(errMessage(error));
  }
}

export async function deleteApplicant(id: string) {
  const actor = await getActor();
  try {
    const a = await prisma.applicant.findFirst({ where: { id, tenantId: actor.tenantId }, include: { _count: { select: { interviews: true } } } });
    if (!a) return fail("Applicant not found in this school.");
    if (a.status === "Hired") return fail(`${a.firstName} ${a.lastName} was hired; their record is kept for the hiring history.`);
    await prisma.applicant.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Applicant", id, { name: `${a.firstName} ${a.lastName}`, interviewsRemoved: a._count.interviews });
    return { success: true as const, message: `${a.firstName} ${a.lastName} deleted${a._count.interviews ? ` with ${a._count.interviews} interview(s)` : ""}.` };
  } catch (error) {
    console.error("deleteApplicant failed:", error);
    return fail(errMessage(error));
  }
}

/* ------------------------------------------------------------------ hiring -> staff + onboarding */

type Step = { name: string; completed: boolean; icon: string };
type StepsMeta = { applicantId: string | null; staffId: string | null; email: string | null; phone: string | null; items: Step[] };

const DEFAULT_STEPS = (): Step[] => [
  { name: "Offer Accepted", completed: true, icon: "CheckCircle2" },
  { name: "Documents", completed: false, icon: "FileText" },
  { name: "Background Check", completed: false, icon: "ShieldCheck" },
  { name: "IT Setup", completed: false, icon: "Laptop" },
  { name: "Orientation", completed: false, icon: "Users" },
];

function readSteps(raw: Prisma.JsonValue): StepsMeta {
  if (Array.isArray(raw)) return { applicantId: null, staffId: null, email: null, phone: null, items: raw as unknown as Step[] };
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<StepsMeta>;
  return {
    applicantId: o.applicantId ?? null,
    staffId: o.staffId ?? null,
    email: o.email ?? null,
    phone: o.phone ?? null,
    items: Array.isArray(o.items) ? o.items : [],
  };
}

function progressOf(items: Step[]) {
  return items.length ? Math.round((items.filter((s) => s.completed).length / items.length) * 100) : 0;
}

export type HireInput = {
  startDate: string;
  jobTitle: string;
  department: string;
  createStaff: boolean;
  employeeNumber?: string;
  gender?: string;
};

/**
 * Hires an applicant: optionally creates the Staff record (Employees > Directory createStaff, same validation and
 * login-account handling), marks the applicant Hired and opens an onboarding checklist linked to both.
 */
export async function hireApplicant(applicantId: string, input: HireInput) {
  const actor = await getActor();
  try {
    const a = await prisma.applicant.findFirst({ where: { id: applicantId, tenantId: actor.tenantId }, include: { jobOpening: true } });
    if (!a) return fail("Applicant not found in this school.");
    if (a.status === "Hired") return fail(`${a.firstName} ${a.lastName} is already hired.`);
    const errors: Errors = {};
    const start = new Date(input.startDate);
    if (!input.startDate || isNaN(start.getTime())) errors.startDate = "Start date is required.";
    const jobTitle = (input.jobTitle || "").trim();
    if (!jobTitle) errors.jobTitle = "Job title is required.";
    const department = (input.department || "").toUpperCase() as Department;
    if (!DEPARTMENTS.includes(department)) errors.department = "Choose a department.";
    if (input.createStaff && !(input.employeeNumber || "").trim()) errors.employeeNumber = "Staff number is required.";
    if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", errors);

    let staffId: string | null = null;
    let staffMessage = "";
    if (input.createStaff) {
      const res = await createStaff({
        firstName: a.firstName,
        lastName: a.lastName,
        jobTitle,
        department,
        employeeNumber: input.employeeNumber || "",
        email: a.email,
        phone: a.phone || "",
        gender: input.gender || "",
        hireDate: input.startDate,
      });
      if (!res.success) {
        const fe = (res as { fieldErrors?: Errors }).fieldErrors;
        return fail(fe ? `Staff record not created: ${Object.values(fe).join(" ")}` : res.error, fe);
      }
      staffId = res.data?.id ?? null;
      staffMessage = ` ${res.message}`;
    }

    const meta: StepsMeta = { applicantId: a.id, staffId, email: a.email, phone: a.phone, items: DEFAULT_STEPS() };
    const onboarding = await prisma.$transaction(async (tx) => {
      await tx.applicant.updateMany({ where: { id: a.id, tenantId: actor.tenantId }, data: { status: "Hired", ...stampUpdate(actor) } });
      return tx.onboarding.create({
        data: {
          tenantId: actor.tenantId,
          name: `${a.firstName} ${a.lastName}`,
          role: jobTitle,
          department,
          startDate: start,
          progress: progressOf(meta.items),
          steps: meta as unknown as Prisma.InputJsonValue,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });
    }, TX);
    await audit(actor, "UPDATE", "Applicant", a.id, { stage: { from: a.status, to: "Hired" }, staffId });
    await audit(actor, "CREATE", "Onboarding", onboarding.id, { name: onboarding.name, applicantId: a.id, staffId });
    return {
      success: true as const,
      data: { ...(await applicantRow(actor.tenantId, a.id))!, onboarding: { onboardingId: onboarding.id, staffId } },
      message: `${a.firstName} ${a.lastName} hired; onboarding checklist opened.${staffMessage}`,
    };
  } catch (error) {
    console.error("hireApplicant failed:", error);
    return fail(errMessage(error));
  }
}

/* ------------------------------------------------------------------ interviews */

const interviewInclude = {
  applicant: { select: { id: true, firstName: true, lastName: true, status: true, jobOpening: { select: { id: true, title: true } } } },
  staff: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.InterviewInclude;

export async function getInterviewsData() {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const [interviews, applicants, staff] = await Promise.all([
    prisma.interview.findMany({ where: { tenantId }, include: interviewInclude, orderBy: { scheduledDate: "desc" } }),
    prisma.applicant.findMany({
      where: { tenantId, status: { notIn: ["Hired", "Rejected"] } },
      select: { id: true, firstName: true, lastName: true, status: true, jobOpening: { select: { id: true, title: true } } },
      orderBy: { firstName: "asc" },
    }),
    prisma.staff.findMany({
      where: { tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } },
      select: { id: true, firstName: true, lastName: true, jobTitle: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ]);
  return { interviews, applicants, staff };
}

export type InterviewInput = { applicantId: string; staffId: string; scheduledDate: string; status: string; feedback?: string };

async function validateInterview(tenantId: string, input: InterviewInput, current?: { scheduledDate: Date }) {
  const errors: Errors = {};
  const applicant = input.applicantId
    ? await prisma.applicant.findFirst({ where: { id: input.applicantId, tenantId }, select: { id: true, status: true, firstName: true, lastName: true } })
    : null;
  if (!applicant) errors.applicantId = "Choose an applicant.";
  const staff = input.staffId
    ? await prisma.staff.findFirst({ where: { id: input.staffId, tenantId, status: { in: ["ACTIVE", "ON_LEAVE"] } }, select: { id: true } })
    : null;
  if (!staff) errors.staffId = "Choose an interviewer from this school's staff.";
  const when = new Date(input.scheduledDate);
  if (!input.scheduledDate || isNaN(when.getTime())) errors.scheduledDate = "Date and time are required.";
  else {
    const dateChanged = !current || current.scheduledDate.getTime() !== when.getTime();
    if (dateChanged && input.status === "Scheduled" && when.getTime() < Date.now() - 60000) errors.scheduledDate = "The interview cannot be scheduled in the past.";
  }
  if (!INTERVIEW_STATUSES.includes(input.status)) errors.status = "Choose a status.";
  const feedback = (input.feedback || "").trim() || null;
  return { errors, applicant, values: { applicantId: input.applicantId, staffId: input.staffId, scheduledDate: when, status: input.status, feedback } };
}

export async function createInterview(input: InterviewInput) {
  const actor = await getActor();
  try {
    const { errors, values, applicant } = await validateInterview(actor.tenantId, { ...input, status: "Scheduled" });
    if (applicant && ["Hired", "Rejected"].includes(applicant.status)) errors.applicantId = `This applicant is already ${applicant.status}.`;
    if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", errors);
    const clash = await prisma.interview.findFirst({
      where: { tenantId: actor.tenantId, staffId: values.staffId, status: "Scheduled", scheduledDate: values.scheduledDate },
      select: { id: true },
    });
    if (clash) return fail("Please fix the highlighted fields.", { staffId: "This interviewer already has an interview at that time." });
    const iv = await prisma.$transaction(async (tx) => {
      const row = await tx.interview.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...values } });
      // Scheduling moves early-stage applicants to the Interview stage.
      if (applicant && ["Applied", "Shortlisted", "Reviewing"].includes(applicant.status)) {
        await tx.applicant.updateMany({ where: { id: applicant.id, tenantId: actor.tenantId }, data: { status: "Interview", ...stampUpdate(actor) } });
      }
      return row;
    }, TX);
    await audit(actor, "CREATE", "Interview", iv.id, { applicantId: iv.applicantId, staffId: iv.staffId, scheduledDate: iv.scheduledDate });
    const row = await prisma.interview.findFirst({ where: { id: iv.id, tenantId: actor.tenantId }, include: interviewInclude });
    return { success: true as const, data: row!, message: `Interview scheduled for ${applicant!.firstName} ${applicant!.lastName}.` };
  } catch (error) {
    console.error("createInterview failed:", error);
    return fail(errMessage(error));
  }
}

export async function updateInterview(id: string, input: InterviewInput) {
  const actor = await getActor();
  try {
    const current = await prisma.interview.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!current) return fail("Interview not found in this school.");
    const { errors, values } = await validateInterview(actor.tenantId, input, current);
    if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", errors);
    await prisma.interview.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...values, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "Interview", id, { status: { from: current.status, to: values.status }, rescheduled: current.scheduledDate.getTime() !== values.scheduledDate.getTime() });
    const row = await prisma.interview.findFirst({ where: { id, tenantId: actor.tenantId }, include: interviewInclude });
    return { success: true as const, data: row!, message: "Interview saved." };
  } catch (error) {
    console.error("updateInterview failed:", error);
    return fail(errMessage(error));
  }
}

export async function setInterviewStatus(id: string, status: string) {
  const actor = await getActor();
  try {
    if (!INTERVIEW_STATUSES.includes(status)) return fail("Choose a status.");
    const current = await prisma.interview.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!current) return fail("Interview not found in this school.");
    await prisma.interview.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "Interview", id, { status: { from: current.status, to: status } });
    const row = await prisma.interview.findFirst({ where: { id, tenantId: actor.tenantId }, include: interviewInclude });
    return { success: true as const, data: row!, message: `Interview marked ${status}.` };
  } catch (error) {
    console.error("setInterviewStatus failed:", error);
    return fail(errMessage(error));
  }
}

export async function deleteInterview(id: string) {
  const actor = await getActor();
  try {
    const current = await prisma.interview.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!current) return fail("Interview not found in this school.");
    await prisma.interview.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Interview", id, { applicantId: current.applicantId, scheduledDate: current.scheduledDate });
    return { success: true as const, message: "Interview deleted." };
  } catch (error) {
    console.error("deleteInterview failed:", error);
    return fail(errMessage(error));
  }
}

/* ------------------------------------------------------------------ onboarding */

function onboardingView(o: { id: string; name: string; role: string; department: string; startDate: Date; progress: number; steps: Prisma.JsonValue; createdAt: Date }) {
  const meta = readSteps(o.steps);
  return {
    id: o.id,
    name: o.name,
    role: o.role,
    department: o.department,
    startDate: o.startDate,
    progress: o.progress,
    createdAt: o.createdAt,
    steps: meta.items,
    applicantId: meta.applicantId,
    staffId: meta.staffId,
    email: meta.email,
  };
}

export type OnboardingView = ReturnType<typeof onboardingView>;

export async function getOnboardingData() {
  const actor = await getActor();
  const tenantId = actor.tenantId;
  const [rows, hiredApplicants, staffNumbers] = await Promise.all([
    prisma.onboarding.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
    prisma.applicant.findMany({
      where: { tenantId, status: "Hired" },
      select: { id: true, firstName: true, lastName: true, email: true, jobOpening: { select: { title: true, department: true } } },
    }),
    prisma.staff.findMany({ where: { tenantId, employeeNumber: { startsWith: "EMP" } }, select: { employeeNumber: true } }),
  ]);
  const views = rows.map(onboardingView);
  const linked = new Set(views.map((v) => v.applicantId).filter(Boolean));
  const maxNo = staffNumbers.reduce((m, s) => {
    const n = /^EMP(\d+)$/.exec(s.employeeNumber);
    return n ? Math.max(m, Number(n[1])) : m;
  }, 1000);
  return {
    onboardings: views,
    // Hired applicants that have no checklist yet (e.g. hired before this flow existed).
    hiredWithoutOnboarding: hiredApplicants.filter((a) => !linked.has(a.id)),
    nextEmployeeNumber: `EMP${maxNo + 1}`,
  };
}

/** Opens a checklist for an already-hired applicant that has none. */
export async function createOnboarding(input: { applicantId: string; startDate: string; role: string; department: string }) {
  const actor = await getActor();
  try {
    const errors: Errors = {};
    const a = input.applicantId
      ? await prisma.applicant.findFirst({ where: { id: input.applicantId, tenantId: actor.tenantId, status: "Hired" } })
      : null;
    if (!a) errors.applicantId = "Choose a hired applicant.";
    const start = new Date(input.startDate);
    if (!input.startDate || isNaN(start.getTime())) errors.startDate = "Start date is required.";
    const role = (input.role || "").trim();
    if (!role) errors.role = "Role is required.";
    const department = (input.department || "").toUpperCase();
    if (!DEPARTMENTS.includes(department as Department)) errors.department = "Choose a department.";
    if (Object.keys(errors).length) return fail("Please fix the highlighted fields.", errors);
    const existing = await prisma.onboarding.findMany({ where: { tenantId: actor.tenantId }, select: { steps: true } });
    if (existing.some((o) => readSteps(o.steps).applicantId === a!.id)) return fail("This hire already has an onboarding checklist.");
    // Re-link a staff record created earlier for this hire (matched on the login email).
    const staff = await prisma.staff.findFirst({ where: { tenantId: actor.tenantId, user: { email: a!.email.toLowerCase() } }, select: { id: true } });
    const meta: StepsMeta = { applicantId: a!.id, staffId: staff?.id ?? null, email: a!.email, phone: a!.phone, items: DEFAULT_STEPS() };
    const o = await prisma.onboarding.create({
      data: {
        tenantId: actor.tenantId,
        name: `${a!.firstName} ${a!.lastName}`,
        role,
        department,
        startDate: start,
        progress: progressOf(meta.items),
        steps: meta as unknown as Prisma.InputJsonValue,
        createdById: actor.userId,
        updatedById: actor.userId,
      },
    });
    await audit(actor, "CREATE", "Onboarding", o.id, { name: o.name, applicantId: a!.id });
    return { success: true as const, data: onboardingView(o), message: `Onboarding opened for ${o.name}.` };
  } catch (error) {
    console.error("createOnboarding failed:", error);
    return fail(errMessage(error));
  }
}

export async function toggleOnboardingStep(id: string, stepIndex: number) {
  const actor = await getActor();
  try {
    const o = await prisma.onboarding.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!o) return fail("Onboarding record not found in this school.");
    const meta = readSteps(o.steps);
    const step = meta.items[stepIndex];
    if (!step) return fail("Unknown checklist step.");
    step.completed = !step.completed;
    const progress = progressOf(meta.items);
    const steps = (Array.isArray(o.steps) ? meta.items : meta) as unknown as Prisma.InputJsonValue;
    await prisma.onboarding.updateMany({ where: { id, tenantId: actor.tenantId }, data: { steps, progress, updatedById: actor.userId } });
    await audit(actor, "UPDATE", "Onboarding", id, { step: step.name, completed: step.completed, progress });
    const row = await prisma.onboarding.findFirst({ where: { id, tenantId: actor.tenantId } });
    return { success: true as const, data: onboardingView(row!), message: `${step.name} ${step.completed ? "done" : "reopened"} (${progress}%).` };
  } catch (error) {
    console.error("toggleOnboardingStep failed:", error);
    return fail(errMessage(error));
  }
}

/** Creates the Staff record for an onboarding that has none (hired without "create staff record"). */
export async function createStaffFromOnboarding(id: string, input: { employeeNumber: string; email: string; phone?: string; gender?: string }) {
  const actor = await getActor();
  try {
    const o = await prisma.onboarding.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!o) return fail("Onboarding record not found in this school.");
    const meta = readSteps(o.steps);
    if (meta.staffId) return fail("A staff record is already linked to this onboarding.");
    const [firstName, ...rest] = o.name.trim().split(/\s+/);
    const res = await createStaff({
      firstName,
      lastName: rest.join(" "),
      jobTitle: o.role,
      department: o.department.toUpperCase(),
      employeeNumber: input.employeeNumber,
      email: input.email,
      phone: input.phone || "",
      gender: input.gender || "",
      hireDate: o.startDate.toISOString(),
    });
    if (!res.success) {
      const fe = (res as { fieldErrors?: Errors }).fieldErrors;
      return fail(fe ? Object.values(fe).join(" ") : res.error, fe);
    }
    meta.staffId = res.data?.id ?? null;
    meta.email = input.email;
    await prisma.onboarding.updateMany({ where: { id, tenantId: actor.tenantId }, data: { steps: meta as unknown as Prisma.InputJsonValue, updatedById: actor.userId } });
    await audit(actor, "UPDATE", "Onboarding", id, { staffId: meta.staffId });
    const row = await prisma.onboarding.findFirst({ where: { id, tenantId: actor.tenantId } });
    return { success: true as const, data: onboardingView(row!), message: res.message };
  } catch (error) {
    console.error("createStaffFromOnboarding failed:", error);
    return fail(errMessage(error));
  }
}

/** Removes the checklist only; the applicant stays Hired and any staff record is kept. */
export async function removeOnboarding(id: string) {
  const actor = await getActor();
  try {
    const o = await prisma.onboarding.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!o) return fail("Onboarding record not found in this school.");
    await prisma.onboarding.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "Onboarding", id, { name: o.name, progress: o.progress });
    return { success: true as const, message: `Onboarding checklist for ${o.name} removed.` };
  } catch (error) {
    console.error("removeOnboarding failed:", error);
    return fail(errMessage(error));
  }
}
