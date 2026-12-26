import { useEffect, useState } from "react";
import axios from "axios";
import { buildApiUrl } from "../config/runtime";
import { extractPetLocations, normalizePetZone, PetZone, readPetBattery } from "./petData.ts";
import { accessDenied } from "./petLists.ts";
import { isOwnedByCurrentUser } from "./auth.ts";

type Report = { timestamp?: string; battery?: number; zone?: PetZone; status?: string };

function readReports(payload: any) {
  const latest: Record<string, Report> = {};
  for (const point of extractPetLocations(payload)) {
    if (!isOwnedByCurrentUser(point)) continue;
    const id = point.petId ?? point.pet_id ?? point.pet?.id ?? point.pet?.petId ?? point.pet?.pet_id;
    if (id == null) continue;
    const timestamp = point.timestamp ?? point.updatedAt ?? point.createdAt;
    const previous = latest[id];
    if (previous && (Date.parse(previous.timestamp || "") || 0) > (Date.parse(timestamp || "") || 0)) continue;
    const status = String(point.status ?? point.pet?.status ?? "").toLowerCase();
    latest[id] = {
      timestamp,
      battery: readPetBattery(point) ?? (point.pet && readPetBattery(point.pet)),
      zone: normalizePetZone(point.zoneStatus ?? point.pet?.zoneStatus ?? status),
      status,
    };
  }
  return latest;
}

export function usePetReports(url = buildApiUrl("/api/pets/locations"), enabled = true) {
  const [reports, setReports] = useState<Record<string, Report>>({});
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let next: number;
    async function refresh() {
      try {
        const token = localStorage.getItem("token");
        const { data } = await axios.get(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          signal: controller.signal,
          timeout: 15000,
          params: url === buildApiUrl("/api/pets/locations") ? { view: "compact" } : undefined,
        });
        if (!controller.signal.aborted) setReports(readReports(data));
      } catch (error) {
        if (!controller.signal.aborted && accessDenied(error)) setReports({});
      } finally {
        if (!controller.signal.aborted) next = window.setTimeout(refresh, 30000);
      }
    }
    refresh();
    return () => { controller.abort(); window.clearTimeout(next); };
  }, [enabled, url]);

  return reports;
}
