import React from "react";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Award, BookOpen, CalendarCheck, Megaphone, User } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function StudentPortalHomePage() {
  const session = await getSession();

  const student = session
    ? await prisma.student.findFirst({
        where: { tenantId: session.tenantId, userId: session.userId },
        include: {
          enrollments: {
            include: {
              class: { select: { name: true } },
              stream: { select: { name: true } },
              academicYear: { select: { name: true, isActiveYear: true } },
            },
            orderBy: { academicYear: { startDate: "desc" } },
            take: 1,
          },
          examResults: {
            include: {
              subject: { select: { name: true } },
              exam: { select: { name: true, startDate: true } },
              gradeRange: { select: { gradeLabel: true } },
            },
            orderBy: { exam: { startDate: "desc" } },
            take: 8,
          },
          attendanceRecords: {
            orderBy: { register: { date: "desc" } },
            take: 30,
          },
          extracurricularMemberships: {
            include: { activity: { select: { name: true, activityType: true } } },
          },
          libraryMember: {
            include: {
              circulations: {
                where: { status: { in: ["ISSUED", "OVERDUE"] } },
                include: { book: { select: { title: true, author: true } } },
              },
            },
          },
        },
      })
    : null;

  const announcements = session
    ? await prisma.announcement.findMany({
        where: {
          tenantId: session.tenantId,
          targetAudience: { in: ["ALL", "STUDENTS"] },
        },
        orderBy: { publishDate: "desc" },
        take: 4,
      })
    : [];

  const enrollment = student?.enrollments[0];
  const classLabel = enrollment
    ? `${enrollment.class.name} ${enrollment.stream.name}`.trim()
    : "Unassigned";

  const totalAtt = student?.attendanceRecords.length || 0;
  const presentAtt =
    student?.attendanceRecords.filter((r) => r.status === "PRESENT" || r.status === "LATE").length || 0;
  const attendanceRate = totalAtt > 0 ? Math.round((presentAtt / totalAtt) * 100) : null;

  return (
    <div className="space-y-6">
      {/* Welcome Card */}
      <div className="rounded-2xl bg-primary-950/90 border border-white/10 p-6 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-secondary-500 to-secondary-600 flex items-center justify-center shadow-lg">
            <User className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {student ? `${student.firstName} ${student.lastName}` : "Student Dashboard"}
            </h1>
            <p className="text-xs sm:text-sm text-white/70 font-medium mt-0.5">
              {student
                ? `Adm No: ${student.admissionNumber} · Class: ${classLabel}`
                : "Welcome to the MyShule Student Learning Portal"}
            </p>
          </div>
        </div>
        {enrollment?.academicYear?.name && (
          <div className="px-3.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-amber-300 self-start sm:self-auto">
            Academic Year: {enrollment.academicYear.name}
          </div>
        )}
      </div>

      {/* Bento Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white text-slate-900 p-5 shadow-md">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Attendance</span>
            <CalendarCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black">{attendanceRate !== null ? `${attendanceRate}%` : "No records"}</p>
          <p className="text-xs text-slate-500 mt-1">
            {totalAtt > 0 ? `${presentAtt} of ${totalAtt} marked days` : "Waiting for attendance registers"}
          </p>
        </div>

        <div className="rounded-2xl bg-white text-slate-900 p-5 shadow-md">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Recent Results</span>
            <Award className="w-4 h-4 text-secondary-600" />
          </div>
          <p className="text-2xl font-black">{student?.examResults.length || 0}</p>
          <p className="text-xs text-slate-500 mt-1">Subject grades recorded</p>
        </div>

        <div className="rounded-2xl bg-white text-slate-900 p-5 shadow-md">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Clubs &amp; Library</span>
            <BookOpen className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-black">
            {(student?.extracurricularMemberships.length || 0)} clubs ·{" "}
            {student?.libraryMember?.circulations.length || 0} books
          </p>
          <p className="text-xs text-slate-500 mt-1">Active memberships &amp; loans</p>
        </div>
      </div>

      {/* Results & Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white text-slate-900 p-6 shadow-md">
          <h2 className="text-sm font-black uppercase tracking-wider text-primary-900 mb-4 flex items-center gap-2">
            <Award className="w-4 h-4 text-secondary-600" />
            Latest Academic Results
          </h2>
          {student && student.examResults.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {student.examResults.map((er) => (
                <div key={er.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-bold text-slate-800">{er.subject.name}</p>
                    <p className="text-xs text-slate-500">{er.exam.name}</p>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-primary-900">
                      {er.numericScore !== null ? `${er.numericScore}%` : "N/A"}
                    </span>
                    {er.gradeRange?.gradeLabel && (
                      <span className="ml-2 px-2 py-0.5 rounded-full text-xs font-bold bg-secondary-50 text-secondary-700">
                        {er.gradeRange.gradeLabel}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No exam results posted yet.</p>
          )}
        </div>

        <div className="rounded-2xl bg-white text-slate-900 p-6 shadow-md">
          <h2 className="text-sm font-black uppercase tracking-wider text-primary-900 mb-4 flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-secondary-600" />
            School Announcements
          </h2>
          {announcements.length > 0 ? (
            <div className="space-y-3">
              {announcements.map((a) => (
                <div key={a.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-800">{a.title}</p>
                    <span className="text-[11px] text-slate-400">
                      {a.publishDate.toISOString().split("T")[0]}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{a.content}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No recent announcements.</p>
          )}
        </div>
      </div>
    </div>
  );
}
