import prisma from "@/lib/prisma";
import { headers } from "next/headers";
import { getPortalFromHost, PortalType } from "@/lib/portal";

const NON_TENANT_PREFIXES = new Set(["app", "parent", "student", "localhost", "127"]);

export async function getLoginBranding(): Promise<{
  portal: PortalType;
  backgroundUrl?: string;
  schoolName?: string;
  showSchoolName: boolean;
}> {
  const headersList = await headers();
  const host = headersList.get("host") || "";
  const portal = getPortalFromHost(host);
  const domainPrefix = host.split(":")[0].split(".")[0].toLowerCase();

  let tenant = null;

  try {
    if (domainPrefix && !NON_TENANT_PREFIXES.has(domainPrefix)) {
      tenant = await prisma.tenant.findUnique({
        where: { domainPrefix },
      });
    }

    if (!tenant) {
      tenant = await prisma.tenant.findFirst();
    }
  } catch (err: any) {
    console.warn("Could not query tenant branding from database (using fallback defaults):", err?.message || err);
  }

  return {
    portal,
    backgroundUrl: tenant?.loginBackgroundUrl || undefined,
    schoolName: tenant?.loginDisplayName || tenant?.name || undefined,
    showSchoolName: tenant?.showSchoolNameOnLogin ?? true,
  };
}
