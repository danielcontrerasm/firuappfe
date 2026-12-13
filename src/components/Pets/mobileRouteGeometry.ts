import { latLng } from "leaflet";

export type RouteFix = { latitude: number; longitude: number; timestamp: string };
export type RouteStop = { startIndex: number; endIndex: number; durationMs: number; minutes: number };

const minute = 60_000;
const stopRadiusMeters = 25;

export function summarizeRoute(points: RouteFix[]) {
  const stops: RouteStop[] = [];
  const positions = points.map(p => latLng(p.latitude, p.longitude));
  const times = points.map(p => Date.parse(p.timestamp));
  let distanceMeters = 0;
  let start = 0;

  // Count prolonged clusters of fixes, rather than interpreting a silent collar as stationary.
  function finishCluster(end: number) {
    const durationMs = times[end] - times[start];
    if (end - start >= 2 && durationMs >= 2 * minute) {
      stops.push({ startIndex: start, endIndex: end, durationMs, minutes: Math.round(durationMs / minute) });
    }
  }

  for (let i = 1; i < points.length; i++) {
    distanceMeters += positions[i - 1].distanceTo(positions[i]);
    const elapsed = times[i] - times[i - 1];
    if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > 3 * minute
        || positions[start].distanceTo(positions[i]) > stopRadiusMeters) {
      finishCluster(i - 1);
      start = i;
    }
  }
  if (points.length) finishCluster(points.length - 1);
  const elapsed = times[times.length - 1] - times[0];
  return { distanceMeters, durationMs: Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0, stops };
}
