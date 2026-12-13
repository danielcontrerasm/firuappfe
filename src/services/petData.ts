const collectionKeys = ["content", "items", "pets", "results", "rows", "payload", "records", "data"];
const locationKeys = ["locations", ...collectionKeys];

/**
 * API deployments return pet collections in several compatible envelopes
 * (array, content/items, or a nested data/payload response). Keep the page
 * selectors independent of that transport detail.
 */
function extractCollection(value: unknown, keys: string[]): any[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];

  const record = value as Record<string, unknown>;
  for (const key of keys) {
    const nested = extractCollection(record[key], keys);
    if (nested.length) return nested;
  }

  return [];
}

export const extractPetDtos = (value: unknown) => extractCollection(value, collectionKeys);
export const extractPetLocations = (value: unknown) => extractCollection(value, locationKeys);

export type PetZone = "inside" | "outside";

export function normalizePetZone(value?: string): PetZone | undefined {
  const status = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (["in_geofence", "inside_geofence", "in_safe_zone", "inside_safe_zone", "inside"].includes(status)) return "inside";
  if (["out_of_geofence", "outside_geofence", "outside_safe_zone", "outside"].includes(status)) return "outside";
  return undefined;
}

export function readPetBattery(record: Record<string, unknown>): number | undefined {
  for (const key of ["batteryPercent", "batteryPercentage", "battery_percent", "battery", "batteryLevel"]) {
    const raw = record[key];
    if (raw == null || String(raw).trim() === "") continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    const fraction = value > 0 && (value < 1 || (value === 1 && (key === "battery" || key === "batteryLevel")));
    return Math.max(0, Math.min(100, Math.round(fraction ? value * 100 : value)));
  }
  return undefined;
}
