import { getMessageTemplates, getCommunicationTriggers, getAnalytics } from "./actions";
import ReportsAutomationClient from "./ReportsClient";

export default async function ReportsAutomationPage() {
  const [templates, triggers, analytics] = await Promise.all([getMessageTemplates(), getCommunicationTriggers(), getAnalytics()]);
  return <ReportsAutomationClient initialTemplates={templates} initialTriggers={triggers} analytics={analytics} />;
}
