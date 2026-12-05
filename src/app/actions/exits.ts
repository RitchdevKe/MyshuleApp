'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { StudentStatus } from '@prisma/client';
import { requireTenantId } from "@/lib/tenant";
import { getSession } from "@/lib/auth";

/*
 * Exit details (type, date, reason, destination, clearance) have no table of their own yet.
 * Until one is added with a migration, each exit is stored as a StudentDocument of type
 * EXIT_DOC_TYPE whose fileUrl holds the details as JSON. The Documents tab hides these rows.
 * The student's status (ALUMNI / TRANSFERRED) is the source of truth for "has left".
 */
const EXIT_DOC_TYPE = "Exit Record";

const EXIT_TYPES = ["Graduation", "Transfer", "Withdrawal", "Expulsion"] as const;
const CLEARANCE = ["Cleared", "Pending", "Not Cleared"] as const;
const OVERALL = ["Complete", "Pending", "Incomplete"] as const;

export type ExitInput = {
  studentId: string;
  exitType: string;
  date: string;
  reason: string;
  dest: string;
  library: string;
  sports: string;
  status: string;
};

type ExitDetails = Omit<ExitInput, "studentId">;

function statusFor(exitType: string): StudentStatus {
  return exitType === "Graduation" ? "ALUMNI" : "TRANSFERRED";
}

function cleanExit(data: ExitInput): { error: string } | { details: ExitDetails } {
  const exitType = String(data.exitType || "");
  if (!(EXIT_TYPES as readonly string[]).includes(exitType)) return { error: "Select an exit type." };
  const date = String(data.date || "").slice(0, 10);
  const d = new Date(`${date}T00:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(d.getTime())) return { error: "Enter a valid exit date." };
  const reason = String(data.reason || "").trim();
  if (!reason) return { error: "Enter the reason for leaving." };
  const library = (CLEARANCE as readonly string[]).includes(data.library) ? data.library : "Pending";
  const sports = (CLEARANCE as readonly string[]).includes(data.sports) ? data.sports : "Pending";
  const status = (OVERALL as readonly string[]).includes(data.status) ? data.status : "Pending";
  return { details: { exitType, date, reason, dest: String(data.dest || "").trim(), library, sports, status } };
}

function parseDetails(fileUrl: string | undefined | null): Partial<ExitDetails> {
  if (!fileUrl?.startsWith("data:application/json,")) return {};
  try { return JSON.parse(decodeURIComponent(fileUrl.slice("data:application/json,".length))); } catch { return {}; }
}

const encodeDetails = (d: ExitDetails) => `data:application/json,${encodeURIComponent(JSON.stringify(d))}`;

// Outstanding fee balance decides finance clearance (no manual override).
async function balances(tenantId: string, studentIds: string[]) {
  if (studentIds.length === 0) return new Map<string, number>();
  const rows = await prisma.invoice.groupBy({
    by: ['studentId'],
    where: { tenantId, studentId: { in: studentIds }, status: { notIn: ['CANCELLED', 'DRAFT'] } },
    _sum: { balanceDue: true },
  });
  return new Map(rows.map(r => [r.studentId, r._sum.balanceDue || 0]));
}

async function audit(tenantId: string, action: string) {
  const session = await getSession();
  if (session?.userId) {
    await prisma.auditLog.create({ data: { tenantId, userId: session.userId, action, entityName: "Student" } }).catch(() => {});
  }
}

function revalidateExits() {
  revalidatePath('/dashboard/registration/school-structure/classes');
}

export async function getStudentExits() {
  try {
    const tenantId = await requireTenantId();
    const students = await prisma.student.findMany({
      where: { tenantId, status: { in: ['ALUMNI', 'TRANSFERRED'] } },
      select: {
        id: true, admissionNumber: true, firstName: true, lastName: true, status: true, updatedAt: true,
        enrollments: { select: { class: { select: { name: true } } }, orderBy: { academicYear: { startDate: 'desc' } }, take: 1 },
        documents: { where: { documentType: EXIT_DOC_TYPE }, select: { fileUrl: true }, take: 1 },
      },
      orderBy: { updatedAt: 'desc' },
    });
    const owed = await balances(tenantId, students.map(s => s.id));
    const data = students.map(s => {
      const d = parseDetails(s.documents[0]?.fileUrl);
      const balance = owed.get(s.id) || 0;
      return {
        studentId: s.id,
        admissionNumber: s.admissionNumber,
        name: `${s.firstName} ${s.lastName}`,
        className: s.enrollments[0]?.class?.name || "",
        exitType: d.exitType || (s.status === "ALUMNI" ? "Graduation" : "Transfer"),
        date: d.date || s.updatedAt.toISOString().slice(0, 10),
        reason: d.reason || "",
        dest: d.dest || "",
        library: d.library || "Pending",
        sports: d.sports || "Pending",
        status: d.status || "Pending",
        balance,
        finance: balance > 0 ? "Balance" : "Settled",
        hasRecord: !!s.documents[0],
      };
    });
    return { success: true, data };
  } catch (error: any) {
    console.error("getStudentExits error:", error);
    return { success: false, error: "Failed to load exit records.", data: [] as any[] };
  }
}

// Active students who can be exited, with their outstanding fee balance.
export async function getExitCandidates() {
  try {
    const tenantId = await requireTenantId();
    const students = await prisma.student.findMany({
      where: { tenantId, status: { in: ['ACTIVE', 'SUSPENDED'] } },
      select: { id: true, admissionNumber: true, firstName: true, lastName: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    return { success: true, data: students };
  } catch (error: any) {
    console.error("getExitCandidates error:", error);
    return { success: false, error: "Failed to load students.", data: [] as any[] };
  }
}

export async function recordStudentExit(data: ExitInput) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanExit(data);
    if ("error" in v) return { success: false, error: v.error };
    const student = await prisma.student.findFirst({
      where: { id: data.studentId, tenantId },
      select: { id: true, status: true, firstName: true, lastName: true, documents: { where: { documentType: EXIT_DOC_TYPE }, select: { id: true } } },
    });
    if (!student) return { success: false, error: "Student not found." };
    if (student.status === 'ALUMNI' || student.status === 'TRANSFERRED') {
      return { success: false, error: `${student.firstName} ${student.lastName} has already left. Edit the existing exit record instead.` };
    }
    await prisma.$transaction([
      prisma.student.update({ where: { id: student.id }, data: { status: statusFor(v.details.exitType) } }),
      prisma.studentDocument.deleteMany({ where: { tenantId, studentId: student.id, documentType: EXIT_DOC_TYPE } }),
      prisma.studentDocument.create({
        data: { tenantId, studentId: student.id, documentType: EXIT_DOC_TYPE, title: `${v.details.exitType} exit`, fileUrl: encodeDetails(v.details) },
      }),
    ]);
    await audit(tenantId, `Student Exit: ${v.details.exitType}`);
    revalidateExits();
    return { success: true };
  } catch (error: any) {
    console.error("recordStudentExit error:", error);
    return { success: false, error: "Failed to record the exit." };
  }
}

export async function updateStudentExit(data: ExitInput) {
  try {
    const tenantId = await requireTenantId();
    const v = cleanExit(data);
    if ("error" in v) return { success: false, error: v.error };
    const student = await prisma.student.findFirst({ where: { id: data.studentId, tenantId, status: { in: ['ALUMNI', 'TRANSFERRED'] } }, select: { id: true } });
    if (!student) return { success: false, error: "Exit record not found." };
    await prisma.$transaction([
      prisma.student.update({ where: { id: student.id }, data: { status: statusFor(v.details.exitType) } }),
      prisma.studentDocument.deleteMany({ where: { tenantId, studentId: student.id, documentType: EXIT_DOC_TYPE } }),
      prisma.studentDocument.create({
        data: { tenantId, studentId: student.id, documentType: EXIT_DOC_TYPE, title: `${v.details.exitType} exit`, fileUrl: encodeDetails(v.details) },
      }),
    ]);
    await audit(tenantId, "Student Exit Updated");
    revalidateExits();
    return { success: true };
  } catch (error: any) {
    console.error("updateStudentExit error:", error);
    return { success: false, error: "Failed to update the exit record." };
  }
}

// Undo an exit recorded by mistake: the student becomes Active again.
export async function reinstateStudent(studentId: string) {
  try {
    const tenantId = await requireTenantId();
    const student = await prisma.student.findFirst({ where: { id: studentId, tenantId, status: { in: ['ALUMNI', 'TRANSFERRED'] } }, select: { id: true } });
    if (!student) return { success: false, error: "Exit record not found." };
    await prisma.$transaction([
      prisma.student.update({ where: { id: student.id }, data: { status: 'ACTIVE' } }),
      prisma.studentDocument.deleteMany({ where: { tenantId, studentId: student.id, documentType: EXIT_DOC_TYPE } }),
    ]);
    await audit(tenantId, "Student Reinstated");
    revalidateExits();
    return { success: true };
  } catch (error: any) {
    console.error("reinstateStudent error:", error);
    return { success: false, error: "Failed to reinstate the student." };
  }
}
