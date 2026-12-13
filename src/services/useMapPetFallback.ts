import { useEffect, useState } from "react";
import axios from "axios";
import { buildApiUrl } from "../config/runtime";
import { isOwnedByCurrentUser } from "./auth.ts";
import { extractPetLocations, readPetBattery } from "./petData.ts";

function findMapPet(data: unknown, petId: string) {
  const fixes = extractPetLocations(data).filter(fix => {
    const id = fix?.petId ?? fix?.pet_id ?? fix?.pet?.id ?? fix?.pet?.petId ?? fix?.pet?.pet_id;
    return id != null && String(id) === petId && isOwnedByCurrentUser(fix);
  });
  const timestamp = (fix: any) => fix.timestamp ?? fix.updatedAt ?? fix.createdAt;
  const latest = fixes.reduce((last, fix) =>
    !last || (Date.parse(timestamp(fix)) || 0) >= (Date.parse(timestamp(last)) || 0) ? fix : last, null);
  if (!latest) return undefined;
  const latitude = Number(latest.latitude);
  const longitude = Number(latest.longitude);
  const hasCoordinates = latest.latitude != null && latest.longitude != null
    && String(latest.latitude).trim() !== "" && String(latest.longitude).trim() !== ""
    && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  return {
    id: petId,
    name: latest.petName ?? latest.name ?? latest.pet?.name ?? `Mascota ${petId}`,
    status: latest.status ?? latest.pet?.status ?? "active",
    zoneStatus: latest.zoneStatus ?? latest.pet?.zoneStatus,
    ownerName: latest.ownerName ?? latest.owner?.name ?? latest.pet?.owner?.name ?? "",
    city: latest.city ?? latest.address?.city ?? latest.pet?.city ?? "",
    neighborhood: latest.neighborhood ?? latest.address?.neighborhood ?? latest.pet?.neighborhood ?? "",
    location: hasCoordinates ? [latitude, longitude] : undefined,
    imageUrl: latest.imageUrl ?? latest.avatarUrl ?? latest.pet?.imageUrl ?? latest.pet?.avatarUrl,
    breed: latest.pet?.breed ?? latest.breed,
    lastReportAt: timestamp(latest),
    batteryPercent: readPetBattery(latest) ?? (latest.pet && readPetBattery(latest.pet)),
  };
}

// The map also lists pets supplied by the account's GPS feed before their directory record is available.
export function useMapPetFallback(petId: string | null, enabled: boolean, url = buildApiUrl("/api/pets/locations")) {
  const [result, setResult] = useState<{ id: string; pet?: ReturnType<typeof findMapPet>; error?: boolean }>();
  useEffect(() => {
    if (!enabled || !petId) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const token = localStorage.getItem("token");
    axios.get(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal: controller.signal,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ id: petId, pet: findMapPet(data, petId) });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ id: petId, error: true });
    });
    return () => controller.abort();
  }, [enabled, petId, url]);

  const match = enabled && result?.id === petId ? result : undefined;
  return { pet: match?.pet, loading: Boolean(enabled && petId && !match), error: Boolean(match?.error) };
}
