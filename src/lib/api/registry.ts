import { ApiContext, ApiQueryParams, normalizeLevel } from "./context";
import { getDailyBriefData, getDashboardOverview, globalQuickSearch } from "./modules/dashboard";
import {
  getAdmissionApplications,
  getBranchesAndClasses,
  getParentsDirectory,
  getStudent360Profile,
  getStudentsList,
} from "./modules/registration";
import { getAcademicResults, getExamsList, getSubjectsList } from "./modules/academics";
import {
  getClubsAndActivities,
  getDailyAttendance,
  getDisciplineIncidents,
  getEngagementOverview,
  getLeadershipOverview,
  getStudentAttendanceHistory,
} from "./modules/student-life";
import {
  getBankingAndCash,
  getBudgetsSummary,
  getFeeDebtors,
  getFeeStructuresList,
  getFinanceOverviewSummary,
  getRecentPayments,
  getStudentFeeClearance,
} from "./modules/finance";
import {
  getAssetsAndMaintenance,
  getCateringMenuAndMeals,
  getClinicInventory,
  getClinicVisits,
  getHostelOccupancy,
  getInventoryStock,
  getLibraryCirculation,
  getMedicalRecords,
  getProcurementOrders,
  getTransportOverview,
  getWelfareSessions,
} from "./modules/operations";
import {
  getHRWelfare,
  getLeaveRequests,
  getPayrollSummary,
  getPerformanceAndTraining,
  getRecruitmentOverview,
  getStaffDirectory,
} from "./modules/human-resources";
import {
  getAnomalyAlerts,
  getCommunicationLogs,
  getExecutiveSummaryReport,
  getRecentAnnouncements,
  getSchoolProfileAndSettings,
  getUserActivityAndAudit,
} from "./modules/communication-admin-reports";

export type ApiHandler = (ctx: ApiContext, params: ApiQueryParams) => Promise<any>;

export type ApiEndpointSpec = {
  module: string;
  submodule: string;
  feature: string;
  description: string;
  supportedParams: string[];
  handler: ApiHandler;
};

export const API_ENDPOINTS: ApiEndpointSpec[] = [
  // DASHBOARD
  {
    module: "dashboard",
    submodule: "overview",
    feature: "summary",
    description: "Real-time overview across students, staff, today's attendance, finance collection, and clinic visits (level-scoped).",
    supportedParams: ["level"],
    handler: getDashboardOverview,
  },
  {
    module: "dashboard",
    submodule: "daily-brief",
    feature: "latest",
    description: "Complete real-data Daily Brief combining attendance, fee collections/debtors, sick clinic visits, open discipline, staff leave, pending admissions, and alerts.",
    supportedParams: ["level"],
    handler: getDailyBriefData,
  },
  {
    module: "dashboard",
    submodule: "quick-search",
    feature: "global",
    description: "Fast global search across students, staff, parents, classes, and invoices.",
    supportedParams: ["level", "query", "limit"],
    handler: globalQuickSearch,
  },

  // REGISTRATION
  {
    module: "registration",
    submodule: "admissions",
    feature: "students",
    description: "Search or list students filtered by name, admission number, class, status, or school level.",
    supportedParams: ["level", "query", "student", "class", "status", "limit"],
    handler: getStudentsList,
  },
  {
    module: "registration",
    submodule: "admissions",
    feature: "student-360",
    description: "Full 360-degree dossier for a student: class, guardians, fee balance, attendance rate, grades, clinic visits, discipline, hostel, and transport.",
    supportedParams: ["level", "student", "query"],
    handler: getStudent360Profile,
  },
  {
    module: "registration",
    submodule: "admissions",
    feature: "applications",
    description: "Admission applications pipeline counts by stage and recent applicants.",
    supportedParams: ["stage", "limit"],
    handler: getAdmissionApplications,
  },
  {
    module: "registration",
    submodule: "parents",
    feature: "directory",
    description: "Search parents/guardians and their linked students.",
    supportedParams: ["query", "parent", "limit"],
    handler: getParentsDirectory,
  },
  {
    module: "registration",
    submodule: "school-structure",
    feature: "branches-classes",
    description: "School branches, levels, classes, streams, class teachers, and active academic year/term.",
    supportedParams: ["level"],
    handler: getBranchesAndClasses,
  },

  // ACADEMICS
  {
    module: "academics",
    submodule: "curriculum",
    feature: "subjects",
    description: "Configured curriculum subjects and core subject flags.",
    supportedParams: [],
    handler: getSubjectsList,
  },
  {
    module: "academics",
    submodule: "assessment",
    feature: "exams",
    description: "Exams list, dates, and active term.",
    supportedParams: [],
    handler: getExamsList,
  },
  {
    module: "academics",
    submodule: "assessment",
    feature: "results",
    description: "Exam results, report cards, and subject averages filtered by student, class, subject, exam, or level.",
    supportedParams: ["level", "student", "class", "subject", "exam", "limit"],
    handler: getAcademicResults,
  },

  // STUDENT LIFE
  {
    module: "student-life",
    submodule: "attendance",
    feature: "daily",
    description: "Daily student attendance counts (present, absent, late, excused), rate %, class breakdown, and absentee list.",
    supportedParams: ["level", "date", "class", "stream"],
    handler: getDailyAttendance,
  },
  {
    module: "student-life",
    submodule: "attendance",
    feature: "student-history",
    description: "Attendance history and rate for a specific student over recent days.",
    supportedParams: ["level", "student", "days"],
    handler: getStudentAttendanceHistory,
  },
  {
    module: "student-life",
    submodule: "discipline-welfare",
    feature: "incidents",
    description: "Student disciplinary incidents filtered by student, status (OPEN/RESOLVED), severity, days, and level.",
    supportedParams: ["level", "student", "status", "severity", "days", "limit"],
    handler: getDisciplineIncidents,
  },
  {
    module: "student-life",
    submodule: "activities",
    feature: "clubs",
    description: "Extracurricular clubs, sports, societies, patrons, and membership counts.",
    supportedParams: [],
    handler: getClubsAndActivities,
  },
  {
    module: "student-life",
    submodule: "leadership",
    feature: "positions",
    description: "Student leadership positions, prefects, and recent school elections.",
    supportedParams: [],
    handler: getLeadershipOverview,
  },
  {
    module: "student-life",
    submodule: "engagement",
    feature: "campaigns-events",
    description: "Student and parent engagement campaigns, events, and surveys.",
    supportedParams: [],
    handler: getEngagementOverview,
  },

  // FINANCE
  {
    module: "finance",
    submodule: "overview",
    feature: "summary",
    description: "School-wide or level-scoped finance totals: total invoiced, collected, outstanding balance, collection rate, overdue count, and today's collections.",
    supportedParams: ["level"],
    handler: getFinanceOverviewSummary,
  },
  {
    module: "finance",
    submodule: "fees-billing",
    feature: "student-clearance",
    description: "Check whether a student has cleared school fees by name or admission number, including invoices, arrears, overdue amounts, and recent payments.",
    supportedParams: ["level", "student", "term"],
    handler: getStudentFeeClearance,
  },
  {
    module: "finance",
    submodule: "fees-billing",
    feature: "debtors",
    description: "Top fee debtors ranked by balance due, optionally filtered by level, class, or overdue only.",
    supportedParams: ["level", "class", "minBalance", "overdueOnly", "limit"],
    handler: getFeeDebtors,
  },
  {
    module: "finance",
    submodule: "fees-billing",
    feature: "fee-structures",
    description: "Fee structures per class and academic year with fee item breakdowns.",
    supportedParams: ["level", "class"],
    handler: getFeeStructuresList,
  },
  {
    module: "finance",
    submodule: "collections",
    feature: "payments",
    description: "Recent fee payments by method, student, days, or level.",
    supportedParams: ["level", "student", "method", "days", "limit"],
    handler: getRecentPayments,
  },
  {
    module: "finance",
    submodule: "banking-cash",
    feature: "accounts",
    description: "School bank accounts and petty cash account balances.",
    supportedParams: [],
    handler: getBankingAndCash,
  },
  {
    module: "finance",
    submodule: "budget-planning",
    feature: "budgets",
    description: "Budgets, departmental allocations, spent vs remaining amounts, and pending budget approvals.",
    supportedParams: [],
    handler: getBudgetsSummary,
  },

  // OPERATIONS
  {
    module: "operations",
    submodule: "health",
    feature: "clinic-visits",
    description: "Recent clinic visits showing which students have been sick lately, reasons, diagnoses, treatments, repeat visitors, and known allergies/conditions.",
    supportedParams: ["level", "student", "status", "days", "limit"],
    handler: getClinicVisits,
  },
  {
    module: "operations",
    submodule: "health",
    feature: "medical-records",
    description: "Student medical records including blood group, allergies, chronic conditions, and emergency contacts.",
    supportedParams: ["level", "student", "limit"],
    handler: getMedicalRecords,
  },
  {
    module: "operations",
    submodule: "health",
    feature: "welfare-sessions",
    description: "Student counseling and welfare sessions.",
    supportedParams: ["level", "status", "days"],
    handler: getWelfareSessions,
  },
  {
    module: "operations",
    submodule: "health",
    feature: "clinic-inventory",
    description: "Clinic medicine and medical supply stock levels and expiry dates.",
    supportedParams: [],
    handler: getClinicInventory,
  },
  {
    module: "operations",
    submodule: "hostel",
    feature: "occupancy",
    description: "Hostel occupancy, room capacity, boarder count, and today's boarding attendance.",
    supportedParams: [],
    handler: getHostelOccupancy,
  },
  {
    module: "operations",
    submodule: "transport",
    feature: "routes-fleet",
    description: "Transport routes, assigned students, vehicles, today's trips, and 30-day fuel spend.",
    supportedParams: [],
    handler: getTransportOverview,
  },
  {
    module: "operations",
    submodule: "library",
    feature: "circulation",
    description: "Library catalog totals, currently issued books, and overdue library books.",
    supportedParams: [],
    handler: getLibraryCirculation,
  },
  {
    module: "operations",
    submodule: "catering",
    feature: "menu-meals",
    description: "Catering weekly menu, today's meals served count, and low-stock food items.",
    supportedParams: ["day"],
    handler: getCateringMenuAndMeals,
  },
  {
    module: "operations",
    submodule: "inventory",
    feature: "stock",
    description: "Stores and inventory balances highlighting low-stock items.",
    supportedParams: [],
    handler: getInventoryStock,
  },
  {
    module: "operations",
    submodule: "procurement",
    feature: "orders",
    description: "Pending purchase requests, recent purchase orders, and active suppliers.",
    supportedParams: [],
    handler: getProcurementOrders,
  },
  {
    module: "operations",
    submodule: "assets",
    feature: "facilities-maintenance",
    description: "Facilities, assets count, open maintenance work orders.",
    supportedParams: [],
    handler: getAssetsAndMaintenance,
  },

  // HUMAN RESOURCES
  {
    module: "human-resources",
    submodule: "employees",
    feature: "directory",
    description: "Staff directory and counts filtered by name, department, or status.",
    supportedParams: ["query", "staff", "department", "status", "limit"],
    handler: getStaffDirectory,
  },
  {
    module: "human-resources",
    submodule: "attendance-leave",
    feature: "leave-requests",
    description: "Staff currently on leave and pending leave requests.",
    supportedParams: ["status"],
    handler: getLeaveRequests,
  },
  {
    module: "human-resources",
    submodule: "payroll",
    feature: "summary",
    description: "Recent payroll runs with basic pay, allowances, deductions, and net pay totals.",
    supportedParams: [],
    handler: getPayrollSummary,
  },
  {
    module: "human-resources",
    submodule: "recruitment",
    feature: "openings",
    description: "Active job openings and upcoming candidate interviews.",
    supportedParams: [],
    handler: getRecruitmentOverview,
  },
  {
    module: "human-resources",
    submodule: "performance",
    feature: "appraisals",
    description: "Staff appraisals and pending training requests.",
    supportedParams: [],
    handler: getPerformanceAndTraining,
  },
  {
    module: "human-resources",
    submodule: "welfare",
    feature: "grievances-disciplinary",
    description: "Staff grievances and disciplinary actions.",
    supportedParams: [],
    handler: getHRWelfare,
  },

  // COMMUNICATION
  {
    module: "communication",
    submodule: "announcements",
    feature: "recent",
    description: "Recent school announcements by target audience.",
    supportedParams: ["limit"],
    handler: getRecentAnnouncements,
  },
  {
    module: "communication",
    submodule: "hub",
    feature: "messages-logs",
    description: "Recent SMS, email, and push communication delivery logs.",
    supportedParams: ["days"],
    handler: getCommunicationLogs,
  },

  // REPORTS
  {
    module: "reports",
    submodule: "executive",
    feature: "summary",
    description: "Cross-module executive summary report (students, attendance, finance, academics, clinic, HR).",
    supportedParams: ["level"],
    handler: getExecutiveSummaryReport,
  },
  {
    module: "reports",
    submodule: "anomalies",
    feature: "alerts",
    description: "Real-time operational, financial, health, and discipline alerts requiring attention.",
    supportedParams: ["level"],
    handler: getAnomalyAlerts,
  },

  // ADMINISTRATION
  {
    module: "administration",
    submodule: "school",
    feature: "profile",
    description: "School profile, active year/term, branches/levels, and subscribed modules.",
    supportedParams: [],
    handler: getSchoolProfileAndSettings,
  },
  {
    module: "administration",
    submodule: "users",
    feature: "activity",
    description: "Pending access requests, invitations, and recent audit logs.",
    supportedParams: [],
    handler: getUserActivityAndAudit,
  },
];

const endpointMap = new Map<string, ApiEndpointSpec>();
for (const spec of API_ENDPOINTS) {
  endpointMap.set(`${spec.module}/${spec.submodule}/${spec.feature}`, spec);
}

const MODULE_DEFAULT_FEATURE: Record<string, { submodule: string; feature: string }> = {
  dashboard: { submodule: "overview", feature: "summary" },
  registration: { submodule: "school-structure", feature: "branches-classes" },
  academics: { submodule: "assessment", feature: "results" },
  "student-life": { submodule: "attendance", feature: "daily" },
  finance: { submodule: "overview", feature: "summary" },
  operations: { submodule: "health", feature: "clinic-visits" },
  "human-resources": { submodule: "attendance-leave", feature: "leave-requests" },
  communication: { submodule: "announcements", feature: "recent" },
  reports: { submodule: "executive", feature: "summary" },
  administration: { submodule: "school", feature: "profile" },
};

export function findEndpointSpec(module: string, submodule: string, feature: string) {
  return endpointMap.get(`${module.toLowerCase()}/${submodule.toLowerCase()}/${feature.toLowerCase()}`);
}

export async function executeRegistryEndpoint(
  module: string,
  submodule: string,
  feature: string,
  params: ApiQueryParams,
  baseCtx: Omit<ApiContext, "level"> & { level?: string | null }
) {
  const spec = findEndpointSpec(module, submodule, feature);
  if (!spec) {
    return null;
  }

  const level = normalizeLevel((params.level as string | undefined) || baseCtx.level);
  const ctx: ApiContext = { ...baseCtx, level };
  const data = await spec.handler(ctx, params);

  return { spec, level, data };
}

export async function executeModuleSummary(
  module: string,
  params: ApiQueryParams,
  baseCtx: Omit<ApiContext, "level"> & { level?: string | null }
) {
  const modKey = module.toLowerCase();
  const def = MODULE_DEFAULT_FEATURE[modKey];
  const features = API_ENDPOINTS.filter((e) => e.module === modKey).map((e) => ({
    submodule: e.submodule,
    feature: e.feature,
    endpoint: `/api/v1/${e.module}/${e.submodule}/${e.feature}`,
    description: e.description,
    supportedParams: e.supportedParams,
  }));

  if (features.length === 0) return null;

  let defaultData: any = null;
  if (def) {
    const res = await executeRegistryEndpoint(modKey, def.submodule, def.feature, params, baseCtx);
    defaultData = res?.data ?? null;
  }

  return {
    module: modKey,
    level: normalizeLevel((params.level as string | undefined) || baseCtx.level),
    defaultFeature: def ? `${def.submodule}/${def.feature}` : null,
    summary: defaultData,
    availableFeatures: features,
  };
}

export function getApiCatalog() {
  const modules: Record<
    string,
    Array<{
      submodule: string;
      feature: string;
      endpoint: string;
      description: string;
      supportedParams: string[];
    }>
  > = {};

  for (const spec of API_ENDPOINTS) {
    if (!modules[spec.module]) modules[spec.module] = [];
    modules[spec.module].push({
      submodule: spec.submodule,
      feature: spec.feature,
      endpoint: `/api/v1/${spec.module}/${spec.submodule}/${spec.feature}`,
      description: spec.description,
      supportedParams: spec.supportedParams,
    });
  }

  return {
    supportedLevels: ["ALL", "PRE_PRIMARY", "PRIMARY", "JUNIOR", "SENIOR"],
    totalEndpoints: API_ENDPOINTS.length,
    moduleCount: Object.keys(modules).length,
    modules,
  };
}
