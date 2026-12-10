"use server";

// Communication > Engagement shares EngagementCampaign / EngagementEvent / EngagementSurvey with
// Student Life > Engagement. Delegate to the Student Life actions so both screens use the same
// validation, statuses, tenant scoping (session school), ownership stamps and audit log.
import * as shared from "@/app/actions/student-life/engagement";

export async function createCampaign(input: Record<string, unknown>) { return shared.createCampaign(input); }
export async function updateCampaign(id: string, input: Record<string, unknown>) { return shared.updateCampaign(id, input); }
export async function deleteCampaign(id: string) { return shared.deleteCampaign(id); }

export async function createEvent(input: Record<string, unknown>) { return shared.createEvent(input); }
export async function updateEvent(id: string, input: Record<string, unknown>) { return shared.updateEvent(id, input); }
export async function deleteEvent(id: string) { return shared.deleteEvent(id); }

export async function createSurvey(input: Record<string, unknown>) { return shared.createSurvey(input); }
export async function updateSurvey(id: string, input: Record<string, unknown>) { return shared.updateSurvey(id, input); }
export async function deleteSurvey(id: string) { return shared.deleteSurvey(id); }
