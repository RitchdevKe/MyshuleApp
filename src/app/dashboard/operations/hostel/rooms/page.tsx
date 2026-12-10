import React from "react";
import { getRooms, getHostels } from "./actions";
import ClientRooms from "./ClientRooms";

export default async function RoomsPage() {
  const [roomsRes, hostelsRes] = await Promise.all([getRooms(), getHostels()]);
  const rooms = roomsRes.success ? roomsRes.data : [];
  const hostels = hostelsRes.success ? hostelsRes.data : [];
  return <ClientRooms initialRooms={rooms} hostels={hostels} />;
}
