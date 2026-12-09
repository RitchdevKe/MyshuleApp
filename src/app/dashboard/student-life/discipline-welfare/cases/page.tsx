import { getDisciplineCases, getDisciplineFormData } from "@/app/actions/student-life/discipline";
import CasesClient from "./CasesClient";

export default async function DisciplineCasesPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const [sp, casesRes, formDataRes] = await Promise.all([searchParams, getDisciplineCases(), getDisciplineFormData()]);

  return (
    <CasesClient
      initialCases={casesRes.data}
      loadError={casesRes.success ? (formDataRes.success ? "" : formDataRes.error) : casesRes.error}
      formData={formDataRes.data}
      openNew={sp?.new === "1"}
    />
  );
}
