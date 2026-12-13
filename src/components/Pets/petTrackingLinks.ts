import { demoPets } from "../Dashboard/ui/dashboardDemoData.ts";

export function petMapHref(petId?: string | null) {
  if (!petId || petId === "all") return "/owner-dashboard?pet=all";
  const mapId = demoPets.some(pet => pet.id === petId) ? petId : `db-${petId}`;
  return `/owner-dashboard?pet=${encodeURIComponent(mapId)}`;
}

export function petSectionHref(path: "/routes/recent" | "/geofence", petId?: string | null) {
  return petId && petId !== "all" ? `${path}?petId=${encodeURIComponent(petId)}` : path;
}
