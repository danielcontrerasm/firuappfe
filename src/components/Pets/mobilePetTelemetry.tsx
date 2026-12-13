import React from "react";
import GppGoodOutlinedIcon from "@mui/icons-material/GppGoodOutlined";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import WifiOffIcon from "@mui/icons-material/WifiOff";
import GpsFixedIcon from "@mui/icons-material/GpsFixed";
import "./mobilePetTelemetry.css";

import type { PetZone } from "../../services/petData.ts";

export function formatReportAge(timestamp?: string, now = Date.now()): string | undefined {
  const elapsed = now - Date.parse(timestamp || "");
  if (!Number.isFinite(elapsed)) return undefined;
  const seconds = Math.max(0, Math.floor(elapsed / 1000));
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h`;
  return `${Math.floor(seconds / 86400)} d`;
}

const states = {
  offline: { Icon: WifiOffIcon, label: "Sin conexión" },
  lost: { Icon: LocationOnOutlinedIcon, label: "Se busca" },
  outside: { Icon: LocationOnOutlinedIcon, label: "Fuera de zona" },
  inside: { Icon: GppGoodOutlinedIcon, label: "En zona segura" },
  online: { Icon: GpsFixedIcon, label: "En línea" },
};

export function PetStatusBadge({ online, lost, zoneStatus }: { online?: boolean; lost?: boolean; zoneStatus?: PetZone }) {
  const state = lost ? "lost" : !online ? "offline" : zoneStatus || "online";
  const { Icon, label } = states[state];
  return <span className={`firu-collar-status is-${state}`}><Icon aria-hidden="true" />{label}</span>;
}

export function PetBattery({ value }: { value?: number | null }) {
  const charge = value == null || !Number.isFinite(value) ? undefined : Math.min(100, Math.max(0, Math.round(value)));
  const level = charge == null ? "unknown" : charge <= 20 ? "low" : "normal";
  return (
    <span className={`firu-collar-battery is-${level}`} aria-label={charge == null ? "Batería desconocida" : `Batería ${charge}%`}>
      <span className="firu-collar-cell" aria-hidden="true"><i style={{ width: `${charge ?? 0}%` }} /></span>
      {charge == null ? "—" : `${charge}%`}
    </span>
  );
}
