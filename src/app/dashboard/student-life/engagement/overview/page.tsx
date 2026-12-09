import React from "react";
import Link from "next/link";
import { BookOpen, GraduationCap, Target, Shield, Search, Users } from "lucide-react";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import PrintButton from "./PrintButton";

const BASE = "/dashboard/student-life/engagement/overview";

export default async function EngagementOverviewPage({ searchParams }: { searchParams: Promise<{ studentId?: string; q?: string }> }) {
  const tenantId = await requireTenantId();
  const { studentId, q: rawQ } = await searchParams;
  const q = (rawQ ?? "").trim();

  const matches = await prisma.student.findMany({
    where: {
      tenantId,
      status: "ACTIVE",
      ...(q
        ? {
            OR: [
              { firstName: { contains: q, mode: "insensitive" } },
              { lastName: { contains: q, mode: "insensitive" } },
              { admissionNumber: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: { id: true, firstName: true, lastName: true, admissionNumber: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    take: 12,
  });

  const student = studentId
    ? await prisma.student.findFirst({
        where: { id: studentId, tenantId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          admissionNumber: true,
          status: true,
          enrollments: {
            where: { tenantId },
            orderBy: { academicYear: { startDate: "desc" } },
            take: 1,
            select: { class: { select: { name: true } }, stream: { select: { name: true } }, academicYear: { select: { name: true } } },
          },
          extracurricularMemberships: {
            select: { id: true, role: true, joinedDate: true, activity: { select: { name: true, activityType: true, tenantId: true } } },
            orderBy: { joinedDate: "desc" },
          },
          leadershipPositions: { where: { tenantId }, select: { id: true, title: true, category: true, term: true, status: true } },
        },
      })
    : null;

  let passport: null | {
    attendancePct: number | null;
    attendanceDays: number;
    incidents: number;
    openIncidents: number;
    examAvg: number | null;
  } = null;

  if (student) {
    const [attendance, incidents, openIncidents, exam] = await Promise.all([
      prisma.attendanceRecord.groupBy({ by: ["status"], where: { studentId: student.id, register: { tenantId } }, _count: true }),
      prisma.disciplinaryIncident.count({ where: { tenantId, studentId: student.id } }),
      prisma.disciplinaryIncident.count({ where: { tenantId, studentId: student.id, status: "OPEN" } }),
      prisma.examResult.aggregate({ where: { tenantId, studentId: student.id, numericScore: { not: null } }, _avg: { numericScore: true } }),
    ]);
    const total = attendance.reduce((a, r) => a + r._count, 0);
    const present = attendance.filter((r) => r.status === "PRESENT" || r.status === "LATE").reduce((a, r) => a + r._count, 0);
    passport = {
      attendancePct: total ? Math.round((present / total) * 1000) / 10 : null,
      attendanceDays: total,
      incidents,
      openIncidents,
      examAvg: exam._avg.numericScore !== null ? Math.round(exam._avg.numericScore * 10) / 10 : null,
    };
  }

  const memberships = student?.extracurricularMemberships.filter((m) => m.activity.tenantId === tenantId) ?? [];
  const enrollment = student?.enrollments[0];
  const initials = student ? `${student.firstName[0] ?? ""}${student.lastName[0] ?? ""}`.toUpperCase() : "";

  return (
    <div className="p-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 print:hidden">
          <h2 className="text-2xl font-black text-slate-800 flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-secondary-500" /> MyShule Student Passport
          </h2>
          {student && <PrintButton />}
        </div>

        {/* Student picker */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 mb-6 print:hidden">
          <form method="get" action={BASE} className="flex gap-2">
            {studentId && <input type="hidden" name="studentId" value={studentId} />}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input name="q" defaultValue={q} placeholder="Search a student by name or admission number" className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-primary-500" />
            </div>
            <button type="submit" className="px-4 py-2 bg-primary-900 text-white rounded-xl text-sm font-bold">Search</button>
          </form>
          <div className="flex flex-wrap gap-2 mt-3">
            {matches.length === 0 && <span className="text-sm text-slate-500">No active students match &ldquo;{q}&rdquo;.</span>}
            {matches.map((m) => (
              <Link
                key={m.id}
                href={`${BASE}?studentId=${m.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${m.id === studentId ? "bg-secondary-500 text-white border-secondary-500" : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"}`}
              >
                {m.firstName} {m.lastName} · {m.admissionNumber}
              </Link>
            ))}
          </div>
        </div>

        {!studentId && (
          <div className="py-16 text-center text-slate-500 border border-dashed border-slate-200 rounded-3xl">
            <Users className="w-8 h-8 mx-auto mb-2 text-slate-300" />
            Pick a student above to see their passport: attendance, behaviour, academics, activities and leadership.
          </div>
        )}

        {studentId && !student && (
          <div className="py-16 text-center text-red-600 border border-dashed border-red-200 rounded-3xl">Student not found in this school.</div>
        )}

        {student && passport && (
          <>
            <div className="bg-white/60 border border-white rounded-3xl p-8 shadow-sm mb-6 flex flex-col md:flex-row gap-8 items-start">
              <div className="w-32 h-32 rounded-3xl bg-primary-50 flex items-center justify-center border-4 border-white shadow-md shrink-0">
                <span className="text-4xl font-black text-primary-900">{initials}</span>
              </div>
              <div className="flex-1">
                <h1 className="text-4xl font-black text-slate-800 mb-1">{student.firstName} {student.lastName}</h1>
                <p className="text-sm font-bold text-slate-500 mb-4 flex flex-wrap items-center gap-2">
                  <span>{enrollment ? `${enrollment.class.name} ${enrollment.stream.name}` : "Not enrolled in a class"}</span>
                  <span className="w-1 h-1 rounded-full bg-slate-300" />
                  <span>{student.admissionNumber}</span>
                  {enrollment && (<><span className="w-1 h-1 rounded-full bg-slate-300" /><span>{enrollment.academicYear.name}</span></>)}
                </p>
                <div className="flex flex-wrap gap-2">
                  {student.leadershipPositions.map((l) => (
                    <span key={l.id} className="px-3 py-1.5 bg-white text-xs font-bold rounded-xl border border-primary-100 text-primary-700 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5" /> {l.title}{l.term ? ` (${l.term})` : ""}
                    </span>
                  ))}
                  {student.leadershipPositions.length === 0 && <span className="text-xs text-slate-400 font-medium">No leadership positions recorded.</span>}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white/60 rounded-3xl p-6 border border-white shadow-sm">
                <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2"><GraduationCap className="w-5 h-5 text-indigo-500" /> Academic & Attendance</h3>
                <div className="space-y-3">
                  <Row label="Overall attendance" value={passport.attendancePct === null ? "No registers yet" : `${passport.attendancePct}% of ${passport.attendanceDays} days`} />
                  <Row label="Behaviour record" value={passport.incidents === 0 ? "No incidents" : `${passport.incidents} incident${passport.incidents === 1 ? "" : "s"} (${passport.openIncidents} open)`} tone={passport.incidents === 0 ? "good" : "warn"} />
                  <Row label="Exam average (all papers)" value={passport.examAvg === null ? "No exam results yet" : `${passport.examAvg}%`} />
                </div>
              </div>

              <div className="bg-white/60 rounded-3xl p-6 border border-white shadow-sm">
                <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2"><Target className="w-5 h-5 text-secondary-500" /> Extracurricular</h3>
                <div className="space-y-3">
                  {memberships.length === 0 && <p className="text-sm text-slate-500">Not a member of any club, sport or society.</p>}
                  {memberships.map((m) => (
                    <div key={m.id} className="p-4 bg-white border border-slate-100 rounded-2xl shadow-sm">
                      <div className="text-sm font-bold text-slate-800">{m.activity.name}</div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase mt-1">
                        {m.role} · {m.activity.activityType} · since {new Date(m.joinedDate).toLocaleDateString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: "good" | "warn" }) {
  const cls = tone === "good" ? "text-emerald-600" : tone === "warn" ? "text-amber-600" : "text-indigo-600";
  return (
    <div className="flex justify-between items-center bg-white p-4 rounded-2xl border border-slate-100 shadow-sm gap-4">
      <span className="text-sm font-bold text-slate-600">{label}</span>
      <span className={`font-black text-right ${cls}`}>{value}</span>
    </div>
  );
}
