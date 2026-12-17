"use server";

import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function getActivities(limit = 20, filter: string = "All", cursorDate?: Date) {
  const session = await getSession();
  if (!session?.tenantId) {
    throw new Error("Unauthorized");
  }

  const { tenantId } = session;
  const take = limit;
  
  // Base date filter
  const dateFilter = cursorDate ? { lt: cursorDate } : undefined;

  const [auditLogs, commLogs, announcements, disciplinaryLogs] = await Promise.all([
    (filter === "All" || filter === "Audit" || filter === "System") ? prisma.auditLog.findMany({
      where: { tenantId, createdAt: dateFilter },
      orderBy: { createdAt: 'desc' },
      take,
      include: { user: { select: { email: true } } }
    }) : [],
    
    (filter === "All" || filter === "Communication") ? prisma.communicationLog.findMany({
      where: { tenantId, sentAt: dateFilter },
      orderBy: { sentAt: 'desc' },
      take,
      include: { recipientUser: { select: { email: true } } }
    }) : [],

    (filter === "All" || filter === "Announcement") ? prisma.announcement.findMany({
      where: { tenantId, publishDate: dateFilter },
      orderBy: { publishDate: 'desc' },
      take,
      include: { createdBy: { select: { email: true } } }
    }) : [],

    (filter === "All" || filter === "Disciplinary") ? prisma.disciplinaryIncident.findMany({
      where: { tenantId, incidentDate: dateFilter },
      orderBy: { incidentDate: 'desc' },
      take,
      include: { 
        student: { select: { firstName: true, lastName: true } },
        reportedBy: { select: { firstName: true, lastName: true } }
      }
    }) : []
  ]);

  const activities = [
    ...auditLogs.map((log) => {
      let category = "Admin";
      const entity = log.entityName.toLowerCase();
      if (entity.includes("student") || entity.includes("admission")) category = "Admission";
      else if (entity.includes("book") || entity.includes("library")) category = "Library";
      else if (entity.includes("exam") || entity.includes("academic") || entity.includes("mark")) category = "Academic";
      else if (entity.includes("fee") || entity.includes("payment") || entity.includes("finance")) category = "Finance";
      else if (entity.includes("bus") || entity.includes("transport") || entity.includes("route")) category = "Transport";
      else if (entity.includes("staff") || entity.includes("hr") || entity.includes("leave")) category = "HR";

      return {
        id: `audit-${log.id}`,
        time: log.createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        timestamp: log.createdAt,
        title: `${log.action} ${log.entityName}`,
        description: `Performed by ${log.user?.email || 'System'}`,
        type: category,
        rawType: 'Audit'
      };
    }),
    ...commLogs.map((log) => ({
      id: `comm-${log.id}`,
      time: log.sentAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      timestamp: log.sentAt,
      title: log.subject || `Message sent via ${log.channel}`,
      description: `To: ${log.recipientUser?.email || log.contactAddress}`,
      type: "Communication",
      rawType: 'Communication'
    })),
    ...announcements.map((ann) => ({
      id: `ann-${ann.id}`,
      time: ann.publishDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      timestamp: ann.publishDate,
      title: `Announcement: ${ann.title}`,
      description: `Published by ${ann.createdBy?.email || 'System'}`,
      type: "Announcement",
      rawType: 'Announcement'
    })),
    ...disciplinaryLogs.map((disc) => ({
      id: `disc-${disc.id}`,
      time: disc.incidentDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      timestamp: disc.incidentDate,
      title: `Disciplinary Incident: ${disc.severity}`,
      description: `Student: ${disc.student?.firstName} ${disc.student?.lastName} - Reported by: ${disc.reportedBy?.firstName} ${disc.reportedBy?.lastName}`,
      type: "Disciplinary",
      rawType: 'Disciplinary'
    }))
  ];

  activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

  let filtered = activities;
  if (filter !== "All") {
    filtered = activities.filter(a => a.type === filter || a.rawType === filter);
  }

  return filtered.slice(0, limit);
}

export async function getRightPanelData() {
  const session = await getSession();
  if (!session?.tenantId) return { approvals: [], birthdays: [], announcements: [] };

  const { tenantId } = session;

  const [leaveRequests, budgetApprovals, students, staff, announcements] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { tenantId, status: "Pending" },
      include: { staff: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 3
    }),
    prisma.budgetApproval.findMany({
      where: { tenantId, status: "PENDING" },
      orderBy: { createdAt: 'desc' },
      take: 3
    }),
    prisma.student.findMany({ where: { tenantId, status: 'ACTIVE' }, select: { id: true, firstName: true, lastName: true, dateOfBirth: true } }),
    prisma.staff.findMany({ where: { tenantId, status: 'ACTIVE', dateOfBirth: { not: null } }, select: { id: true, firstName: true, lastName: true, jobTitle: true, dateOfBirth: true } }),
    prisma.announcement.findMany({ where: { tenantId, publishDate: { lte: new Date() } }, orderBy: { publishDate: 'desc' }, take: 4, select: { id: true, title: true, publishDate: true } }),
  ]);

  const budgetNames = new Map((await prisma.budget.findMany({ where: { tenantId, id: { in: budgetApprovals.map(b => b.budgetId) } }, select: { id: true, name: true } })).map(b => [b.id, b.name]));
  const approvals = [
    ...leaveRequests.map(lr => ({
      id: `leave-${lr.id}`,
      title: `Leave Request: ${lr.staff?.firstName} ${lr.staff?.lastName}`,
      subtitle: `${lr.type} Leave`,
      type: 'Leave',
      href: '/dashboard/human-resources/attendance-leave/leave-requests'
    })),
    ...budgetApprovals.map(ba => ({
      id: `budget-${ba.id}`,
      title: budgetNames.get(ba.budgetId) || 'Budget Approval',
      subtitle: 'Budget awaiting approval',
      type: 'Budget',
      href: '/dashboard/finance/budget-planning/approvals'
    }))
  ];

  // Real birthdays: people whose date of birth falls on today's day and month.
  const now = new Date();
  const isToday = (d: Date | null) => !!d && d.getUTCDate() === now.getDate() && d.getUTCMonth() === now.getMonth();
  const birthdays = [
    ...students.filter(s => isToday(s.dateOfBirth)).map(s => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, role: 'Student' })),
    ...staff.filter(s => isToday(s.dateOfBirth)).map(s => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, role: s.jobTitle || 'Staff' })),
  ].slice(0, 8);

  return {
    approvals,
    birthdays,
    announcements: announcements.map(a => ({ id: a.id, title: a.title, date: a.publishDate.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) })),
  };
}
