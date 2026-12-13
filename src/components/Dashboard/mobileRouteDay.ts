import axios from "axios";
import { buildApiUrl } from "../../config/runtime";
import { getStoredAuthToken } from "../../services/auth.ts";
import { normalizeRouteLocations } from "../Pets/routeMapUtils.js";
import type { RouteFix } from "../Pets/mobileRouteGeometry.ts";

const routePageSize = 720;

export function calendarDay(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function validRouteDay(value: string | null, today: string): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today) return false;
  return calendarDay(new Date(`${value}T12:00:00`)) === value;
}

export async function loadRouteDay(petId: string, day: string, signal: AbortSignal): Promise<RouteFix[]> {
  // The route API accepts and returns local collar times. Send calendar boundaries in the same clock.
  let from = `${day}T00:00:00`;
  const to = `${day}T23:59:59.999999`;
  const token = getStoredAuthToken();
  const endpoint = buildApiUrl(`/api/pets/${encodeURIComponent(petId)}/route/range`);
  const results = new Map<string, RouteFix>();
  while (!signal.aborted) {
    const query = new URLSearchParams({ from, to });
    const { data } = await axios.get(`${endpoint}?${query}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal,
    });
    const page = normalizeRouteLocations(data);
    for (const point of page) {
      if ((point.petId != null && String(point.petId) !== petId)
          || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180
          || !Number.isFinite(Date.parse(point.timestamp)) || calendarDay(new Date(point.timestamp)) !== day) continue;
      const key = `${point.id ?? ""}/${point.timestamp}/${point.latitude}/${point.longitude}`;
      results.set(key, point);
    }
    if (page.length < routePageSize) break;
    // The API returns ascending pages with an inclusive end. Repeat the boundary sample and deduplicate the overlapping fixes.
    const next = page[page.length - 1].timestamp;
    if (!next || next === from) throw new Error("No se pudo obtener el recorrido completo para esta fecha.");
    from = next;
  }
  return Array.from(results.values()).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}
