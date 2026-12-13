import { Pet } from "./FiruappStyles.ts";

export const demoPets: Pet[] = [
  {
    id: "mock-2",
    name: "Bella (Demo)",
    status: "active",
    zoneStatus: "inside",
    ownerName: "Demo owner",
    city: "Medellín",
    imageUrl: "/german.png",
    breed: "German Shepherd",
    battery: 82,
  },
  {
    id: "mock-3",
    name: "Rocky (Demo)",
    status: "lost",
    ownerName: "Demo owner",
    city: "Medellín",
    imageUrl: "/labrador.png",
    breed: "Labrador",
    battery: 18,
  },
];

const demoZoneKey = (petId: string) => `firuapp-demo-zone-enabled:${petId}`;

export function isDemoGeofenceEnabled(petId: string) {
  if (!demoPets.some(pet => pet.id === petId)) return false;
  try {
    return window.localStorage.getItem(demoZoneKey(petId)) !== "false";
  } catch {
    return true;
  }
}

export function setDemoGeofenceEnabled(petId: string, enabled: boolean) {
  if (!demoPets.some(pet => pet.id === petId)) throw new Error("Mascota de demostración desconocida.");
  if (enabled) window.localStorage.removeItem(demoZoneKey(petId));
  else window.localStorage.setItem(demoZoneKey(petId), "false");
}

export const createDemoPetLocations = (reportedAt = Date.now()) => {
  const timestamp = new Date(reportedAt - 1000).toISOString();
  return demoPets.map((pet, index) => ({
    id: `mock-location-${pet.id}`,
    petId: pet.id,
    petName: pet.name,
    ownerName: pet.ownerName,
    latitude: 6.2442 + index * 0.004,
    longitude: -75.5812 - index * 0.005,
    city: pet.city,
    address: "Demo location",
    timestamp,
    imageUrl: pet.imageUrl,
    status: pet.status,
    batteryPercent: pet.battery,
  }));
};

export function createDemoGeofence(location: {
  id: string | number; petId?: string | number; petName?: string; latitude: number; longitude: number;
}) {
  const petId = String(location.petId ?? location.id);
  return {
    id: `mock-zone-${petId}`,
    type: "circle" as const,
    petId,
    petName: location.petName || "",
    name: "Zona de demostración",
    enabled: isDemoGeofenceEnabled(petId),
    center: [location.latitude, location.longitude] as [number, number],
    radiusMeters: demoPets.find(pet => pet.id === petId)?.status === "lost" ? 520 : 620,
  };
}
