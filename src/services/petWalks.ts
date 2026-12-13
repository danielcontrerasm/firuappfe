import axios from "axios";
import { buildApiUrl } from "../config/runtime";
import type { RouteFix } from "../components/Pets/mobileRouteGeometry.ts";

export type PetWalkState = {
  walkId: number | null;
  startedAt: string | null;
  canFinish: boolean;
  directWalk?: boolean;
};

type WalkSession = {
  walkId: number;
  petId: number;
  startedAt: string;
};

export type PetWalkSummary = WalkSession & {
  status: "COMPLETED";
  completedAt: string;
};

export type PetWalkRoute = WalkSession & {
  status: "IN_PROGRESS" | "COMPLETED";
  completedAt: string | null;
  canFinish: boolean;
  canViewRoute: boolean;
  points: RouteFix[];
};

function readState(data: PetWalkState) {
  if (!data || typeof data.canFinish !== "boolean" ||
      (data.walkId !== null && !(Number.isSafeInteger(data.walkId) && Number(data.walkId) > 0))) {
    throw new Error("Respuesta de paseo incompleta");
  }
  return data;
}

const walkUrl = (petId: string, action: string) => buildApiUrl(`/api/pets/${encodeURIComponent(petId)}/walks/${action}`);
const config = (token: string) => ({ headers: { Authorization: `Bearer ${token}` }, timeout: 15000 });

export async function getCurrentPetWalk(petId: string, token: string, signal: AbortSignal) {
  const { data } = await axios.get(walkUrl(petId, "current"), { ...config(token), signal });
  return readState(data);
}

export async function getPetWalkHistory(petId: string, token: string, signal: AbortSignal): Promise<PetWalkSummary[]> {
  const { data } = await axios.get(walkUrl(petId, "history"), { ...config(token), signal });
  if (!Array.isArray(data) || !data.every(walk => String(walk?.petId) === petId
    && Number.isSafeInteger(walk.walkId) && walk.status === "COMPLETED"
    && Number.isFinite(Date.parse(walk.startedAt)) && Number.isFinite(Date.parse(walk.completedAt)))) {
    throw new Error("No se pudo leer el historial de paseos de esta mascota.");
  }
  return data;
}

export async function getPetWalkRoute(petId: string, walkId: number, token: string, signal: AbortSignal): Promise<PetWalkRoute> {
  const { data } = await axios.get(walkUrl(petId, `${walkId}/route`), { ...config(token), signal });
  if (!data || data.walkId !== walkId || String(data.petId) !== petId || !Number.isFinite(Date.parse(data.startedAt))
    || !["IN_PROGRESS", "COMPLETED"].includes(data.status) || (data.status === "COMPLETED" && !Number.isFinite(Date.parse(data.completedAt)))
    || typeof data.canFinish !== "boolean" || typeof data.canViewRoute !== "boolean" || !Array.isArray(data.points)) {
    throw new Error("No se pudo leer el recorrido de este paseo.");
  }
  const points = data.canViewRoute ? data.points.filter((point: RouteFix | null) =>
    point && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
      && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180
      && Number.isFinite(Date.parse(point.timestamp))) : [];
  return { ...data, points };
}

export async function changePetWalk(petId: string, token: string, walkId: number | null) {
  const action = walkId === null ? "start" : `${walkId}/finish`;
  const { data } = await axios.post(walkUrl(petId, action), null, config(token));
  const state = readState(data);
  // A retry of an earlier finish can return a newer walk for the same pet.
  if (state.walkId === walkId) throw new Error("Cambio de paseo sin confirmar");
  return state;
}
