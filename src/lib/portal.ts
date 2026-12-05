export type PortalType = "staff" | "parent" | "student";

export function getPortalFromHost(hostHeader?: string | null): PortalType {
  if (!hostHeader) return "staff";
  const host = hostHeader.split(":")[0].trim().toLowerCase();

  if (host.startsWith("parent.")) return "parent";
  if (host.startsWith("student.")) return "student";
  return "staff";
}

export function getPortalHomePath(portal: PortalType): string {
  if (portal === "parent") return "/parent-portal/home";
  if (portal === "student") return "/student-portal/home";
  return "/dashboard";
}

export function getPortalLabel(portal: PortalType): string {
  if (portal === "parent") return "Parent Portal";
  if (portal === "student") return "Student Portal";
  return "Administration & Staff Workspace";
}

export function getPortalUrl(portal: PortalType): string {
  if (portal === "parent") return "https://parent.myshule.ke";
  if (portal === "student") return "https://student.myshule.ke";
  return "https://app.myshule.ke";
}
