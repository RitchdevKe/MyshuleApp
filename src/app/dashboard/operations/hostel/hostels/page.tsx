import React from "react";
import { getHostels } from "./actions";
import HostelsClient from "./HostelsClient";

export const metadata = {
  title: "Hostels | School Management System",
};

export default async function HostelsPage() {
  const initialHostels = await getHostels();
  return <HostelsClient initialHostels={initialHostels} />;
}
