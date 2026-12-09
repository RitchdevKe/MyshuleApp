"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";

const BASE = "/dashboard/student-life/leadership";

export type ActionResult = { ok: true; message: string; id?: string } | { ok: false; error: string };

const POSITION_CATEGORIES = ["Executive", "Sports", "Welfare", "Academic"];
const POSITION_STATUSES = ["Active", "Vacant", "Suspended"];
const ELECTION_STATUSES = ["Upcoming", "Live", "Completed"];
const ELECTION_AUDIENCES = ["Students", "Staff", "All"];

async function sessionTenantId(): Promise<string> {
  const session = await getSession();
  if (!session?.tenantId) redirect("/login");
  return session.tenantId;
}

function refreshAll() {
  revalidatePath(BASE, "layout");
}

function errMsg(e: unknown, fallback: string) {
  console.error(fallback, e);
  return fallback;
}

/** Students of this school with their current class (latest enrollment). */
async function studentsWithClass(tenantId: string, where: { id?: { in: string[] } } = {}) {
  const rows = await prisma.student.findMany({
    where: { tenantId, ...where },
    select: {
      id: true, firstName: true, lastName: true, admissionNumber: true, gender: true, status: true,
      enrollments: {
        select: { class: { select: { name: true } }, stream: { select: { name: true } }, academicYear: { select: { isActiveYear: true, startDate: true } } },
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return rows.map((s) => {
    const enr = [...s.enrollments].sort((a, b) =>
      Number(b.academicYear.isActiveYear) - Number(a.academicYear.isActiveYear) ||
      b.academicYear.startDate.getTime() - a.academicYear.startDate.getTime()
    )[0];
    return {
      id: s.id,
      name: `${s.firstName} ${s.lastName}`,
      admissionNumber: s.admissionNumber,
      gender: s.gender,
      status: s.status,
      className: enr ? `${enr.class.name}${enr.stream?.name ? ` ${enr.stream.name}` : ""}` : "",
      gradeName: enr?.class.name ?? "",
    };
  });
}

/** Default term label, e.g. "2026 Term 3", from the school's active academic year/term. */
async function defaultTermLabel(tenantId: string) {
  const term = await prisma.academicTerm.findFirst({
    where: { tenantId, isActiveTerm: true },
    select: { name: true, academicYear: { select: { name: true } } },
  });
  if (term) return `${term.academicYear.name} ${term.name}`;
  const year = await prisma.academicYear.findFirst({ where: { tenantId, isActiveYear: true }, select: { name: true } });
  return year?.name ?? String(new Date().getFullYear());
}

// =======================
// Leadership Positions
// =======================

export async function getPositionsPageData() {
  const tenantId = await sessionTenantId();
  const [positions, students, staff, defaultTerm] = await Promise.all([
    prisma.leadershipPosition.findMany({ where: { tenantId }, orderBy: [{ category: "asc" }, { title: "asc" }] }),
    studentsWithClass(tenantId),
    prisma.staff.findMany({
      where: { tenantId, status: "ACTIVE" },
      select: { id: true, firstName: true, lastName: true, jobTitle: true },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
    defaultTermLabel(tenantId),
  ]);
  const names = await userNames(tenantId, positions.map((p) => p.createdById));
  const byId = new Map(students.map((s) => [s.id, s]));
  return {
    positions: positions.map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      studentId: p.studentId,
      supervisorId: p.supervisorId,
      term: p.term,
      status: p.status,
      holder: p.studentId ? byId.get(p.studentId) ?? null : null,
      addedBy: p.createdById ? names.get(p.createdById) ?? null : null,
    })),
    students: students.filter((s) => s.status === "ACTIVE"),
    staff,
    defaultTerm,
  };
}

type PositionInput = { title?: string; category?: string; studentId?: string | null; supervisorId?: string | null; term?: string | null; status?: string };

async function validatePosition(tenantId: string, data: PositionInput, excludeId?: string) {
  const title = (data.title ?? "").trim();
  const category = (data.category ?? "").trim();
  const term = (data.term ?? "").trim() || null;
  const studentId = data.studentId || null;
  const supervisorId = data.supervisorId || null;
  let status = data.status || "Vacant";

  if (!title) return { error: "Position title is required." } as const;
  if (title.length > 100) return { error: "Position title is too long (max 100 characters)." } as const;
  if (!POSITION_CATEGORIES.includes(category)) return { error: "Choose a valid category." } as const;
  if (!POSITION_STATUSES.includes(status)) return { error: "Choose a valid status." } as const;

  // Holder rules: Vacant means no holder; Active/Suspended need a holder.
  if (!studentId) status = "Vacant";
  else if (status === "Vacant") status = "Active";

  if (studentId) {
    const st = await prisma.student.findFirst({ where: { id: studentId, tenantId }, select: { status: true } });
    if (!st) return { error: "Selected student was not found in this school." } as const;
    if (st.status !== "ACTIVE") return { error: "Only active students can hold a leadership position." } as const;
  }
  if (supervisorId) {
    const sf = await prisma.staff.findFirst({ where: { id: supervisorId, tenantId }, select: { id: true } });
    if (!sf) return { error: "Selected supervisor was not found in this school." } as const;
  }

  // Single-holder rule: one post title per term (case-insensitive).
  const dup = await prisma.leadershipPosition.findFirst({
    where: {
      tenantId,
      title: { equals: title, mode: "insensitive" },
      term: term ? { equals: term, mode: "insensitive" } : null,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (dup) return { error: `"${title}" already exists for ${term ?? "this term"}. A post can only have one holder; edit the existing post instead.` } as const;

  return { data: { title, category, term, studentId, supervisorId, status } } as const;
}

export async function createLeadershipPosition(input: PositionInput): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const v = await validatePosition(actor.tenantId, input);
    if ("error" in v) return { ok: false, error: v.error as string };
    const row = await prisma.leadershipPosition.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...v.data } });
    await audit(actor, "CREATE", "LeadershipPosition", row.id, { title: row.title, studentId: row.studentId, status: row.status });
    refreshAll();
    return { ok: true, message: `Position "${row.title}" created.`, id: row.id };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not create the position. Please try again.") };
  }
}

export async function updateLeadershipPosition(id: string, input: PositionInput): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const existing = await prisma.leadershipPosition.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!existing) return { ok: false, error: "Position not found." };
    const v = await validatePosition(actor.tenantId, input, id);
    if ("error" in v) return { ok: false, error: v.error as string };
    await prisma.leadershipPosition.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...v.data, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "LeadershipPosition", id, {
      title: v.data.title,
      fromStudentId: existing.studentId,
      toStudentId: v.data.studentId,
      status: v.data.status,
    });
    refreshAll();
    return { ok: true, message: `Position "${v.data.title}" saved.` };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not save the position. Please try again.") };
  }
}

export async function vacateLeadershipPosition(id: string): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const existing = await prisma.leadershipPosition.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!existing) return { ok: false, error: "Position not found." };
    if (!existing.studentId) return { ok: false, error: "This position is already vacant." };
    await prisma.leadershipPosition.updateMany({
      where: { id, tenantId: actor.tenantId },
      data: { studentId: null, status: "Vacant", ...stampUpdate(actor) },
    });
    await audit(actor, "VACATE", "LeadershipPosition", id, { title: existing.title, previousStudentId: existing.studentId });
    refreshAll();
    return { ok: true, message: `"${existing.title}" is now vacant.` };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not vacate the position.") };
  }
}

export async function deleteLeadershipPosition(id: string): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const existing = await prisma.leadershipPosition.findFirst({ where: { id, tenantId: actor.tenantId }, select: { title: true, studentId: true } });
    if (!existing) return { ok: false, error: "Position not found." };
    await prisma.leadershipPosition.deleteMany({ where: { id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "LeadershipPosition", id, { title: existing.title, studentId: existing.studentId });
    refreshAll();
    return { ok: true, message: `Position "${existing.title}" deleted.` };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not delete the position.") };
  }
}

// =======================
// Elections
// =======================

/** Candidates are stored as "First Last (ADM)"; this recovers the admission number. */
function admissionFromCandidateName(name: string) {
  const m = name.match(/\(([^()]+)\)\s*$/);
  return m ? m[1].trim() : null;
}

export async function getElectionsPageData() {
  const tenantId = await sessionTenantId();
  const [elections, students, positions, activeStudents, activeStaff] = await Promise.all([
    prisma.election.findMany({
      where: { tenantId },
      include: { candidates: { orderBy: [{ role: "asc" }, { votes: "desc" }, { name: "asc" }] } },
      orderBy: { date: "desc" },
    }),
    studentsWithClass(tenantId),
    prisma.leadershipPosition.findMany({ where: { tenantId }, select: { title: true }, orderBy: { title: "asc" } }),
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.staff.count({ where: { tenantId, status: "ACTIVE" } }),
  ]);
  const names = await userNames(tenantId, elections.map((e) => e.createdById));
  return {
    elections: elections.map((e) => ({
      id: e.id,
      title: e.title,
      date: e.date.toISOString(),
      status: e.status,
      audience: e.audience,
      voters: e.voters,
      addedBy: e.createdById ? names.get(e.createdById) ?? null : null,
      candidates: e.candidates.map((c) => ({ id: c.id, name: c.name, role: c.role, votes: c.votes })),
    })),
    students: students.filter((s) => s.status === "ACTIVE").map((s) => ({ id: s.id, name: s.name, admissionNumber: s.admissionNumber, className: s.className })),
    positionTitles: Array.from(new Set(positions.map((p) => p.title))),
    voterDefaults: { Students: activeStudents, Staff: activeStaff, All: activeStudents + activeStaff } as Record<string, number>,
  };
}

type ElectionInput = { title?: string; date?: string; status?: string; audience?: string; voters?: number | string };

function validateElection(data: ElectionInput) {
  const title = (data.title ?? "").trim();
  const status = data.status || "Upcoming";
  const audience = data.audience || "Students";
  const voters = Number(data.voters ?? 0);
  const date = data.date ? new Date(data.date) : null;
  if (!title) return { error: "Election title is required." } as const;
  if (title.length > 120) return { error: "Election title is too long (max 120 characters)." } as const;
  if (!date || isNaN(date.getTime())) return { error: "Enter a valid election date." } as const;
  if (!ELECTION_STATUSES.includes(status)) return { error: "Choose a valid status." } as const;
  if (!ELECTION_AUDIENCES.includes(audience)) return { error: "Choose a valid audience." } as const;
  if (!Number.isInteger(voters) || voters < 0) return { error: "Eligible voters must be a whole number, 0 or more." } as const;
  return { data: { title, date, status, audience, voters } } as const;
}

export async function createElection(input: ElectionInput): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const v = validateElection(input);
    if ("error" in v) return { ok: false, error: v.error as string };
    const dup = await prisma.election.findFirst({ where: { tenantId: actor.tenantId, title: { equals: v.data.title, mode: "insensitive" } }, select: { id: true } });
    if (dup) return { ok: false, error: `An election called "${v.data.title}" already exists.` };
    const row = await prisma.election.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...v.data } });
    await audit(actor, "CREATE", "Election", row.id, { title: row.title, status: row.status });
    refreshAll();
    return { ok: true, message: `Election "${row.title}" created.`, id: row.id };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not create the election.") };
  }
}

export async function updateElection(id: string, input: ElectionInput): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const existing = await prisma.election.findFirst({ where: { id, tenantId: actor.tenantId }, include: { candidates: { select: { votes: true } } } });
    if (!existing) return { ok: false, error: "Election not found." };
    const v = validateElection(input);
    if ("error" in v) return { ok: false, error: v.error as string };
    const dup = await prisma.election.findFirst({
      where: { tenantId: actor.tenantId, id: { not: id }, title: { equals: v.data.title, mode: "insensitive" } },
      select: { id: true },
    });
    if (dup) return { ok: false, error: `An election called "${v.data.title}" already exists.` };
    await prisma.election.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...v.data, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "Election", id, { title: v.data.title, fromStatus: existing.status, toStatus: v.data.status });
    refreshAll();
    return { ok: true, message: `Election "${v.data.title}" saved.` };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not save the election.") };
  }
}

export async function setElectionStatus(id: string, status: string): Promise<ActionResult> {
  try {
    const actor = await getActor();
    if (!ELECTION_STATUSES.includes(status)) return { ok: false, error: "Invalid status." };
    const existing = await prisma.election.findFirst({ where: { id, tenantId: actor.tenantId }, include: { _count: { select: { candidates: true } } } });
    if (!existing) return { ok: false, error: "Election not found." };
    if (status === "Live" && existing._count.candidates === 0) return { ok: false, error: "Add at least one candidate before opening voting." };
    await prisma.election.updateMany({ where: { id, tenantId: actor.tenantId }, data: { status, ...stampUpdate(actor) } });
    await audit(actor, status === "Completed" ? "CLOSE" : "UPDATE", "Election", id, { title: existing.title, fromStatus: existing.status, toStatus: status });
    refreshAll();
    return { ok: true, message: status === "Completed" ? `"${existing.title}" closed.` : status === "Live" ? `Voting opened for "${existing.title}".` : `"${existing.title}" set to ${status}.` };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not change the election status.") };
  }
}

export async function deleteElection(id: string): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const existing = await prisma.election.findFirst({ where: { id, tenantId: actor.tenantId }, select: { title: true } });
    if (!existing) return { ok: false, error: "Election not found." };
    await prisma.election.deleteMany({ where: { id, tenantId: actor.tenantId } }); // candidates cascade
    await audit(actor, "DELETE", "Election", id, { title: existing.title });
    refreshAll();
    return { ok: true, message: `Election "${existing.title}" deleted.` };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not delete the election.") };
  }
}

export async function addElectionCandidate(electionId: string, input: { studentId?: string; role?: string }): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const election = await prisma.election.findFirst({ where: { id: electionId, tenantId: actor.tenantId }, include: { candidates: true } });
    if (!election) return { ok: false, error: "Election not found." };
    if (election.status === "Completed") return { ok: false, error: "This election is closed; candidates can no longer be added." };
    const role = (input.role ?? "").trim();
    if (!input.studentId) return { ok: false, error: "Choose a student." };
    if (!role) return { ok: false, error: "Enter the position the student is contesting." };
    if (role.length > 100) return { ok: false, error: "Position name is too long." };
    const st = await prisma.student.findFirst({
      where: { id: input.studentId, tenantId: actor.tenantId },
      select: { firstName: true, lastName: true, admissionNumber: true, status: true },
    });
    if (!st) return { ok: false, error: "Student not found in this school." };
    if (st.status !== "ACTIVE") return { ok: false, error: "Only active students can stand for election." };
    const name = `${st.firstName} ${st.lastName} (${st.admissionNumber})`;
    if (election.candidates.some((c) => admissionFromCandidateName(c.name) === st.admissionNumber && c.role.toLowerCase() === role.toLowerCase())) {
      return { ok: false, error: `${st.firstName} ${st.lastName} is already a candidate for ${role}.` };
    }
    const row = await prisma.electionCandidate.create({ data: { electionId, name, role, votes: 0, ...stampCreate(actor) } });
    await audit(actor, "CREATE", "ElectionCandidate", row.id, { electionId, name, role });
    refreshAll();
    return { ok: true, message: `${st.firstName} ${st.lastName} added as a candidate for ${role}.`, id: row.id };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not add the candidate.") };
  }
}

async function candidateInTenant(candidateId: string, tenantId: string) {
  return prisma.electionCandidate.findFirst({ where: { id: candidateId, election: { tenantId } }, include: { election: { include: { candidates: true } } } });
}

export async function recordCandidateVotes(candidateId: string, votesInput: number | string): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const cand = await candidateInTenant(candidateId, actor.tenantId);
    if (!cand) return { ok: false, error: "Candidate not found." };
    const votes = Number(votesInput);
    if (!Number.isInteger(votes) || votes < 0) return { ok: false, error: "Votes must be a whole number, 0 or more." };
    if (cand.election.status === "Upcoming") return { ok: false, error: "Open voting (set the election Live) before recording votes." };
    // Votes for one position can't exceed the number of eligible voters.
    if (cand.election.voters > 0) {
      const others = cand.election.candidates.filter((c) => c.id !== cand.id && c.role.toLowerCase() === cand.role.toLowerCase()).reduce((a, c) => a + c.votes, 0);
      if (others + votes > cand.election.voters) {
        return { ok: false, error: `Total votes for ${cand.role} (${others + votes}) would exceed the ${cand.election.voters} eligible voters.` };
      }
    }
    await prisma.electionCandidate.updateMany({ where: { id: candidateId, electionId: cand.electionId }, data: { votes, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "ElectionCandidate", candidateId, { name: cand.name, fromVotes: cand.votes, toVotes: votes });
    refreshAll();
    return { ok: true, message: `Votes for ${cand.name} saved (${votes}).` };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not save the votes.") };
  }
}

export async function deleteElectionCandidate(candidateId: string): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const cand = await candidateInTenant(candidateId, actor.tenantId);
    if (!cand) return { ok: false, error: "Candidate not found." };
    if (cand.election.status === "Completed") return { ok: false, error: "This election is closed; candidates can no longer be removed." };
    await prisma.electionCandidate.deleteMany({ where: { id: candidateId, electionId: cand.electionId } });
    await audit(actor, "DELETE", "ElectionCandidate", candidateId, { name: cand.name, role: cand.role, electionId: cand.electionId });
    refreshAll();
    return { ok: true, message: `${cand.name} removed.` };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not remove the candidate.") };
  }
}

/**
 * For a closed election: for each contested position, the candidate with the most votes
 * becomes the holder of that leadership position (created if it doesn't exist for the current term).
 */
export async function publishElectionResults(electionId: string): Promise<ActionResult> {
  try {
    const actor = await getActor();
    const election = await prisma.election.findFirst({ where: { id: electionId, tenantId: actor.tenantId }, include: { candidates: true } });
    if (!election) return { ok: false, error: "Election not found." };
    if (election.status !== "Completed") return { ok: false, error: "Close the election before publishing winners." };
    if (election.candidates.length === 0) return { ok: false, error: "This election has no candidates." };

    const byRole = new Map<string, typeof election.candidates>();
    for (const c of election.candidates) {
      const k = c.role.trim().toLowerCase();
      byRole.set(k, [...(byRole.get(k) ?? []), c]);
    }

    const term = await defaultTermLabel(actor.tenantId);
    const published: string[] = [];
    const skipped: string[] = [];

    for (const cands of byRole.values()) {
      const role = cands[0].role.trim();
      const sorted = [...cands].sort((a, b) => b.votes - a.votes);
      if (sorted[0].votes === 0) { skipped.push(`${role} (no votes recorded)`); continue; }
      if (sorted[1] && sorted[1].votes === sorted[0].votes) { skipped.push(`${role} (tie)`); continue; }
      const adm = admissionFromCandidateName(sorted[0].name);
      const student = adm ? await prisma.student.findFirst({ where: { tenantId: actor.tenantId, admissionNumber: adm }, select: { id: true, status: true } }) : null;
      if (!student || student.status !== "ACTIVE") { skipped.push(`${role} (winner is not an active student)`); continue; }

      const existing = await prisma.leadershipPosition.findFirst({
        where: { tenantId: actor.tenantId, title: { equals: role, mode: "insensitive" }, term: { equals: term, mode: "insensitive" } },
      }) ?? await prisma.leadershipPosition.findFirst({
        where: { tenantId: actor.tenantId, title: { equals: role, mode: "insensitive" } },
        orderBy: { createdAt: "desc" },
      });

      if (existing) {
        await prisma.leadershipPosition.updateMany({
          where: { id: existing.id, tenantId: actor.tenantId },
          data: { studentId: student.id, status: "Active", term, ...stampUpdate(actor) },
        });
        await audit(actor, "UPDATE", "LeadershipPosition", existing.id, { title: existing.title, fromStudentId: existing.studentId, toStudentId: student.id, source: "election", electionId });
      } else {
        const row = await prisma.leadershipPosition.create({
          data: { tenantId: actor.tenantId, ...stampCreate(actor), title: role, category: "Executive", studentId: student.id, status: "Active", term },
        });
        await audit(actor, "CREATE", "LeadershipPosition", row.id, { title: role, studentId: student.id, source: "election", electionId });
      }
      published.push(`${role}: ${sorted[0].name}`);
    }

    await audit(actor, "PUBLISH", "Election", electionId, { title: election.title, published, skipped });
    refreshAll();
    if (!published.length) return { ok: false, error: `No winners published: ${skipped.join("; ")}.` };
    return { ok: true, message: `Published ${published.length} winner(s): ${published.join("; ")}.${skipped.length ? ` Skipped: ${skipped.join("; ")}.` : ""}` };
  } catch (e) {
    return { ok: false, error: errMsg(e, "Could not publish the results.") };
  }
}

// =======================
// Overview + Reports
// =======================

export async function getLeadershipOverviewData() {
  const tenantId = await sessionTenantId();
  const [positions, elections] = await Promise.all([
    prisma.leadershipPosition.findMany({ where: { tenantId }, orderBy: [{ category: "asc" }, { title: "asc" }] }),
    prisma.election.findMany({ where: { tenantId }, include: { candidates: { select: { votes: true, role: true } } }, orderBy: { date: "desc" } }),
  ]);
  const holderIds = positions.map((p) => p.studentId).filter((x): x is string => !!x);
  const holders = holderIds.length ? await studentsWithClass(tenantId, { id: { in: holderIds } }) : [];
  const byId = new Map(holders.map((s) => [s.id, s]));
  const featured = elections.find((e) => e.status === "Live") ?? elections.find((e) => e.status === "Upcoming") ?? elections[0] ?? null;
  return {
    leaders: positions
      .filter((p) => p.studentId && p.status === "Active")
      .map((p) => ({ id: p.id, role: p.title, category: p.category, name: byId.get(p.studentId!)?.name ?? "Unknown", className: byId.get(p.studentId!)?.className ?? "" })),
    totalPositions: positions.length,
    vacant: positions.filter((p) => p.status === "Vacant").length,
    distinctLeaders: new Set(positions.filter((p) => p.studentId && p.status === "Active").map((p) => p.studentId)).size,
    electionCount: elections.length,
    featured: featured
      ? { id: featured.id, title: featured.title, status: featured.status, date: featured.date.toISOString(), voters: featured.voters, candidates: featured.candidates.length, turnout: turnoutPct(featured.voters, featured.candidates) }
      : null,
  };
}

/** Turnout = ballots cast / eligible voters, ballots = the most votes cast for any single position. */
function turnoutPct(voters: number, candidates: { votes: number; role: string }[]) {
  if (!voters) return 0;
  const perRole = new Map<string, number>();
  candidates.forEach((c) => perRole.set(c.role.toLowerCase(), (perRole.get(c.role.toLowerCase()) ?? 0) + c.votes));
  const ballots = Math.max(0, ...perRole.values());
  return Math.min(100, Math.round((ballots / voters) * 100));
}

export async function getLeadershipReportData() {
  const tenantId = await sessionTenantId();
  const [positions, elections, activeStudents] = await Promise.all([
    prisma.leadershipPosition.findMany({ where: { tenantId }, orderBy: [{ category: "asc" }, { title: "asc" }] }),
    prisma.election.findMany({ where: { tenantId }, include: { candidates: { select: { votes: true, role: true } } }, orderBy: { date: "asc" } }),
    prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
  ]);
  const staff = await prisma.staff.findMany({
    where: { tenantId, id: { in: positions.map((p) => p.supervisorId).filter((x): x is string => !!x) } },
    select: { id: true, firstName: true, lastName: true },
  });
  const staffName = new Map(staff.map((s) => [s.id, `${s.firstName} ${s.lastName}`]));
  const holderIds = positions.map((p) => p.studentId).filter((x): x is string => !!x);
  const holders = holderIds.length ? await studentsWithClass(tenantId, { id: { in: holderIds } }) : [];
  const byId = new Map(holders.map((s) => [s.id, s]));
  const active = positions.filter((p) => p.studentId && p.status === "Active");
  const leaderIds = Array.from(new Set(active.map((p) => p.studentId!)));
  const leaderRows = leaderIds.map((id) => byId.get(id)).filter((x): x is NonNullable<typeof x> => !!x);

  const gradeCounts = new Map<string, number>();
  leaderRows.forEach((s) => gradeCounts.set(s.gradeName || "No class", (gradeCounts.get(s.gradeName || "No class") ?? 0) + 1));

  const completed = elections.filter((e) => e.status === "Completed" && e.voters > 0);
  const avgTurnout = completed.length ? Math.round(completed.reduce((a, e) => a + turnoutPct(e.voters, e.candidates), 0) / completed.length) : null;

  return {
    metrics: {
      totalPositions: positions.length,
      filledPct: positions.length ? Math.round((active.length / positions.length) * 100) : null,
      femalePct: leaderRows.length ? Math.round((leaderRows.filter((s) => s.gender === "FEMALE").length / leaderRows.length) * 100) : null,
      leaders: leaderRows.length,
      activeStudents,
      avgTurnout,
      completedElections: completed.length,
    },
    turnout: elections.map((e) => ({ title: e.title, date: e.date.toISOString(), status: e.status, pct: turnoutPct(e.voters, e.candidates) })),
    grades: Array.from(gradeCounts.entries())
      .map(([label, count]) => ({ label, count, pct: Math.round((count / leaderRows.length) * 100) }))
      .sort((a, b) => b.count - a.count),
    roster: positions.map((p) => ({
      title: p.title,
      category: p.category,
      term: p.term ?? "",
      status: p.status,
      holder: p.studentId ? byId.get(p.studentId)?.name ?? "" : "",
      admissionNumber: p.studentId ? byId.get(p.studentId)?.admissionNumber ?? "" : "",
      className: p.studentId ? byId.get(p.studentId)?.className ?? "" : "",
      supervisor: p.supervisorId ? staffName.get(p.supervisorId) ?? "" : "",
    })),
  };
}
