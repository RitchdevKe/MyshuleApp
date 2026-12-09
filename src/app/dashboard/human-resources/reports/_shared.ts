// Shared helpers for the HR report pages (server code only).

export const DEPT_LABEL: Record<string, string> = {
  ACADEMICS: "Academic Staff",
  ADMINISTRATION: "Administration",
  TRANSPORT: "Transport",
  KITCHEN: "Kitchen",
  SUPPORT: "Support & Maintenance",
};

export const deptLabel = (d: string | null | undefined) => (d ? DEPT_LABEL[d] ?? d : "Unassigned");

export function genderOf(g: string | null | undefined): "Male" | "Female" | "Other" | "Not recorded" {
  const v = (g ?? "").trim().toUpperCase();
  if (v === "MALE" || v === "M") return "Male";
  if (v === "FEMALE" || v === "F") return "Female";
  if (v) return "Other";
  return "Not recorded";
}

export const YEAR_MS = 1000 * 60 * 60 * 24 * 365.25;
