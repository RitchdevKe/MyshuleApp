import prisma from "@/lib/prisma";
import {
  ApiContext,
  ApiQueryParams,
  classLevelWhere,
  findStudentsByQuery,
  formatClassLabel,
  getActiveAcademicPeriod,
  parsePositiveInt,
  strParam,
  studentLevelWhere,
} from "../context";

export async function getStudentsList(ctx: ApiContext, params: ApiQueryParams) {
  const query = strParam(params, "query") || strParam(params, "student") || "";
  const className = strParam(params, "class") || strParam(params, "className");
  const status = strParam(params, "status")?.toUpperCase();
  const limit = parsePositiveInt(params.limit, 25, 100);

  if (query) {
    const matched = await findStudentsByQuery(ctx.tenantId, query, ctx.level, limit);
    return {
      level: ctx.level,
      count: matched.length,
      students: matched.map((s) => ({
        id: s.id,
        name: `${s.firstName} ${s.lastName}`,
        admissionNumber: s.admissionNumber,
        gender: s.gender,
        status: s.status,
        class: formatClassLabel(s.enrollments[0]),
        branch: s.enrollments[0]?.class?.branch?.name || null,
        medicalConditions: s.medicalConditions,
      })),
    };
  }

  const levelFilter = studentLevelWhere(ctx.level);
  const students = await prisma.student.findMany({
    where: {
      tenantId: ctx.tenantId,
      status: (status as any) || "ACTIVE",
      ...levelFilter,
      ...(className
        ? { enrollments: { some: { class: { name: { contains: className, mode: "insensitive" } } } } }
        : {}),
    },
    include: {
      enrollments: {
        include: {
          class: { include: { branch: { select: { name: true, levelTypes: true } } } },
          stream: { select: { name: true } },
        },
        take: 1,
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    take: limit,
  });

  const totalCount = await prisma.student.count({
    where: {
      tenantId: ctx.tenantId,
      status: (status as any) || "ACTIVE",
      ...levelFilter,
      ...(className
        ? { enrollments: { some: { class: { name: { contains: className, mode: "insensitive" } } } } }
        : {}),
    },
  });

  return {
    level: ctx.level,
    totalCount,
    returnedCount: students.length,
    students: students.map((s) => ({
      name: `${s.firstName} ${s.lastName}`,
      admissionNumber: s.admissionNumber,
      gender: s.gender,
      status: s.status,
      class: formatClassLabel(s.enrollments[0]),
      branch: s.enrollments[0]?.class?.branch?.name || null,
    })),
  };
}

export async function getStudent360Profile(ctx: ApiContext, params: ApiQueryParams) {
  const query = strParam(params, "student") || strParam(params, "query") || "";
  if (!query) {
    return { error: "Please provide a student name or admission number." };
  }

  const matches = await findStudentsByQuery(ctx.tenantId, query, ctx.level, 3);
  if (matches.length === 0) {
    return { query, matches: [], message: `No student found matching "${query}".` };
  }

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const profiles = await Promise.all(
    matches.map(async (student) => {
      const [
        parents,
        invoices,
        attendanceRecords,
        clinicVisits,
        medicalRecord,
        incidents,
        examResults,
        hostelAlloc,
        transportAlloc,
      ] = await Promise.all([
        prisma.studentParent.findMany({
          where: { studentId: student.id },
          include: {
            parent: { include: { user: { select: { email: true } } } },
          },
        }),
        prisma.invoice.findMany({
          where: { tenantId: ctx.tenantId, studentId: student.id, status: { not: "CANCELLED" } },
          include: { academicTerm: { select: { name: true } } },
          orderBy: { issueDate: "desc" },
        }),
        prisma.attendanceRecord.findMany({
          where: {
            studentId: student.id,
            register: { tenantId: ctx.tenantId, date: { gte: thirtyDaysAgo } },
          },
          include: { register: { select: { date: true } } },
          orderBy: { register: { date: "desc" } },
        }),
        prisma.clinicVisit.findMany({
          where: { tenantId: ctx.tenantId, studentId: student.id },
          orderBy: { visitDate: "desc" },
          take: 5,
        }),
        prisma.medicalRecord.findUnique({ where: { studentId: student.id } }),
        prisma.disciplinaryIncident.findMany({
          where: { tenantId: ctx.tenantId, studentId: student.id },
          orderBy: { incidentDate: "desc" },
          take: 5,
        }),
        prisma.examResult.findMany({
          where: { tenantId: ctx.tenantId, studentId: student.id },
          include: {
            subject: { select: { name: true } },
            exam: { select: { name: true, startDate: true } },
            gradeRange: { select: { gradeLabel: true } },
          },
          orderBy: { exam: { startDate: "desc" } },
          take: 12,
        }),
        prisma.hostelAllocation.findFirst({
          where: { studentId: student.id, status: "ACTIVE" },
          include: { hostel: { select: { name: true } }, room: { select: { roomNumber: true } } },
        }),
        prisma.transportAssignment.findFirst({
          where: { studentId: student.id },
          include: { route: { select: { routeName: true, vehiclePlate: true } } },
        }),
      ]);

      const totalInvoiced = invoices.reduce((s, i) => s + i.totalAmount, 0);
      const totalPaid = invoices.reduce((s, i) => s + i.amountPaid, 0);
      const balanceDue = invoices.reduce((s, i) => s + i.balanceDue, 0);

      const presentDays = attendanceRecords.filter((r) => r.status === "PRESENT" || r.status === "LATE").length;
      const attendanceRate =
        attendanceRecords.length > 0
          ? Math.round((presentDays / attendanceRecords.length) * 1000) / 10
          : null;

      return {
        studentName: `${student.firstName} ${student.lastName}`,
        admissionNumber: student.admissionNumber,
        status: student.status,
        gender: student.gender,
        class: formatClassLabel(student.enrollments[0]),
        branch: student.enrollments[0]?.class?.branch?.name || null,
        guardians: parents.map((p) => ({
          name: `${p.parent.firstName} ${p.parent.lastName}`,
          relationship: p.relationship,
          phone: p.parent.phonePrimary,
          email: p.parent.user.email,
          isFinancialSponsor: p.isFinancialSponsor,
        })),
        finance: {
          currency: "KES",
          cleared: invoices.length > 0 && balanceDue <= 0,
          totalInvoiced,
          totalPaid,
          balanceDue,
        },
        attendanceLast30Days: {
          markedDays: attendanceRecords.length,
          presentOrLateDays: presentDays,
          absentDays: attendanceRecords.filter((r) => r.status === "ABSENT").length,
          attendanceRatePercent: attendanceRate,
        },
        health: {
          bloodGroup: medicalRecord?.bloodGroup || null,
          allergies: medicalRecord?.allergies || null,
          conditions: medicalRecord?.conditions || student.medicalConditions || null,
          recentClinicVisits: clinicVisits.map((v) => ({
            date: v.visitDate.toISOString().split("T")[0],
            reason: v.reason,
            diagnosis: v.diagnosis,
            treatment: v.treatment,
            status: v.status,
          })),
        },
        discipline: incidents.map((i) => ({
          date: i.incidentDate.toISOString().split("T")[0],
          severity: i.severity,
          status: i.status,
          description: i.description,
        })),
        recentGrades: examResults.map((er) => ({
          exam: er.exam.name,
          subject: er.subject.name,
          score: er.numericScore,
          grade: er.gradeRange?.gradeLabel || null,
          remarks: er.teacherRemarks,
        })),
        boarding: hostelAlloc
          ? `${hostelAlloc.hostel.name} (Room ${hostelAlloc.room.roomNumber})`
          : "Day Scholar",
        transport: transportAlloc
          ? `${transportAlloc.route.routeName} (${transportAlloc.pickupPoint})`
          : "None",
      };
    })
  );

  return { query, matches: profiles };
}

export async function getAdmissionApplications(ctx: ApiContext, params: ApiQueryParams) {
  const stage = strParam(params, "stage")?.toUpperCase();
  const limit = parsePositiveInt(params.limit, 20, 100);

  const [byStage, recent] = await Promise.all([
    prisma.admissionApplication.groupBy({
      by: ["stage"],
      where: { tenantId: ctx.tenantId },
      _count: true,
    }),
    prisma.admissionApplication.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...(stage ? { stage: stage as any } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
  ]);

  return {
    countsByStage: Object.fromEntries(byStage.map((s) => [s.stage, s._count])),
    applications: recent.map((a) => ({
      admissionNumber: a.admissionNumber,
      studentName: a.studentName,
      grade: a.grade,
      stage: a.stage,
      parentName: a.parentName,
      parentPhone: a.parentPhone,
      appliedDate: a.createdAt.toISOString().split("T")[0],
    })),
  };
}

export async function getParentsDirectory(ctx: ApiContext, params: ApiQueryParams) {
  const query = strParam(params, "query") || strParam(params, "parent") || "";
  const limit = parsePositiveInt(params.limit, 20, 100);

  const parents = await prisma.parent.findMany({
    where: {
      tenantId: ctx.tenantId,
      ...(query
        ? {
            OR: [
              { firstName: { contains: query, mode: "insensitive" } },
              { lastName: { contains: query, mode: "insensitive" } },
              { phonePrimary: { contains: query, mode: "insensitive" } },
              { user: { email: { contains: query, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    include: {
      user: { select: { email: true } },
      students: {
        include: {
          student: { select: { firstName: true, lastName: true, admissionNumber: true } },
        },
      },
    },
    take: limit,
  });

  return {
    count: parents.length,
    parents: parents.map((p) => ({
      name: `${p.firstName} ${p.lastName}`,
      phone: p.phonePrimary,
      email: p.user.email,
      children: p.students.map((sp) => ({
        name: `${sp.student.firstName} ${sp.student.lastName}`,
        admissionNumber: sp.student.admissionNumber,
        relationship: sp.relationship,
      })),
    })),
  };
}

export async function getBranchesAndClasses(ctx: ApiContext, _params: ApiQueryParams) {
  const [{ activeYear, activeTerm }, branches, classes] = await Promise.all([
    getActiveAcademicPeriod(ctx.tenantId),
    prisma.branch.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...(ctx.level !== "ALL" ? { levelTypes: { has: ctx.level } } : {}),
      },
    }),
    prisma.class.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...classLevelWhere(ctx.level),
      },
      include: {
        branch: { select: { name: true, levelTypes: true } },
        streams: {
          include: {
            classTeacher: { select: { firstName: true, lastName: true } },
            _count: { select: { enrollments: true } },
          },
        },
        _count: { select: { enrollments: true } },
      },
      orderBy: { name: "asc" },
    }),
  ]);

  return {
    level: ctx.level,
    activeAcademicYear: activeYear?.name || null,
    activeAcademicTerm: activeTerm?.name || null,
    branches: branches.map((b) => ({
      name: b.name,
      levels: b.levelTypes,
      head: b.head,
      status: b.status,
    })),
    classes: classes.map((c) => ({
      name: c.name,
      branch: c.branch.name,
      levels: c.branch.levelTypes,
      enrolledStudents: c._count.enrollments,
      streams: c.streams.map((st) => ({
        name: st.name,
        capacity: st.capacity,
        enrolled: st._count.enrollments,
        classTeacher: st.classTeacher
          ? `${st.classTeacher.firstName} ${st.classTeacher.lastName}`
          : "Unassigned",
      })),
    })),
  };
}
