import { getCounsellingSessions, getCounsellingAccessLog, getDisciplineFormData } from "@/app/actions/student-life/discipline";
import CounsellingClient from "./CounsellingClient";

export default async function CounsellingPage() {
  const [sessionsRes, log, formDataRes] = await Promise.all([getCounsellingSessions(), getCounsellingAccessLog(), getDisciplineFormData()]);
  return (
    <CounsellingClient
      initialSessions={sessionsRes.data}
      initialLog={log}
      formData={formDataRes.data}
      loadError={!sessionsRes.success ? sessionsRes.error : !formDataRes.success ? formDataRes.error : ""}
    />
  );
}
