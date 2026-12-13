import axios from "axios";
import { buildApiUrl } from "../config/runtime";

export type PetWalkState = {
  walkId: number | null;
  startedAt: string | null;
  canFinish: boolean;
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

export async function changePetWalk(petId: string, token: string, walkId: number | null) {
  const action = walkId === null ? "start" : `${walkId}/finish`;
  const { data } = await axios.post(walkUrl(petId, action), null, config(token));
  const state = readState(data);
  // A retry of an earlier finish can return a newer walk for the same pet.
  if (state.walkId === walkId) throw new Error("Cambio de paseo sin confirmar");
  return state;
}
