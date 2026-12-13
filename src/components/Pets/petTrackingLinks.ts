import { demoPets } from "../Dashboard/ui/dashboardDemoData.ts";

export function petMapHref(petId?: string | null) {
  if (!petId || petId === "all") return "/owner-dashboard?pet=all";
  const mapId = petId.startsWith("db-") || demoPets.some(pet => pet.id === petId) ? petId : `db-${petId}`;
  return `/owner-dashboard?pet=${encodeURIComponent(mapId)}`;
}

export function petRouteHref(petId: string, date?: string) {
  const day = date ? `&date=${encodeURIComponent(date)}` : "";
  return `${petMapHref(petId)}&view=route${day}`;
}

export function petWalkHref(petId: string, walkId: number) {
  return `${petMapHref(petId)}&walk=${walkId}`;
}

export function petWalkHistoryHref(petId: string) {
  return `${petSectionHref("/routes/recent", petId)}&tab=walks`;
}

export function petSectionHref(path: "/routes/recent" | "/geofence", petId?: string | null) {
  return petId && petId !== "all" ? `${path}?petId=${encodeURIComponent(petId)}` : path;
}
