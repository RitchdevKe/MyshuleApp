import { getInterventions, getDisciplineFormData } from "@/app/actions/student-life/discipline";
import InterventionsClient from "./InterventionsClient";

export default async function InterventionsPage() {
  const [res, formDataRes] = await Promise.all([getInterventions(), getDisciplineFormData()]);
  return (
    <InterventionsClient
      initial={res.data}
      formData={formDataRes.data}
      loadError={!res.success ? res.error : !formDataRes.success ? formDataRes.error : ""}
    />
  );
}
