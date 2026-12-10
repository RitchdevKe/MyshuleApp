"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";
import { fail, okData, text, errMsg, parseDate, studentOptions, findStudent, latestEnrollment, type Result } from "../_lib/server";

/**
 * Welfare sessions share the WelfareSession table with Student Life > Discipline & Welfare (counselling).
 * Rows with category "INTERVENTION" belong to Student Life interventions (structured notes) and are
 * neither listed nor editable here.
 */
const PATH = "/dashboard/operations/health/welfare";
const INTERVENTION = "INTERVENTION";
const STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "REFERRED"];
const include = { student: { select: { firstName: true, lastName: true, ...latestEnrollment } } };
const notIntervention = { category: { not: INTERVENTION } };

type SessionRow = {
  id: string; studentId: string; sessionDate: Date; counselor: string; category: string; notes: string | null; status: string;
  createdAt: Date; createdById: string | null;
  student: { firstName: string; lastName: string; enrollments: { class: { name: string } }[] };
};
const view = (s: SessionRow, names?: Map<string, string>) => ({
  id: s.id,
  studentId: s.studentId,
  studentName: `${s.student.firstName} ${s.student.lastName}`,
  grade: s.student.enrollments[0]?.class?.name ?? "N/A",
  sessionDate: s.sessionDate.toISOString(),
  counselor: s.counselor,
  category: s.category,
  notes: s.notes,
  status: s.status,
  addedBy: s.createdById ? names?.get(s.createdById) ?? null : null,
  createdAt: s.createdAt.toISOString(),
});
export type SessionView = ReturnType<typeof view>;

export async function getWelfareSessions() {
  const tenantId = await requireTenantId();
  const rows = await prisma.welfareSession.findMany({
    where: { tenantId, ...notIntervention },
    include,
    orderBy: { sessionDate: "desc" },
  });
  const names = await userNames(tenantId, rows.map((r) => r.createdById));
  return rows.map((r) => view(r, names));
}

export async function getWelfareStats() {
  const tenantId = await requireTenantId();
  const byStatus = await prisma.welfareSession.groupBy({ by: ["status"], where: { tenantId, ...notIntervention }, _count: { _all: true } });
  const count = (s: string) => byStatus.find((b) => b.status === s)?._count._all ?? 0;
  return {
    totalSessions: byStatus.reduce((n, b) => n + b._count._all, 0),
    openCases: count("OPEN") + count("IN_PROGRESS"),
    resolvedCases: count("RESOLVED"),
    referredCases: count("REFERRED"),
  };
}

export async function getStudentsForDropdown() {
  return studentOptions(await requireTenantId());
}

type SessionInput = { studentId?: string; sessionDate?: string; counselor?: string; category?: string; notes?: string; status?: string };

function clean(data: SessionInput) {
  const counselor = text(data?.counselor, 120);
  const category = text(data?.category, 60);
  if (!counselor) return { error: "Counselor is required." };
  if (!category || category.toUpperCase() === INTERVENTION) return { error: "Select a session type." };
  const sessionDate = data?.sessionDate ? parseDate(data.sessionDate) : new Date();
  if (!sessionDate) return { error: "Session date is not valid." };
  return {
    fields: {
      counselor,
      category,
      sessionDate,
      notes: text(data?.notes, 4000) || null,
      status: STATUSES.includes(String(data?.status)) ? String(data.status) : "OPEN",
    },
  };
}

export async function createWelfareSession(data: SessionInput): Promise<Result<SessionView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const student = await findStudent(actor.tenantId, text(data?.studentId, 64));
    if (!student) return fail("Select a student.");
    const row = await prisma.welfareSession.create({
      data: { tenantId: actor.tenantId, ...stampCreate(actor), studentId: student.id, ...c.fields },
      include,
    });
    await audit(actor, "CREATE", "WelfareSession", row.id, { student: `${student.firstName} ${student.lastName}`, category: row.category, status: row.status, source: "health" });
    revalidatePath(PATH);
    return okData(view(row, new Map([[actor.userId, actor.name]])));
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function updateWelfareSession(id: string, data: SessionInput): Promise<Result<SessionView>> {
  try {
    const c = clean(data);
    if (!c.fields) return fail(c.error!);
    const actor = await getActor();
    const res = await prisma.welfareSession.updateMany({
      where: { id: String(id), tenantId: actor.tenantId, ...notIntervention },
      data: { ...c.fields, ...stampUpdate(actor) },
    });
    if (!res.count) return fail("Session not found.");
    await audit(actor, "UPDATE", "WelfareSession", String(id), { category: c.fields.category, status: c.fields.status, source: "health" });
    const row = await prisma.welfareSession.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, include });
    const names = await userNames(actor.tenantId, [row!.createdById]);
    revalidatePath(PATH);
    return okData(view(row!, names));
  } catch (e) {
    return fail(errMsg(e));
  }
}

export async function deleteWelfareSession(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const row = await prisma.welfareSession.findFirst({
      where: { id: String(id), tenantId: actor.tenantId, ...notIntervention },
      select: { studentId: true, category: true },
    });
    if (!row) return fail("Session not found.");
    await prisma.welfareSession.deleteMany({ where: { id: String(id), tenantId: actor.tenantId, ...notIntervention } });
    await audit(actor, "DELETE", "WelfareSession", String(id), { studentId: row.studentId, category: row.category, source: "health" });
    revalidatePath(PATH);
    return okData(undefined);
  } catch (e) {
    return fail(errMsg(e));
  }
}
