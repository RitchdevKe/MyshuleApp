"use server";

import { HardwareType, HardwareStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";

export async function getHardwareDevices() {
  const DEFAULT_TENANT_ID = await requireTenantId();
  return await prisma.hardwareDevice.findMany({
    where: { tenantId: DEFAULT_TENANT_ID },
    orderBy: { createdAt: 'desc' }
  });
}

export async function createHardwareDevice(data: {
  name: string;
  type: HardwareType;
  ipAddress?: string;
  macAddress?: string;
  location?: string;
}) {
  const DEFAULT_TENANT_ID = await requireTenantId();
  const result = await prisma.hardwareDevice.create({
    data: {
      tenantId: DEFAULT_TENANT_ID,
      ...data,
      status: "OFFLINE"
    }
  });

  revalidatePath("/dashboard/settings/integrations/hardware");
  return { success: true, id: result.id };
}

export async function deleteHardwareDevice(id: string) {
  await prisma.hardwareDevice.delete({
    where: { id }
  });
  revalidatePath("/dashboard/settings/integrations/hardware");
  return { success: true };
}
