import { getVehicles, getVehicleStats, getDrivers } from "./actions";
import VehiclesClient from "./VehiclesClient";

export default async function VehiclesPage() {
  const [vehicles, stats, drivers] = await Promise.all([getVehicles(), getVehicleStats(), getDrivers()]);
  return <VehiclesClient initialVehicles={vehicles} initialStats={stats} drivers={drivers} />;
}
