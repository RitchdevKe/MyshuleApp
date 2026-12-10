import React from "react";
import RouteClient from "./RouteClient";
import { getRoutes, getRouteOptions } from "./actions";

export default async function RoutesPage() {
  const [routes, { vehicles, drivers }] = await Promise.all([getRoutes(), getRouteOptions()]);
  return <RouteClient routes={routes} vehicles={vehicles} drivers={drivers} />;
}
