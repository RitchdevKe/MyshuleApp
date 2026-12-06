import { getLessonPlanningData } from "@/app/actions/teaching";
import LessonPlanningClient from "./LessonPlanningClient";

export default async function LessonPlanningPage() {
  const data = await getLessonPlanningData();
  return <LessonPlanningClient data={data} />;
}
