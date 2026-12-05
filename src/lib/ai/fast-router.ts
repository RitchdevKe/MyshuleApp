import type { NormalizedLevel } from "@/lib/api/context";

export type FastIntentPlan = {
  toolName: string;
  args: Record<string, any>;
  statusLabel: string;
};

const TRIVIAL_GREETINGS =
  /^(hi+|hello+|hey+|good\s+(morning|afternoon|evening)|thanks?|thank\s+you|ok(?:ay)?|cool|great|yes|no)[!.\s]*$/i;

function extractStudentQuery(prompt: string): string | null {
  // Check for admission number patterns first (e.g. ADM-102, 2024/019, STU004)
  const admMatch = prompt.match(/\b([A-Z]{2,5}[-/]\d{2,6}|\d{3,6}\/\d{2,4})\b/i);
  if (admMatch) return admMatch[1].trim();

  // Patterns like: "has John Doe cleared fees", "fee balance for Jane Wanjiku", "does Brian owe fees"
  const patterns = [
    /(?:has|have|did)\s+([a-z][a-z'\-]+(?:\s+[a-z][a-z'\-]+){0,2})\s+(?:cleared|paid|settled|finished)/i,
    /(?:does|is)\s+([a-z][a-z'\-]+(?:\s+[a-z][a-z'\-]+){0,2})\s+(?:owe|cleared|owing|paid)/i,
    /(?:fee\s+balance|fees?|clearance|balance)\s+(?:for|of)\s+([a-z][a-z'\-]+(?:\s+[a-z][a-z'\-]+){0,2})/i,
    /(?:check|show|get)\s+([a-z][a-z'\-]+(?:\s+[a-z][a-z'\-]+){1,2})(?:'s)?\s+(?:fee|fees|clearance|balance)/i,
  ];

  const stopWords = new Set([
    "student",
    "students",
    "the",
    "a",
    "an",
    "this",
    "today",
    "school",
    "term",
    "all",
    "my",
    "our",
  ]);

  for (const regex of patterns) {
    const m = prompt.match(regex);
    if (m?.[1]) {
      const candidate = m[1]
        .replace(/[?.!,]+$/g, "")
        .trim();
      const firstWord = candidate.toLowerCase().split(/\s+/)[0];
      if (candidate.length >= 2 && !stopWords.has(firstWord)) {
        return candidate;
      }
    }
  }

  return null;
}

export function detectFastIntent(
  prompt: string,
  activeLevel: NormalizedLevel
): FastIntentPlan[] {
  const clean = prompt.trim();
  if (!clean || TRIVIAL_GREETINGS.test(clean)) {
    return [];
  }

  // 1. Daily Brief
  if (
    /\b(daily\s+brief|morning\s+brief|today'?s?\s+brief|brief\s+for\s+today|daily\s+summary|school\s+brief)\b/i.test(
      clean
    )
  ) {
    return [
      {
        toolName: "get_daily_brief",
        args: { level: activeLevel },
        statusLabel: "Fetching Daily Brief…",
      },
    ];
  }

  // 2. Sick Students / Clinic Visits
  if (
    /\b(sick|clinic|nurse|infirmary|medical\s+visits?|hospital|health\s+visits?|ill\s+students?)\b/i.test(
      clean
    )
  ) {
    return [
      {
        toolName: "get_sick_students_clinic",
        args: { days: 30, level: activeLevel },
        statusLabel: "Checking clinic & health records…",
      },
    ];
  }

  // 3. Specific Student Fee Clearance (check before generic attendance/finance)
  if (/\b(fee|fees|cleared|clearance|balance|owe|owing|tuition|paid)\b/i.test(clean)) {
    const studentQuery = extractStudentQuery(clean);
    if (studentQuery) {
      return [
        {
          toolName: "check_student_fee_clearance",
          args: { student: studentQuery },
          statusLabel: `Checking fee clearance for ${studentQuery}…`,
        },
      ];
    }
  }

  // 4. Attendance Today
  if (
    /\b(attendance|present\s+today|absent\s+today|absentees|how\s+many\s+students\s+(?:are\s+)?present|who\s+is\s+absent)\b/i.test(
      clean
    )
  ) {
    return [
      {
        toolName: "get_attendance_report",
        args: { level: activeLevel },
        statusLabel: "Checking today's attendance…",
      },
    ];
  }

  // 5. Financial Overview / Debtors
  const wantsDebtors = /\b(debtors?|arrears|defaulters?|unpaid|overdue|owes?\s+fees?)\b/i.test(clean);
  const wantsFinanceSummary =
    /\b(fee\s+collection|financial\s+overview|finance\s+overview|revenue|collected\s+today|collections?)\b/i.test(
      clean
    );

  if (wantsDebtors && wantsFinanceSummary) {
    return [
      {
        toolName: "get_financial_overview",
        args: { view: "summary", level: activeLevel },
        statusLabel: "Fetching financial overview…",
      },
      {
        toolName: "get_financial_overview",
        args: { view: "debtors", level: activeLevel },
        statusLabel: "Fetching top fee debtors…",
      },
    ];
  }
  if (wantsDebtors) {
    return [
      {
        toolName: "get_financial_overview",
        args: { view: "debtors", level: activeLevel },
        statusLabel: "Checking fee debtors & arrears…",
      },
    ];
  }
  if (wantsFinanceSummary) {
    return [
      {
        toolName: "get_financial_overview",
        args: { view: "summary", level: activeLevel },
        statusLabel: "Fetching fee collections & revenue…",
      },
    ];
  }

  // 6. Staff on Leave
  if (
    /\b(staff\s+on\s+leave|teachers?\s+on\s+leave|who\s+is\s+on\s+leave|leave\s+requests?)\b/i.test(
      clean
    )
  ) {
    return [
      {
        toolName: "get_staff_and_leave",
        args: { focus: "leave" },
        statusLabel: "Checking staff leave records…",
      },
    ];
  }

  return [];
}
