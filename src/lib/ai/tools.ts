import type { Schema } from "@google/generative-ai";
import { SchemaType } from "@google/generative-ai";
import { ApiContext, ApiQueryParams, normalizeLevel } from "@/lib/api/context";
import { executeRegistryEndpoint, getApiCatalog } from "@/lib/api/registry";

export type AIToolContext = Omit<ApiContext, "level"> & {
  level?: string | null;
};

type ToolParamSchema = {
  type: SchemaType.STRING | SchemaType.NUMBER | SchemaType.BOOLEAN | SchemaType.OBJECT;
  description: string;
  enum?: string[];
  properties?: Record<string, Schema>;
};

export type AIToolDefinition = {
  name: string;
  label: string;
  description: string;
  parameters: {
    properties: Record<string, ToolParamSchema>;
    required: string[];
  };
  execute: (args: Record<string, any>, ctx: ApiContext) => Promise<any>;
};

async function runRegistry(
  module: string,
  submodule: string,
  feature: string,
  params: ApiQueryParams,
  ctx: ApiContext
) {
  const res = await executeRegistryEndpoint(module, submodule, feature, params, ctx);
  if (!res) {
    return { error: `API endpoint ${module}/${submodule}/${feature} not found.` };
  }
  return res.data;
}

export const AI_TOOL_DEFINITIONS: AIToolDefinition[] = [
  {
    name: "get_daily_brief",
    label: "Daily Brief",
    description:
      "Get the real-time school Daily Brief: today's attendance, fee collections & arrears, students who visited the clinic recently, open discipline incidents, staff on leave, pending admissions, and alerts.",
    parameters: {
      properties: {
        level: {
          type: SchemaType.STRING,
          description: "Optional school level filter: ALL, PRE_PRIMARY, PRIMARY, JUNIOR, SENIOR",
        },
      },
      required: [],
    },
    execute: (args, ctx) => runRegistry("dashboard", "daily-brief", "latest", args, ctx),
  },
  {
    name: "get_attendance_report",
    label: "Attendance",
    description:
      "Get student attendance counts (present, absent, late, excused), attendance rate, class breakdown, and list of absentees for today or a date; or pass 'student' to check one student's attendance history.",
    parameters: {
      properties: {
        date: {
          type: SchemaType.STRING,
          description: "Optional ISO date (YYYY-MM-DD). Defaults to today.",
        },
        class: {
          type: SchemaType.STRING,
          description: "Optional class name filter, e.g. 'Grade 4' or 'Form 2'.",
        },
        stream: {
          type: SchemaType.STRING,
          description: "Optional stream name filter, e.g. 'East'.",
        },
        student: {
          type: SchemaType.STRING,
          description: "Optional student name or admission number to check an individual student's attendance history.",
        },
        days: {
          type: SchemaType.NUMBER,
          description: "Lookback days when querying an individual student's attendance history (default 30).",
        },
        level: {
          type: SchemaType.STRING,
          description: "Optional school level filter: ALL, PRE_PRIMARY, PRIMARY, JUNIOR, SENIOR.",
        },
      },
      required: [],
    },
    execute: (args, ctx) => {
      if (args.student) {
        return runRegistry("student-life", "attendance", "student-history", args, ctx);
      }
      return runRegistry("student-life", "attendance", "daily", args, ctx);
    },
  },
  {
    name: "check_student_fee_clearance",
    label: "Fee Clearance",
    description:
      "Check whether a specific student has cleared school fees by their name or admission number in a single call. Returns clearance status (CLEARED, PARTIALLY_PAID, UNPAID), total billed, paid, balance due, overdue invoices, and recent payments.",
    parameters: {
      properties: {
        student: {
          type: SchemaType.STRING,
          description: "The student's full name, partial name, or admission number.",
        },
        term: {
          type: SchemaType.STRING,
          description: "Optional academic term name filter, e.g. 'Term 1'.",
        },
      },
      required: ["student"],
    },
    execute: (args, ctx) => runRegistry("finance", "fees-billing", "student-clearance", args, ctx),
  },
  {
    name: "get_sick_students_clinic",
    label: "Clinic & Health",
    description:
      "Check which students have been sick or visited the school clinic lately and why (reasons, diagnoses, treatments, repeat visitors, known allergies/conditions). Can also inspect medical records or clinic medicine stock.",
    parameters: {
      properties: {
        days: {
          type: SchemaType.NUMBER,
          description: "Number of past days to check clinic visits (default 30).",
        },
        student: {
          type: SchemaType.STRING,
          description: "Optional student name or admission number.",
        },
        includeMedicalRecords: {
          type: SchemaType.BOOLEAN,
          description: "Set true to also fetch general medical records / allergies.",
        },
        level: {
          type: SchemaType.STRING,
          description: "Optional school level filter.",
        },
      },
      required: [],
    },
    execute: async (args, ctx) => {
      const visits = await runRegistry("operations", "health", "clinic-visits", args, ctx);
      if (args.includeMedicalRecords) {
        const records = await runRegistry("operations", "health", "medical-records", args, ctx);
        return { clinicVisits: visits, medicalRecords: records };
      }
      return visits;
    },
  },
  {
    name: "get_student_360",
    label: "Student Profile",
    description:
      "Get a complete 360-degree profile for a student by name or admission number: class/stream, guardian contact details, fee balance, 30-day attendance rate, latest exam grades, clinic visits, discipline incidents, boarding, and transport.",
    parameters: {
      properties: {
        student: {
          type: SchemaType.STRING,
          description: "Student's name or admission number.",
        },
      },
      required: ["student"],
    },
    execute: (args, ctx) => runRegistry("registration", "admissions", "student-360", args, ctx),
  },
  {
    name: "get_financial_overview",
    label: "Finance",
    description:
      "Get school financial summary (total invoiced, collected, outstanding balance, collection rate, today's payments), top fee debtors, recent payments, budgets, or fee structures.",
    parameters: {
      properties: {
        view: {
          type: SchemaType.STRING,
          description: "Which finance view to fetch: summary, debtors, payments, fee-structures, budgets, banking.",
          enum: ["summary", "debtors", "payments", "fee-structures", "budgets", "banking"],
        },
        class: {
          type: SchemaType.STRING,
          description: "Optional class filter for debtors or fee structures.",
        },
        days: {
          type: SchemaType.NUMBER,
          description: "Lookback days for recent payments (default 7).",
        },
        level: {
          type: SchemaType.STRING,
          description: "Optional school level filter.",
        },
      },
      required: [],
    },
    execute: (args, ctx) => {
      const view = (args.view || "summary").toLowerCase();
      if (view === "debtors") return runRegistry("finance", "fees-billing", "debtors", args, ctx);
      if (view === "payments") return runRegistry("finance", "collections", "payments", args, ctx);
      if (view === "fee-structures") return runRegistry("finance", "fees-billing", "fee-structures", args, ctx);
      if (view === "budgets") return runRegistry("finance", "budget-planning", "budgets", args, ctx);
      if (view === "banking") return runRegistry("finance", "banking-cash", "accounts", args, ctx);
      return runRegistry("finance", "overview", "summary", args, ctx);
    },
  },
  {
    name: "get_academic_performance",
    label: "Academics",
    description:
      "Get exam results, grades, report card summaries, and subject averages filtered by student name, class, subject, exam name, or school level.",
    parameters: {
      properties: {
        student: { type: SchemaType.STRING, description: "Optional student name or admission number." },
        class: { type: SchemaType.STRING, description: "Optional class name." },
        subject: { type: SchemaType.STRING, description: "Optional subject name." },
        exam: { type: SchemaType.STRING, description: "Optional exam name." },
        level: { type: SchemaType.STRING, description: "Optional school level filter." },
      },
      required: [],
    },
    execute: (args, ctx) => runRegistry("academics", "assessment", "results", args, ctx),
  },
  {
    name: "get_staff_and_leave",
    label: "HR & Staff",
    description:
      "Get staff/teacher directory, who is currently on leave, pending leave requests, or recent payroll totals.",
    parameters: {
      properties: {
        focus: {
          type: SchemaType.STRING,
          description: "Focus area: leave, directory, payroll, recruitment, performance, welfare.",
          enum: ["leave", "directory", "payroll", "recruitment", "performance", "welfare"],
        },
        query: {
          type: SchemaType.STRING,
          description: "Optional staff name, job title, or employee number.",
        },
        department: {
          type: SchemaType.STRING,
          description: "Optional department: ACADEMICS, ADMINISTRATION, TRANSPORT, KITCHEN, SUPPORT.",
        },
      },
      required: [],
    },
    execute: (args, ctx) => {
      const focus = (args.focus || "leave").toLowerCase();
      if (focus === "directory") return runRegistry("human-resources", "employees", "directory", args, ctx);
      if (focus === "payroll") return runRegistry("human-resources", "payroll", "summary", args, ctx);
      if (focus === "recruitment") return runRegistry("human-resources", "recruitment", "openings", args, ctx);
      if (focus === "performance") return runRegistry("human-resources", "performance", "appraisals", args, ctx);
      if (focus === "welfare") return runRegistry("human-resources", "welfare", "grievances-disciplinary", args, ctx);
      return runRegistry("human-resources", "attendance-leave", "leave-requests", args, ctx);
    },
  },
  {
    name: "get_operations_snapshot",
    label: "Operations",
    description:
      "Query school operations modules: hostel occupancy, transport routes/fleet, library overdue/issued books, catering menu/meals, inventory low-stock, procurement orders, assets/maintenance, or clinic medicine inventory.",
    parameters: {
      properties: {
        area: {
          type: SchemaType.STRING,
          description: "Operations area to check.",
          enum: [
            "hostel",
            "transport",
            "library",
            "catering",
            "inventory",
            "procurement",
            "assets",
            "clinic-inventory",
          ],
        },
        day: {
          type: SchemaType.STRING,
          description: "Optional day of week for catering menu (MONDAY..SUNDAY).",
        },
      },
      required: ["area"],
    },
    execute: async (args, ctx) => {
      const map: Record<string, [string, string]> = {
        hostel: ["hostel", "occupancy"],
        transport: ["transport", "routes-fleet"],
        library: ["library", "circulation"],
        catering: ["catering", "menu-meals"],
        inventory: ["inventory", "stock"],
        procurement: ["procurement", "orders"],
        assets: ["assets", "facilities-maintenance"],
        "clinic-inventory": ["health", "clinic-inventory"],
      };
      const target = map[String(args.area).toLowerCase()];
      if (!target) return { error: `Unknown operations area: ${args.area}` };
      return runRegistry("operations", target[0], target[1], args, ctx);
    },
  },
  {
    name: "search_school_directory",
    label: "Directory Search",
    description:
      "Search quickly across students, staff, parents, classes, and invoices by name, phone, admission number, or invoice number.",
    parameters: {
      properties: {
        query: { type: SchemaType.STRING, description: "Search term (name, phone, admission/invoice number)." },
        level: { type: SchemaType.STRING, description: "Optional school level filter." },
      },
      required: ["query"],
    },
    execute: (args, ctx) => runRegistry("dashboard", "quick-search", "global", args, ctx),
  },
  {
    name: "query_school_api",
    label: "School API",
    description:
      "Universal router to query ANY registered level > module > submodule > feature endpoint across dashboard, registration, academics, student-life, finance, operations, human-resources, communication, reports, and administration. Pass module='catalog' to inspect all endpoints.",
    parameters: {
      properties: {
        module: {
          type: SchemaType.STRING,
          description:
            "Module name (dashboard, registration, academics, student-life, finance, operations, human-resources, communication, reports, administration, or 'catalog').",
        },
        submodule: {
          type: SchemaType.STRING,
          description: "Submodule name, e.g. 'discipline-welfare', 'admissions', 'announcements', 'anomalies'.",
        },
        feature: {
          type: SchemaType.STRING,
          description: "Feature name, e.g. 'incidents', 'applications', 'recent', 'alerts'.",
        },
        level: {
          type: SchemaType.STRING,
          description: "Optional school level filter: ALL, PRE_PRIMARY, PRIMARY, JUNIOR, SENIOR.",
        },
        filters: {
          type: SchemaType.OBJECT,
          description: "Optional key-value query parameters such as { student, class, date, days, status, limit }.",
          properties: {},
        },
      },
      required: ["module"],
    },
    execute: async (args, ctx) => {
      if (String(args.module).toLowerCase() === "catalog") {
        return getApiCatalog();
      }
      if (!args.submodule || !args.feature) {
        return {
          error: "Provide submodule and feature along with module, or use module='catalog' to list endpoints.",
        };
      }
      const params: ApiQueryParams = {
        ...(args.filters || {}),
        ...(args.level ? { level: args.level } : {}),
      };
      return runRegistry(args.module, args.submodule, args.feature, params, ctx);
    },
  },
];

const toolMap = new Map<string, AIToolDefinition>();
for (const t of AI_TOOL_DEFINITIONS) {
  toolMap.set(t.name, t);
}

export function getGeminiFunctionDeclarations() {
  return AI_TOOL_DEFINITIONS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: {
      type: SchemaType.OBJECT,
      properties: tool.parameters.properties as unknown as Record<string, Schema>,
      required: tool.parameters.required,
    },
  }));
}

export async function executeAITool(
  name: string,
  rawArgs: unknown,
  baseCtx: AIToolContext
): Promise<{ label: string; result: any }> {
  const tool = toolMap.get(name);
  if (!tool) {
    return { label: name, result: { error: `Unknown tool: ${name}` } };
  }

  const args = (rawArgs && typeof rawArgs === "object" ? rawArgs : {}) as Record<string, any>;
  const effectiveLevel = normalizeLevel((args.level as string | undefined) || baseCtx.level);

  const ctx: ApiContext = {
    tenantId: baseCtx.tenantId,
    userId: baseCtx.userId,
    roleName: baseCtx.roleName,
    level: effectiveLevel,
  };

  const result = await tool.execute(args, ctx);
  return { label: tool.label, result };
}
