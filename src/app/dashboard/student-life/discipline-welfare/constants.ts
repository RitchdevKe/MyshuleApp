// Shared labels for the Discipline & Welfare pages (safe to import from client and server code).

export const SEVERITIES = [
  { value: "MINOR", label: "Minor" },
  { value: "MODERATE", label: "Moderate" },
  { value: "SEVERE", label: "Severe" },
] as const;

export const CASE_STATUSES = [
  { value: "OPEN", label: "Open" },
  { value: "RESOLVED", label: "Closed / resolved" },
] as const;

// Counselling sessions are WelfareSession rows whose category is a session type.
export const SESSION_TYPES = ["Initial Intake", "Weekly Session", "Follow-up", "Crisis Assessment", "Academic", "Behavioral", "Personal"] as const;

// Status values overlap with the Operations > Health > Welfare module (OPEN / RESOLVED / REFERRED).
export const SESSION_STATUSES = [
  { value: "OPEN", label: "Scheduled" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "RESOLVED", label: "Completed" },
  { value: "REFERRED", label: "Referred" },
] as const;

// Interventions are WelfareSession rows with category "INTERVENTION" (no dedicated table yet).
export const INTERVENTION_STATUSES = [
  { value: "OPEN", label: "Active" },
  { value: "MONITORING", label: "Monitoring" },
  { value: "RESOLVED", label: "Completed" },
] as const;

export const INTERVENTION_ACTIONS = ["Mentor assigned", "Behaviour contract", "Counselling referral", "Parent conference", "Academic support", "Peer mediation", "Other"] as const;

export function labelOf(list: readonly { value: string; label: string }[], value: string | null | undefined) {
  return list.find((x) => x.value === value)?.label ?? value ?? "";
}
