import React from "react";
import { getTrips, getTripOptions } from "./actions";
import TripsClient from "./TripsClient";

export const metadata = {
  title: "Trips - Transport Operations",
};

export default async function TripsPage() {
  const [trips, { routes, vehicles, drivers }] = await Promise.all([getTrips(), getTripOptions()]);
  return <TripsClient initialTrips={trips} routes={routes} vehicles={vehicles} drivers={drivers} />;
}
