import React from "react";
import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import PrintButton from "./PrintButton";

const grade = (a: number) => (a >= 80 ? "A" : a >= 70 ? "B" : a >= 60 ? "C" : a >= 50 ? "D" : "E");

export default async function DocumentPrintPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ term?: string }> }) {
  const tenantId = await requireTenantId();
  const { id } = await params;
  const { term: termId } = await searchParams;

  const doc = await prisma.studentDocument.findFirst({
    where: { id, tenantId },
    include: {
      tenant: { select: { name: true } },
      student: {
        select: {
          id: true, firstName: true, lastName: true, admissionNumber: true, gender: true, dateOfBirth: true, enrollmentDate: true, status: true,
          enrollments: { where: { tenantId }, select: { class: { select: { name: true } }, stream: { select: { name: true } }, academicYear: { select: { name: true, startDate: true } } }, orderBy: { academicYear: { startDate: "desc" } } },
        },
      },
    },
  });
  if (!doc) notFound();

  const term = termId ? await prisma.academicTerm.findFirst({ where: { id: termId, tenantId }, select: { id: true, name: true, academicYear: { select: { name: true } } } }) : null;
  const isTranscript = doc.documentType === "TRANSCRIPT";
  const isLeaving = doc.documentType === "LEAVING_CERTIFICATE";

  const results = isLeaving ? [] : await prisma.examResult.findMany({
    where: { tenantId, studentId: doc.student.id, numericScore: { not: null }, exam: isTranscript ? { tenantId } : { tenantId, academicTermId: term?.id ?? "__none__" } },
    select: { numericScore: true, subject: { select: { name: true } }, exam: { select: { academicTerm: { select: { name: true, startDate: true, academicYear: { select: { name: true } } } } } } },
  });
  const att = isLeaving || isTranscript ? [] : await prisma.attendanceRecord.findMany({
    where: { studentId: doc.student.id, register: { tenantId, academicTermId: term?.id ?? "__none__" } },
    select: { status: true },
  });

  // group: term label -> subject -> mean score
  const groups: Record<string, { order: number; subjects: Record<string, { sum: number; n: number }> }> = {};
  for (const r of results) {
    const label = `${r.exam.academicTerm.name} (${r.exam.academicTerm.academicYear.name})`;
    const g = (groups[label] ??= { order: r.exam.academicTerm.startDate.getTime(), subjects: {} });
    (g.subjects[r.subject.name] ??= { sum: 0, n: 0 });
    g.subjects[r.subject.name].sum += r.numericScore!;
    g.subjects[r.subject.name].n++;
  }
  const present = att.filter(a => a.status === "PRESENT" || a.status === "LATE").length;
  const s = doc.student;
  const enr = s.enrollments[0];

  return (
    <div className="max-w-3xl mx-auto bg-white p-10 my-6 border border-slate-200 rounded-xl print:border-0 print:my-0 text-slate-800">
      <div className="flex justify-between items-start border-b pb-4 mb-6">
        <div>
          <h1 className="text-2xl font-black">{doc.tenant.name}</h1>
          <p className="text-sm font-bold text-slate-500">{doc.title}</p>
        </div>
        <PrintButton />
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm mb-6">
        <div><b>Name:</b> {s.firstName} {s.lastName}</div>
        <div><b>Adm No:</b> {s.admissionNumber}</div>
        <div><b>Class:</b> {enr ? `${enr.class.name} ${enr.stream.name} (${enr.academicYear.name})` : "Not enrolled"}</div>
        <div><b>Gender:</b> {s.gender}</div>
        {term && <div><b>Term:</b> {term.name} ({term.academicYear.name})</div>}
        {isLeaving && <div><b>Admitted:</b> {s.enrollmentDate.toLocaleDateString("en-KE")}</div>}
        {isLeaving && <div><b>Status:</b> {s.status}</div>}
      </div>

      {!isLeaving && (Object.keys(groups).length === 0 ? (
        <p className="text-sm text-slate-500">No exam results recorded for this {isTranscript ? "student" : "term"}.</p>
      ) : Object.entries(groups).sort((a, b) => a[1].order - b[1].order).map(([label, g]) => {
        const rows = Object.entries(g.subjects).sort(([a], [b]) => a.localeCompare(b)).map(([name, v]) => ({ name, score: v.sum / v.n }));
        const mean = rows.reduce((t, r) => t + r.score, 0) / rows.length;
        return (
          <table key={label} className="w-full text-sm mb-6 border">
            <thead className="bg-slate-100"><tr><th className="p-2 text-left" colSpan={3}>{label}</th></tr><tr><th className="p-2 text-left">Subject</th><th className="p-2 text-right">Score</th><th className="p-2 text-right">Grade</th></tr></thead>
            <tbody>
              {rows.map(r => <tr key={r.name} className="border-t"><td className="p-2">{r.name}</td><td className="p-2 text-right">{r.score.toFixed(1)}</td><td className="p-2 text-right">{grade(r.score)}</td></tr>)}
              <tr className="border-t font-black"><td className="p-2">Mean</td><td className="p-2 text-right">{mean.toFixed(1)}</td><td className="p-2 text-right">{grade(mean)}</td></tr>
            </tbody>
          </table>
        );
      }))}

      {!isLeaving && !isTranscript && (
        <p className="text-sm"><b>Attendance:</b> {att.length ? `${present} of ${att.length} days present (${((present / att.length) * 100).toFixed(1)}%)` : "No roll-call records for this term."}</p>
      )}
      {isLeaving && <p className="text-sm mt-4">This is to certify that the above-named student was a pupil of this school.</p>}

      <div className="grid grid-cols-2 gap-8 mt-12 text-sm">
        <div className="border-t pt-2">Class teacher</div>
        <div className="border-t pt-2">Head teacher</div>
      </div>
      <p className="text-[10px] text-slate-400 mt-6">Generated {doc.uploadedAt.toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })} · Ref {doc.id}</p>
    </div>
  );
}
