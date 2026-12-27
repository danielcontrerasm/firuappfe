import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import SockJS from "sockjs-client";
import { Client } from "@stomp/stompjs";
import { decodeAuthToken, getCurrentUserEmail, getCurrentUserId, getStoredAuthToken } from "./auth.ts";
import { fetchCurrentUser } from "./currentUser.ts";
import { buildWsUrl } from "../config/runtime";

export interface LiveAlert {
  id: string;
  message: string;
  receivedAt: string;
  occurredAt: string;
  ownerId?: string;
  petId?: string;
  type?: string;
  title?: string;
  petName?: string;
  imageUrl?: string;
  resolved?: boolean;
  batteryPercent?: number;
  position?: [number, number];
  zone?: { center: [number, number]; radiusMeters: number };
}

type AlertPayload = Record<string, any>;

export const getAlertOwnerId = (claims: AlertPayload) => {
  const candidates = [claims.ownerId, claims.owner_id, claims.owner?.id, getCurrentUserId(claims)];
  const id = candidates.find(value => /^[1-9]\d*$/.test(String(value ?? "").trim()));
  return id == null ? undefined : String(id).trim();
};

const watchSession = (notify: () => void) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};

const getPayloadOwnerId = (payload: AlertPayload) =>
  payload.ownerId ??
  payload.owner_id ??
  payload.owner?.id ??
  payload.userId ??
  payload.user_id ??
  payload.user?.id;

const getPayloadPetId = (payload: AlertPayload) => payload.petId ?? payload.pet_id ?? payload.pet?.id;

const parsePayload = (body: unknown): { payload: AlertPayload; rawMessage: string } => {
  if (body && typeof body === "object") {
    const payload = body as AlertPayload;
    return {
      payload,
      rawMessage: String(payload.message ?? payload.alertMessage ?? payload.description ?? payload.title ?? "Alert"),
    };
  }

  const raw = String(body ?? "Alert");
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return {
        payload: parsed,
        rawMessage: String(parsed.message ?? parsed.alertMessage ?? parsed.description ?? parsed.title ?? raw),
      };
    }
  } catch {
    // Plain-text STOMP bodies are valid alert messages.
  }
  return { payload: {}, rawMessage: raw };
};

const parseAlertDate = (payload: AlertPayload, fallback: Date) => {
  const candidate = payload.occurredAt ?? payload.occurred_at ?? payload.timestamp ?? payload.createdAt ?? payload.created_at ?? payload.date ?? payload.time;
  if (candidate == null) return fallback;
  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
};

const isGeofenceAlert = (message: string, payload: AlertPayload) => {
  const type = String(payload.type ?? payload.alertType ?? payload.eventType ?? payload.kind ?? "").toLowerCase();
  return /geofence|geo.?fence|safe.?zone|zona.?segura|per[ií]metro/.test(`${type} ${message}`.toLowerCase());
};

const containsDateOrTime = (message: string) =>
  /\b\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b/.test(message);

export const formatAlertDateTime = (date: Date) =>
  date.toLocaleString("es-CO", {
    dateStyle: "short",
    timeStyle: "short",
  });

const numberInRange = (value: unknown, min: number, max: number) => {
  if ((typeof value !== "string" && typeof value !== "number") || String(value).trim() === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined;
};

const alertPosition = (location?: AlertPayload): [number, number] | undefined => {
  const latitude = numberInRange(location?.latitude ?? location?.lat ?? location?.centerLat, -90, 90);
  const longitude = numberInRange(location?.longitude ?? location?.lng ?? location?.lon ?? location?.centerLng, -180, 180);
  return latitude != null && longitude != null ? [latitude, longitude] : undefined;
};

export const normalizeLiveAlert = (body: unknown, receivedAt = new Date()): LiveAlert => {
  const { payload, rawMessage } = parsePayload(body);
  const occurredAt = parseAlertDate(payload, receivedAt);
  const dateLabel = formatAlertDateTime(occurredAt);
  const geofence = isGeofenceAlert(rawMessage, payload);
  const message = geofence && !containsDateOrTime(rawMessage)
    ? `${rawMessage} · ${dateLabel}`
    : rawMessage;
  const payloadId = payload.id ?? payload.alertId ?? payload.alert_id;
  const payloadOwnerId = getPayloadOwnerId(payload);
  const payloadPetId = getPayloadPetId(payload);
  const eventType = String(payload.type ?? payload.alertType ?? payload.eventType ?? payload.kind ?? "").toLowerCase();
  const recovered = /^(?:gps_|collar_|device_|pet_)?reconnected$|^geofence_(?:enter|entered|entry)$/.test(eventType);
  const resolved = payload.resolved === true || Boolean(payload.resolvedAt ?? payload.resolved_at)
    || /^(resolved|closed|cleared|resuelta)$/i.test(payload.status ?? "") || recovered;
  const zone = payload.geofence ?? payload.zone;
  const center = alertPosition(zone?.center ?? zone);
  const radiusMeters = numberInRange(zone?.radiusMeters ?? zone?.radius, 0, Infinity);


  return {
    id: payloadId != null
      ? String(payloadId)
      : `${geofence ? "geofence" : "alert"}:${payloadOwnerId ?? ""}:${rawMessage}:${occurredAt.toISOString()}`,
    message,
    receivedAt: dateLabel,
    occurredAt: occurredAt.toISOString(),
    ownerId: payloadOwnerId == null ? undefined : String(payloadOwnerId),
    petId: payloadPetId == null ? undefined : String(payloadPetId),
    type: geofence ? "geofence" : eventType,
    title: rawMessage,
    petName: payload.petName ?? payload.pet?.name,
    imageUrl: payload.petImageUrl ?? payload.pet?.imageUrl ?? payload.pet?.avatarUrl,
    resolved,
    batteryPercent: numberInRange(payload.batteryPercent ?? payload.batteryPercentage ?? payload.pet?.batteryPercent, 0, 100),
    position: alertPosition(payload.location ?? payload),
    zone: center && radiusMeters ? { center, radiusMeters } : undefined,
  };
};

const readCachedAlerts = (cacheKey: string) => {
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "[]");
    return Array.isArray(cached) ? cached : [];
  } catch {
    return [];
  }
};

const writeCachedAlerts = (cacheKey: string, alerts: LiveAlert[]) => {
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify(alerts));
  } catch {
    // Alerts remain usable when session storage is unavailable.
  }
};

export const alertBelongsToOwner = (alert: LiveAlert, ownerId?: string) =>
  !alert.ownerId || !ownerId || String(alert.ownerId) === String(ownerId);

type AlertSession = {
  token: string;
  ownerId: string;
  alerts: LiveAlert[];
  connected: boolean;
};

export function useLiveAlerts() {
  const token = useSyncExternalStore(watchSession, getStoredAuthToken, () => null);
  const claims = useMemo(() => decodeAuthToken(token), [token]);
  const [session, setSession] = useState<AlertSession>();
  const active = session?.token === token ? session : undefined;

  useEffect(() => {
    setSession(undefined);
    if (!token) return;

    let disposed = false;
    let client: Client | undefined;
    let retry: number | undefined;
    const current = () => !disposed && getStoredAuthToken() === token;

    const connect = (ownerId: string) => {
      const cacheKey = `firuapp-alerts:${ownerId}`;
      const alerts = readCachedAlerts(cacheKey).filter(alert => alertBelongsToOwner(alert, ownerId));
      setSession({ token, ownerId, alerts, connected: false });
      const setConnected = (connected: boolean) => {
        if (current()) setSession(previous => previous && { ...previous, connected });
      };
      const socket = new Client({
        connectHeaders: { Authorization: token.startsWith("Bearer ") ? token : `Bearer ${token}` },
        webSocketFactory: () => new SockJS(buildWsUrl("/ws")),
        reconnectDelay: 5000,
        onConnect: () => {
          if (!current()) return;
          socket.subscribe(`/topic/alerts/${ownerId}`, event => {
            if (!current()) return;
            const alert = normalizeLiveAlert(event.body);
            if (!alertBelongsToOwner(alert, ownerId)) return;
            setSession(previous => previous && {
              ...previous,
              alerts: [alert, ...previous.alerts.filter(existing => existing.id !== alert.id)].slice(0, 50),
            });
          });
          setConnected(true);
        },
        onDisconnect: () => setConnected(false),
        onStompError: () => setConnected(false),
        onWebSocketClose: () => setConnected(false),
      });
      client = socket;
      socket.activate();
    };

    // A JWT subject can be a username (e.g. demo) or email. The topic needs the numeric profile ID.
    const resolveProfile = async () => {
      try {
        const profile = await fetchCurrentUser();
        if (current() && Number.isSafeInteger(profile.id) && profile.id > 0) connect(String(profile.id));
      } catch (error: any) {
        if (current() && ![401, 403].includes(error?.response?.status)) {
          retry = window.setTimeout(resolveProfile, 10000);
        }
      }
    };
    const id = getAlertOwnerId(claims);
    if (id) connect(id);
    else if (getCurrentUserEmail(claims) || (typeof claims.sub === "string" && claims.sub.trim())) {
      void resolveProfile();
    }

    return () => {
      disposed = true;
      window.clearTimeout(retry);
      void client?.deactivate();
    };
  }, [token, claims]);

  const ownerId = active?.ownerId;
  const alerts = active?.alerts;
  useEffect(() => {
    if (ownerId && alerts) writeCachedAlerts(`firuapp-alerts:${ownerId}`, alerts);
  }, [ownerId, alerts]);

  const dismissAlert = useCallback((alertId: string) => {
    setSession(previous => previous && previous.token === token
      ? { ...previous, alerts: previous.alerts.filter(alert => alert.id !== alertId) }
      : previous);
  }, [token]);

  return { alerts: alerts ?? [], connected: active?.connected ?? false, dismissAlert, ownerId };
}
