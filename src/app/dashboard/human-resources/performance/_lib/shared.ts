// Constants and pure helpers shared by the Performance pages (safe to import from client and server code).

export const APPRAISAL_CYCLES = ["Term 1", "Term 2", "Term 3", "Mid-Year", "Annual"] as const;

/** Status flow: Draft -> Submitted -> Completed (a submitted appraisal can be returned to Draft). */
export const APPRAISAL_STATUSES = ["Draft", "Submitted", "Completed"] as const;
export type AppraisalStatus = (typeof APPRAISAL_STATUSES)[number];

export const SCORE_MIN = 1;
export const SCORE_MAX = 5;

export const GOAL_STATUSES = ["On Track", "At Risk", "Off Track", "Completed"] as const;

export const FEEDBACK_CATEGORIES = ["Leadership", "Teamwork", "Innovation", "Core Values"] as const;

/** The appraisal period is stored in Appraisal.type as "<cycle> <year>", e.g. "Term 1 2026". */
export function periodLabel(cycle: string, year: number) {
  return `${cycle} ${year}`;
}

export function splitPeriod(type: string): { cycle: string; year: number | null } {
  const m = /^(.*)\s(\d{4})$/.exec(type.trim());
  if (!m) return { cycle: type, year: null };
  return { cycle: m[1], year: Number(m[2]) };
}

export function ratingFor(score: number | null) {
  if (score === null || score === undefined) return "Not rated";
  if (score >= 4.5) return "Outstanding";
  if (score >= 4.0) return "Exceeds Expectations";
  if (score >= 3.0) return "Meets Expectations";
  return "Needs Improvement";
}

export type StaffOption = { id: string; name: string; role: string; department: string };

export type AppraisalRow = {
  id: string;
  staffId: string;
  employee: string;
  role: string;
  reviewerId: string;
  reviewer: string;
  period: string;
  cycle: string;
  year: number | null;
  score: number | null;
  rating: string;
  status: string;
  notes: string;
  date: string;
  addedBy: string;
};

export type GoalRow = {
  id: string;
  staffId: string;
  owner: string;
  department: string;
  title: string;
  description: string;
  progress: number;
  status: string;
  dueDate: string;
  addedBy: string;
};

export type FeedbackRow = {
  id: string;
  recipientId: string;
  recipientName: string;
  senderId: string;
  senderName: string;
  type: string;
  date: string;
  content: string;
  likes: number;
  addedBy: string;
};

export type ActionResult<T = undefined> = { ok: true; row?: T; message?: string } | { ok: false; error: string };

/** Tells the Performance layout to reload its header stats after a change. */
export const PERFORMANCE_CHANGED_EVENT = "performance:changed";
