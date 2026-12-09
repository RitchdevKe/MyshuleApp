import React from "react";
import { getGoalsData } from "./actions";
import GoalsClient from "./GoalsClient";

export default async function GoalsPage() {
  const { goals, staff } = await getGoalsData();
  return <GoalsClient initialGoals={goals} staff={staff} />;
}
