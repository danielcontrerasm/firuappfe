import axios from "axios";
import { buildApiUrl } from "../config/runtime";
import { getAuthHeaders } from "./currentUser.ts";
import { extractPetDtos, extractPetLocations } from "./petData.ts";

// Matches the default page size on the full and compact pet lists.
export const PET_PAGE_SIZE = 50;

type ListContext = "dashboard" | "directory";

export type PetListItem = {
  id: number | string;
  name: string;
  type?: string;
  race?: string;
  age?: number | null;
  weight?: number | null;
  ownerName?: string;
  status?: string;
  imageUrl?: string | null;
  canManage?: boolean;
  city?: string;
  neighborhood?: string;
  createdAt?: string;
  ownerId?: number;
  ownerEmail?: string;
};

const hasOwner = (row: any) => row?.ownerId != null || !!row?.ownerEmail || row?.owner?.id != null || !!row?.owner?.email;

export const accessDenied = (error: unknown) => {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return status === 401 || status === 403;
};

// Older servers can ignore context and return the seven-field card. It cannot
// establish ownership or populate the table. Retry once with the original list.
export async function fetchPetList(context: ListContext, signal: AbortSignal): Promise<PetListItem[]> {
  const url = buildApiUrl("/api/pets");
  const config = { headers: getAuthHeaders(), signal, timeout: 15000 };
  const { data } = await axios.get(url, { ...config, params: { view: "compact", context } });
  const rows = extractPetDtos(data);
  if (config.headers && rows.some(row => row && typeof row.canManage !== "boolean" && !hasOwner(row))) {
    const legacy = await axios.get(url, config);
    return extractPetDtos(legacy.data).filter(hasOwner);
  }
  return rows;
}

export async function fetchMapPoints(url: string, signal: AbortSignal) {
  const config = { headers: getAuthHeaders(), signal, timeout: 15000 };
  const dashboard = url === buildApiUrl("/api/pets/locations");
  const { data } = await axios.get(url, dashboard
    ? { ...config, params: { view: "compact", context: "dashboard" } }
    : config);
  const points = extractPetLocations(data);
  // The first compact map only included GPS fields. Preserve address labels
  // when deploying the frontend before the context-aware API.
  if (dashboard && points.some(point => point && "batteryVoltage" in point && !("address" in point))) {
    return extractPetLocations((await axios.get(url, config)).data);
  }
  return points;
}
