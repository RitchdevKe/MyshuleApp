"use server";

import prisma from "@/lib/prisma";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { requireTenantId } from "@/lib/tenant";

// Note: no revalidatePath here on purpose. The campaigns client updates its own state from the
// returned row, and re-rendering the page inside the action kept the UI "Saving..." for 10-30s.
// Dynamic pages are re-fetched on navigation, so other views stay current.
export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const CAMPAIGN_STATUSES = ["Active", "Scheduled", "Completed"];
const SURVEY_STATUSES = ["Active", "Closed"];

function str(v: unknown) {
  return typeof v === "string" ? v.trim() : "";
}

function fail(fieldErrors: Record<string, string>): ActionResult<never> {
  return { ok: false, error: "Please fix the highlighted fields.", fieldErrors };
}

function errMsg(error: unknown, what: string) {
  console.error(`engagement: ${what} failed`, error);
  return `Could not ${what}. Please try again.`;
}

// ---------- Header stats (real, tenant-scoped) ----------

export async function getEngagementLayoutStats() {
  try {
    const tenantId = await requireTenantId();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const [activeCampaigns, upcomingEvents, surveyAgg, activeStudents, participating] = await Promise.all([
      prisma.engagementCampaign.count({ where: { tenantId, status: "Active" } }),
      prisma.engagementEvent.count({ where: { tenantId, date: { gte: startOfToday } } }),
      prisma.engagementSurvey.aggregate({ where: { tenantId }, _sum: { responses: true } }),
      prisma.student.count({ where: { tenantId, status: "ACTIVE" } }),
      prisma.student.count({ where: { tenantId, status: "ACTIVE", extracurricularMemberships: { some: {} } } }),
    ]);
    return {
      activeCampaigns,
      upcomingEvents,
      surveyResponses: surveyAgg._sum.responses ?? 0,
      participationRate: activeStudents > 0 ? Math.round((participating / activeStudents) * 100) : 0,
    };
  } catch (error) {
    console.error("getEngagementLayoutStats failed", error);
    return { activeCampaigns: 0, upcomingEvents: 0, surveyResponses: 0, participationRate: 0 };
  }
}

// ---------- Campaigns ----------

function parseCampaign(input: Record<string, unknown>) {
  const name = str(input.name);
  const target = str(input.target);
  const status = str(input.status) || "Active";
  const convRaw = str(input.conversion).replace(/%$/, "");
  const errors: Record<string, string> = {};
  if (!name) errors.name = "Name is required.";
  else if (name.length > 120) errors.name = "Name must be 120 characters or fewer.";
  if (!target) errors.target = "Target audience is required.";
  if (!CAMPAIGN_STATUSES.includes(status)) errors.status = "Choose a valid status.";
  let conversion: string | null = null;
  if (convRaw) {
    const n = Number(convRaw);
    if (!Number.isFinite(n) || n < 0 || n > 100) errors.conversion = "Conversion must be a number from 0 to 100.";
    else conversion = `${Math.round(n)}%`;
  }
  return { errors, fields: { name, target, status, conversion } };
}

export async function createCampaign(input: Record<string, unknown>) {
  const { errors, fields } = parseCampaign(input);
  if (Object.keys(errors).length) return fail(errors);
  try {
    const actor = await getActor();
    const row = await prisma.engagementCampaign.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "EngagementCampaign", row.id, { name: row.name });
    return { ok: true as const, data: row };
  } catch (error) {
    return { ok: false as const, error: errMsg(error, "create the campaign") };
  }
}

export async function updateCampaign(id: string, input: Record<string, unknown>) {
  const { errors, fields } = parseCampaign(input);
  if (Object.keys(errors).length) return fail(errors);
  try {
    const actor = await getActor();
    const res = await prisma.engagementCampaign.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) return { ok: false as const, error: "Campaign not found." };
    await audit(actor, "UPDATE", "EngagementCampaign", id, { name: fields.name, status: fields.status });
    const row = await prisma.engagementCampaign.findFirst({ where: { id, tenantId: actor.tenantId } });
    return { ok: true as const, data: row! };
  } catch (error) {
    return { ok: false as const, error: errMsg(error, "update the campaign") };
  }
}

export async function deleteCampaign(id: string) {
  try {
    const actor = await getActor();
    const row = await prisma.engagementCampaign.findFirst({ where: { id, tenantId: actor.tenantId }, select: { name: true } });
    const res = await prisma.engagementCampaign.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (res.count === 0) return { ok: false as const, error: "Campaign not found." };
    await audit(actor, "DELETE", "EngagementCampaign", id, { name: row?.name ?? null });
    return { ok: true as const, data: id };
  } catch (error) {
    return { ok: false as const, error: errMsg(error, "delete the campaign") };
  }
}

// ---------- Events ----------

function parseEvent(input: Record<string, unknown>) {
  const name = str(input.name);
  const location = str(input.location);
  const dateStr = str(input.date);
  const rsvpsRaw = str(input.rsvps);
  const errors: Record<string, string> = {};
  if (!name) errors.name = "Name is required.";
  else if (name.length > 120) errors.name = "Name must be 120 characters or fewer.";
  if (!location) errors.location = "Location is required.";
  const date = dateStr ? new Date(dateStr) : null;
  if (!date || isNaN(date.getTime())) errors.date = "A valid date is required.";
  let rsvps = "0";
  if (rsvpsRaw) {
    const m = rsvpsRaw.match(/^(\d+)(?:\s*\/\s*(\d+))?$/);
    if (!m) errors.rsvps = "RSVPs must be a number, or confirmed/invited like 12/40.";
    else if (m[2] && Number(m[1]) > Number(m[2])) errors.rsvps = "Confirmed RSVPs cannot exceed invited.";
    else rsvps = m[2] ? `${m[1]}/${m[2]}` : m[1];
  }
  return { errors, fields: { name, location, date: date as Date, rsvps } };
}

export async function createEvent(input: Record<string, unknown>) {
  const { errors, fields } = parseEvent(input);
  if (Object.keys(errors).length) return fail(errors);
  try {
    const actor = await getActor();
    const row = await prisma.engagementEvent.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "EngagementEvent", row.id, { name: row.name, date: row.date.toISOString() });
    return { ok: true as const, data: row };
  } catch (error) {
    return { ok: false as const, error: errMsg(error, "create the event") };
  }
}

export async function updateEvent(id: string, input: Record<string, unknown>) {
  const { errors, fields } = parseEvent(input);
  if (Object.keys(errors).length) return fail(errors);
  try {
    const actor = await getActor();
    const res = await prisma.engagementEvent.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) return { ok: false as const, error: "Event not found." };
    await audit(actor, "UPDATE", "EngagementEvent", id, { name: fields.name });
    const row = await prisma.engagementEvent.findFirst({ where: { id, tenantId: actor.tenantId } });
    return { ok: true as const, data: row! };
  } catch (error) {
    return { ok: false as const, error: errMsg(error, "update the event") };
  }
}

export async function deleteEvent(id: string) {
  try {
    const actor = await getActor();
    const row = await prisma.engagementEvent.findFirst({ where: { id, tenantId: actor.tenantId }, select: { name: true } });
    const res = await prisma.engagementEvent.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (res.count === 0) return { ok: false as const, error: "Event not found." };
    await audit(actor, "DELETE", "EngagementEvent", id, { name: row?.name ?? null });
    return { ok: true as const, data: id };
  } catch (error) {
    return { ok: false as const, error: errMsg(error, "delete the event") };
  }
}

// ---------- Surveys ----------

function parseSurvey(input: Record<string, unknown>) {
  const name = str(input.name);
  const audience = str(input.audience);
  const status = str(input.status) || "Active";
  const respRaw = str(input.responses);
  const errors: Record<string, string> = {};
  if (!name) errors.name = "Name is required.";
  else if (name.length > 120) errors.name = "Name must be 120 characters or fewer.";
  if (!audience) errors.audience = "Audience is required.";
  if (!SURVEY_STATUSES.includes(status)) errors.status = "Choose a valid status.";
  let responses = 0;
  if (respRaw) {
    const n = Number(respRaw);
    if (!Number.isInteger(n) || n < 0) errors.responses = "Responses must be a whole number, 0 or more.";
    else responses = n;
  }
  return { errors, fields: { name, audience, status, responses } };
}

export async function createSurvey(input: Record<string, unknown>) {
  const { errors, fields } = parseSurvey(input);
  if (Object.keys(errors).length) return fail(errors);
  try {
    const actor = await getActor();
    const row = await prisma.engagementSurvey.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...fields } });
    await audit(actor, "CREATE", "EngagementSurvey", row.id, { name: row.name });
    return { ok: true as const, data: row };
  } catch (error) {
    return { ok: false as const, error: errMsg(error, "create the survey") };
  }
}

export async function updateSurvey(id: string, input: Record<string, unknown>) {
  const { errors, fields } = parseSurvey(input);
  if (Object.keys(errors).length) return fail(errors);
  try {
    const actor = await getActor();
    const res = await prisma.engagementSurvey.updateMany({ where: { id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    if (res.count === 0) return { ok: false as const, error: "Survey not found." };
    await audit(actor, "UPDATE", "EngagementSurvey", id, { name: fields.name, status: fields.status });
    const row = await prisma.engagementSurvey.findFirst({ where: { id, tenantId: actor.tenantId } });
    return { ok: true as const, data: row! };
  } catch (error) {
    return { ok: false as const, error: errMsg(error, "update the survey") };
  }
}

export async function deleteSurvey(id: string) {
  try {
    const actor = await getActor();
    const row = await prisma.engagementSurvey.findFirst({ where: { id, tenantId: actor.tenantId }, select: { name: true } });
    const res = await prisma.engagementSurvey.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (res.count === 0) return { ok: false as const, error: "Survey not found." };
    await audit(actor, "DELETE", "EngagementSurvey", id, { name: row?.name ?? null });
    return { ok: true as const, data: id };
  } catch (error) {
    return { ok: false as const, error: errMsg(error, "delete the survey") };
  }
}
