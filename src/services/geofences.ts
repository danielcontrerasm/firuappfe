import axios from "axios";
import { buildApiUrl } from "../config/runtime";

const pendingUpdates = new Set<{ petId: string; request: Promise<unknown> }>();

const authHeaders = (token?: string | null) => token ? { Authorization: `Bearer ${token}` } : undefined;
const petZonesUrl = (petId: string | number) => buildApiUrl(`/api/geofences/${encodeURIComponent(petId)}`);

export async function getPetGeofences(petId: string | number, token?: string | null) {
  // Navigation can mount the live map while a switch on the previous screen is still saving.
  const writes = Array.from(pendingUpdates).filter(update => update.petId === String(petId));
  if (writes.length) await Promise.allSettled(writes.map(update => update.request));
  return axios.get(petZonesUrl(petId), { headers: authHeaders(token) });
}

export async function setGeofenceEnabled(petId: string | number, id: string | number, enabled: boolean, token?: string | null) {
  const request = axios.put(`${petZonesUrl(petId)}/${encodeURIComponent(id)}/enabled`, { enabled }, {
    headers: authHeaders(token),
    timeout: 15000,
  });
  const update = { petId: String(petId), request };
  pendingUpdates.add(update);
  try {
    const { data } = await request;
    if (String(data?.id) !== String(id) || String(data?.petId) !== String(petId) || data?.enabled !== enabled) {
      throw new Error("La respuesta no confirma el estado de la geocerca.");
    }
    return enabled;
  } finally {
    pendingUpdates.delete(update);
  }
}
