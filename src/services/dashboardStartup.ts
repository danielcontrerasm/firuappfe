import { buildApiUrl } from "../config/runtime";
import { getDashboardGeofences } from "./geofences.ts";
import { fetchMapPoints, fetchPetList } from "./petLists.ts";

// Start the first desktop reads before React mounts Leaflet. Each request is
// consumed once by its normal effect. Polls and subsequent visits always reload.
function initialRead<T>(load: (signal: AbortSignal) => Promise<T>) {
  let pending: {
    token: string; controller: AbortController; request: Promise<T>; expiry: number;
  } | undefined;

  function discard() {
    if (!pending) return;
    window.clearTimeout(pending.expiry);
    pending.controller.abort();
    pending = undefined;
  }

  function start(token: string) {
    const controller = new AbortController();
    const request = load(controller.signal);
    // The component may not have mounted when an early request fails.
    request.catch(() => undefined);
    const expiry = window.setTimeout(discard, 5000);
    pending = { token, controller, request, expiry };
  }

  async function read(signal: AbortSignal) {
    const first = pending;
    if (!first) return load(signal);
    pending = undefined;
    window.clearTimeout(first.expiry);
    if (signal.aborted || first.token !== localStorage.getItem("token")) {
      first.controller.abort();
      return load(signal);
    }
    const cancel = () => first.controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      return await first.request;
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }

  return { start, read, discard };
}

const pets = initialRead(signal => fetchPetList("dashboard", signal));
const points = initialRead(signal => fetchMapPoints(buildApiUrl("/api/pets/locations"), signal));
const zones = initialRead(signal => getDashboardGeofences(localStorage.getItem("token"), signal));

export function startDesktopDashboard(destination: Pick<Location, "pathname" | "search"> = window.location) {
  // A second navigation can supersede a visit before React mounts its map.
  // A reader that already took its promise owns its own cancellation.
  pets.discard();
  points.discard();
  zones.discard();
  if (destination.pathname !== "/owner-dashboard" || !window.matchMedia("(min-width:900px)").matches) return;
  const query = new URLSearchParams(destination.search);
  const token = localStorage.getItem("token");
  if (!token || query.get("view") === "route" || query.has("walk")) return;
  pets.start(token);
  points.start(token);
  zones.start(token);
}

export const readDashboardPets = pets.read;
export const readDashboardZones = zones.read;
export const readDashboardPoints = (url: string, signal: AbortSignal) =>
  url === buildApiUrl("/api/pets/locations") ? points.read(signal) : fetchMapPoints(url, signal);
