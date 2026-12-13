// ui/FiruappMapView.tsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Box, Chip, Stack, Typography } from "@mui/material";
import axios from "axios";
import { Circle, MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import L, { LatLngExpression } from "leaflet";
import GpsFixedIcon from "@mui/icons-material/GpsFixed";
import RadarIcon from "@mui/icons-material/Radar";
import MapControls from "../../Pets/MapControls.tsx";
import { normalizeRouteLocations } from "../../Pets/routeMapUtils";
import "./petDetailMap.css";
import { firuColors, MapStyle, Pet, PetDataMode } from "./FiruappStyles.ts";
import { createDemoPetLocations } from "./dashboardDemoData.ts";
import { loadPetImage } from "../../../services/usePetImage.ts";
import { buildApiUrl } from "../../../config/runtime";
import { isGpsOnline, useGpsStatusTime } from "./petConnectivity.ts";
import { isOwnedByCurrentUser } from "../../../services/auth.ts";

interface PetLocation {
  id: string | number;
  petId?: string | number;
  latitude: number;
  longitude: number;
  petName?: string;
  ownerName?: string;
  timestamp?: string;
  address?: string;
  city?: string;
  neighborhood?: string;
  imageUrl?: string;
  avatarUrl?: string;
  status?: string;
  batteryPercent?: number;
}

interface PetGeofence {
  id: string | number;
  petId: string;
  petName: string;
  type: "polygon" | "circle";
  coordinates?: LatLngExpression[];
  center?: LatLngExpression;
  radiusMeters?: number;
}

interface MapViewProps {
  apiUrl?: string;
  petDetail?: boolean;
  listOnly?: boolean;
  pets?: Pet[];
  petDataMode?: PetDataMode;
  showGeofences?: boolean;
  onShowGeofencesChange?: (visible: boolean) => void;
  mapStyle?: MapStyle;
  onMapStyleChange?: (style: MapStyle) => void;
  locationCity?: string;
  onSelectPet?: (id: string) => void;
  selectedPetId?: string;
  mapFocusKey?: string | number;
  focusOnPetTap?: boolean;
  onLocationsChange?: (locations: PetLocation[]) => void;
  containerRef?: React.Ref<HTMLDivElement>;
  mapResizeKey?: string | number;
}

const fallbackCenter: LatLngExpression = [6.2442, -75.5812];

const petImagesById: Record<string, string> = {
  "2": "/german.png",
  "3": "/labrador.png",
};

const petImagesByName: Record<string, string> = {
  bella: "/german.png",
  rocky: "/labrador.png",
};

const geofenceColors = [firuColors.cyan, firuColors.green, firuColors.orange, firuColors.violet];
const mapStyles = {
  clean: {
    label: "Mapa claro",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    filter: "saturate(0.4) contrast(0.85) brightness(1.1)",
  },
  natural: {
    label: "Mapa detallado",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    filter: "saturate(0.85) contrast(0.98) brightness(1.03)",
  },
};

const normalizePetName = (name?: string) => name?.trim().toLowerCase();
const normalizeStatus = (status?: string) => status?.trim().toLowerCase().replace(/[\s-]+/g, "_");
const escapeHtml = (value?: string) =>
  (value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
const isAlertStatus = (status?: string) => {
  const normalized = normalizeStatus(status);
  return normalized === "lost" || normalized === "out_of_geofence" || normalized === "outside_geofence" || normalized === "outside_safe_zone";
};

const normalizeImageUrl = (url?: string) => {
  if (!url) return undefined;
  if (/^(https?:)?\/\//.test(url) || url.startsWith("/")) return url;
  return `/${url}`;
};

const normalizeLocationCity = (loc: any) =>
  loc.city ??
  loc.town ??
  loc.village ??
  loc.municipality ??
  loc.address?.city ??
  loc.address?.town ??
  loc.address?.village ??
  loc.address?.municipality ??
  loc.address?.county ??
  loc.pet?.city ??
  loc.pet?.owner?.city;

const normalizeLocationNeighborhood = (loc: any) =>
  loc.neighborhood ??
  loc.zone ??
  loc.address?.neighborhood ??
  loc.address?.suburb ??
  loc.address?.quarter ??
  loc.address?.cityDistrict ??
  loc.pet?.neighborhood ??
  loc.pet?.zone ??
  loc.pet?.owner?.neighborhood ??
  loc.pet?.address?.neighborhood;

const normalizeLocationOwnerName = (loc: any) =>
  loc.ownerName ??
  loc.owner?.name ??
  loc.pet?.ownerName ??
  loc.pet?.owner?.name;

const normalizeLocationAddress = (loc: any) => {
  if (typeof loc.address === "string") return loc.address;
  return (
    loc.formattedAddress ??
    loc.locationName ??
    loc.placeName ??
    loc.description ??
    loc.address?.formattedAddress ??
    loc.address?.displayName ??
    loc.address?.label ??
    loc.address?.name
  );
};

const normalizeBatteryPercent = (...values: unknown[]) => {
  for (const value of values) {
    if (value == null || String(value).trim() === "") continue;
    const numberValue = Number(value);
    if (!Number.isFinite(numberValue)) continue;
    const percent = numberValue > 0 && numberValue <= 1 ? numberValue * 100 : numberValue;
    return Math.max(0, Math.min(100, Math.round(percent)));
  }
  return undefined;
};

const normalizeCoordinate = (coordinate: any): LatLngExpression | null => {
  if (Array.isArray(coordinate)) {
    const longitude = Number(coordinate[0]);
    const latitude = Number(coordinate[1]);
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? [latitude, longitude] : null;
  }

  const latitude = Number(coordinate?.latitude ?? coordinate?.lat);
  const longitude = Number(coordinate?.longitude ?? coordinate?.lng ?? coordinate?.lon);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? [latitude, longitude] : null;
};

const normalizeCircleCenter = (geofence: any): LatLngExpression | null => {
  const center = geofence?.center || geofence;
  const latitude = Number(center.latitude ?? center.lat ?? geofence?.centerLat ?? geofence?.centerLatitude ?? geofence?.latitude);
  const longitude = Number(center.longitude ?? center.lng ?? center.lon ?? geofence?.centerLng ?? geofence?.centerLongitude ?? geofence?.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? [latitude, longitude] : null;
};

/*
 * Optional client-side geofence containment detection.
 * Disabled for now while we decide whether alert state should come only from the backend.
 *
 * const toLatLngPair = ...
 * const distanceMeters = ...
 * const pointInPolygon = ...
 * const isPointInsideGeofence = ...
 */

const normalizeGeofences = (data: any, pet: { id: string; name: string }): PetGeofence[] => {
  const rawGeofences = data?.geofences || data?.items || data || [];
  const geofences = Array.isArray(rawGeofences) ? rawGeofences : [rawGeofences];

  return geofences
    .map((geofence: any, index: number) => {
      const type = (geofence?.type || geofence?.shape || "").toLowerCase();
      const center = normalizeCircleCenter(geofence);
      const radiusMeters = Number(geofence?.radiusMeters ?? geofence?.radius ?? geofence?.radiusInMeters);

      if (type === "circle" || (center && Number.isFinite(radiusMeters))) {
        if (!center || !Number.isFinite(radiusMeters)) return null;
        return {
          id: geofence.id ?? `${pet.id}-circle-${index}`,
          petId: pet.id,
          petName: pet.name,
          type: "circle",
          center,
          radiusMeters,
        };
      }

      const rawCoordinates = geofence?.coordinates || geofence?.polygon || geofence?.points || [];
      const coordinates = rawCoordinates.map(normalizeCoordinate).filter(Boolean) as LatLngExpression[];
      if (coordinates.length < 3) return null;

      return {
        id: geofence.id ?? `${pet.id}-geofence-${index}`,
        petId: pet.id,
        petName: pet.name,
        type: "polygon",
        coordinates,
      };
    })
    .filter(Boolean) as PetGeofence[];
};

interface CenterMapProps {
  markers: PetLocation[];
  selectionKey: string;
  selectedPetId?: string;
  focusOnPetTap?: boolean;
}

export const CenterMap: React.FC<CenterMapProps> = ({ markers, selectionKey, selectedPetId, focusOnPetTap }) => {
  const map = useMap();
  const fittedSelection = useRef<string | null>(null);

  useEffect(() => {
    if (!markers.length || fittedSelection.current === selectionKey) return;
    const normalizedSelectedId = selectedPetId ? String(selectedPetId).replace(/^db-/, "") : "";
    const selectedMarker = normalizedSelectedId
      ? markers.find((marker) => {
          const markerId = String(marker.petId ?? marker.id);
          return markerId === String(selectedPetId) || markerId === normalizedSelectedId;
        })
      : undefined;

    if (selectedMarker) {
      const zoom = focusOnPetTap
        ? Math.min(map.getMaxZoom(), Math.max(15, map.getZoom() + 1))
        : Math.max(15, map.getZoom());
      map.flyTo([selectedMarker.latitude, selectedMarker.longitude], zoom, { duration: 0.55 });
    } else {
      if (focusOnPetTap && selectedPetId) return;
      const bounds = L.latLngBounds(markers.map((pet) => [pet.latitude, pet.longitude]));
      map.fitBounds(bounds, { padding: [80, 80], maxZoom: 14 });
    }
    fittedSelection.current = selectionKey;
  }, [markers, map, selectedPetId, selectionKey, focusOnPetTap]);

  return null;
};

export const MapResizeSync: React.FC<{ resizeKey?: string | number }> = ({ resizeKey }) => {
  const map = useMap();

  useEffect(() => {
    const invalidate = () => {
      const invalidateSize = (map as L.Map & { invalidateSize?: (options?: unknown) => void }).invalidateSize;
      invalidateSize?.call(map, { pan: false, animate: false });
    };

    const frame = typeof window.requestAnimationFrame === "function"
      ? window.requestAnimationFrame(invalidate)
      : window.setTimeout(invalidate, 0);
    const delayedResize = window.setTimeout(invalidate, 180);
    const cancelFrame = typeof window.cancelAnimationFrame === "function"
      ? () => window.cancelAnimationFrame(frame as number)
      : () => window.clearTimeout(frame as number);

    const container = typeof (map as L.Map & { getContainer?: () => HTMLElement }).getContainer === "function"
      ? (map as L.Map & { getContainer: () => HTMLElement }).getContainer()
      : null;
    let observer: ResizeObserver | undefined;
    if (container && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(invalidate);
      observer.observe(container);
      if (container.parentElement) observer.observe(container.parentElement);
    }
    window.addEventListener("resize", invalidate);

    return () => {
      cancelFrame();
      window.clearTimeout(delayedResize);
      observer?.disconnect();
      window.removeEventListener("resize", invalidate);
    };
  }, [map, resizeKey]);

  return null;
};

const createPetIcon = (imageUrl?: string, status?: string, name?: string, gpsOnline = false) => {
  const alert = isAlertStatus(status);
  const safeLabel = `${alert ? "Lost · " : ""}${gpsOnline ? "Online" : "Offline"}`;
  const classes = [alert ? "alert" : "", gpsOnline ? "" : "offline"].filter(Boolean).join(" ");
  const safeName = escapeHtml(name || "Pet");
  const markerImage = imageUrl ? `<img src="${imageUrl}" alt="" />` : "🐾";

  return (
  L.divIcon({
    className: "firu-pet-marker-wrapper",
    html: `
      <div class="firu-pet-marker-shell ${alert ? "alert" : ""}">
        <div class="firu-pet-marker ${classes}">
          ${markerImage}
        </div>
        <div class="firu-pet-dot ${classes}"></div>
        <div class="firu-pet-label ${classes}">
          <strong>${safeName}</strong>
          <span>${safeLabel}</span>
        </div>
      </div>
    `,
    iconSize: [148, 66],
    iconAnchor: [29, 58],
    popupAnchor: [0, -58],
  })
  );
};

const detailPin = L.divIcon({
  className: "firu-detail-pin",
  html: '<span class="firu-detail-pin-body"><span><img src="/logo_sidebar.png" alt="" /></span></span>',
  iconSize: [58, 76],
  iconAnchor: [29, 72],
});

const detailZoneStyle = { color: "#fff", weight: 3, fillColor: "#b7cf3b", fillOpacity: 0.42 };

function PetRouteTrail({ petId, timestamp }: { petId: string; timestamp?: string }) {
  const [points, setPoints] = useState<LatLngExpression[]>([]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const token = localStorage.getItem("token");
    axios.get(buildApiUrl(`/api/pets/${encodeURIComponent(petId)}/route`), {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal: controller.signal,
    }).then(({ data }) => {
      if (!active) return;
      const route = normalizeRouteLocations(data)
        .filter(point => point.petId == null || String(point.petId) === petId);
      setPoints(route.map(point => [point.latitude, point.longitude]));
    }).catch(() => {
      if (active) setPoints([]);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [petId, timestamp]);

  if (points.length < 2) return null;
  return <Polyline positions={points} interactive={false} pathOptions={{ color: "#58a54c", weight: 4, dashArray: "8 8", lineCap: "round" }} />;
}

const FiruappMapView: React.FC<MapViewProps> = ({
  apiUrl = buildApiUrl("/api/pets/locations"),
  pets = [],
  petDataMode = "database",
  petDetail = false,
  listOnly = false,
  locationCity,
  onSelectPet,
  selectedPetId,
  mapFocusKey,
  focusOnPetTap = false,
  onLocationsChange,
  containerRef,
  mapResizeKey,
  showGeofences: controlledShowGeofences,
  onShowGeofencesChange,
  mapStyle: controlledMapStyle,
  onMapStyleChange,
}) => {
  const now = useGpsStatusTime();
  const [locationRequestFinished, setLocationRequestFinished] = useState(false);
  const [petLocations, setPetLocations] = useState<PetLocation[]>([]);
  const [petGeofences, setPetGeofences] = useState<PetGeofence[]>([]);
  const [localShowGeofences, setLocalShowGeofences] = useState(true);
  const [localMapStyle, setLocalMapStyle] = useState<MapStyle>("clean");
  const showGeofences = controlledShowGeofences ?? localShowGeofences;
  const mapStyle = controlledMapStyle ?? localMapStyle;
  const setShowGeofences = (visible: boolean) => {
    setLocalShowGeofences(visible);
    onShowGeofencesChange?.(visible);
  };
  const setMapStyle = (style: MapStyle) => {
    setLocalMapStyle(style);
    onMapStyleChange?.(style);
  };
  const mockPetLocations = useMemo(
    () => petDataMode === "database" ? [] : createDemoPetLocations(now),
    [petDataMode, now]
  );
  const [petImageBlobUrls, setPetImageBlobUrls] = useState<Record<string, string>>({});
  const statusByPetId = useMemo(
    () =>
      Object.fromEntries(
        pets
          .map((pet) => [String(pet.apiId || pet.id), pet.status] as const)
          .filter(([petId]) => !petId.startsWith("mock-"))
      ),
    [pets]
  );
  const dashboardPetIdByLocationPetId = useMemo(
    () =>
      Object.fromEntries(
        pets.flatMap((pet) => {
          const ids = new Set([pet.id, pet.apiId].filter(Boolean).map(String));
          return Array.from(ids).map((id) => [id, pet.id] as const);
        })
      ),
    [pets]
  );
  const statusAlertPetIds = useMemo(
    () =>
      pets
        .filter((pet) => isAlertStatus(pet.status) || (petDetail && pet.zoneStatus === "outside"))
        .map((pet) => String(pet.apiId || pet.id)),
    [pets, petDetail]
  );
  const mapPets = useMemo(() => {
    if (listOnly) return [];
    return petDetail ? pets.filter(pet => pet.id === selectedPetId) : pets;
  }, [listOnly, petDetail, pets, selectedPetId]);
  const visiblePetIds = useMemo(
    () =>
      new Set(
        mapPets.flatMap((pet) => Array.from(new Set([pet.id, pet.apiId].filter(Boolean).map(String))))
      ),
    [mapPets]
  );
  // Metadata and GPS refreshes keep the same selection, preserving manual zoom and panning.
  const selectionKey = JSON.stringify([
    petDataMode, selectedPetId, mapFocusKey,
    focusOnPetTap && selectedPetId ? null : Array.from(visiblePetIds).sort(),
  ]);

  useEffect(() => {
    let active = true;
    const fetchPetLocations = async () => {
      try {
        const token = localStorage.getItem("token");
        const response = await axios.get(apiUrl, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        const unwrapLocations = (payload: any): unknown => {
          if (Array.isArray(payload)) return payload;
          if (!payload || typeof payload !== "object") return [];
          const candidates = [payload.locations, payload.content, payload.items, payload.results, payload.rows, payload.data, payload.payload];
          for (const candidate of candidates) {
            if (Array.isArray(candidate) && candidate.length) return candidate;
            if (candidate && typeof candidate === "object") {
              const nested = unwrapLocations(candidate);
              if (Array.isArray(nested) && nested.length) return nested;
            }
          }
          return [];
        };
        const locations: unknown = unwrapLocations(response.data);

        if (Array.isArray(locations)) {
          const normalized = locations
            .filter((loc: any) => isOwnedByCurrentUser(loc))
            .map((loc: any) => {
              if (loc?.latitude == null || loc?.longitude == null || String(loc.latitude).trim() === "" || String(loc.longitude).trim() === "") return null;
              const latitude = Number(loc.latitude);
              const longitude = Number(loc.longitude);
              if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
              const petId = loc.petId ?? loc.pet_id ?? loc.pet?.id ?? loc.pet?.petId ?? loc.pet?.pet_id;
              const petName = loc.petName ?? loc.name ?? loc.pet?.name;
              const imageUrl = normalizeImageUrl(
                loc.imageUrl ??
                  loc.avatarUrl ??
                  loc.pet?.imageUrl ??
                  loc.pet?.avatarUrl ??
                  (petId != null ? petImagesById[String(petId)] : undefined) ??
                  (petName ? petImagesByName[normalizePetName(petName) || ""] : undefined)
              );
              return {
                id: loc.id ?? loc.petId ?? `${latitude}-${longitude}`,
                petId,
                latitude,
                longitude,
                petName,
                ownerName: normalizeLocationOwnerName(loc),
                timestamp: loc.timestamp ?? loc.updatedAt ?? loc.createdAt,
                address: normalizeLocationAddress(loc),
                city: normalizeLocationCity(loc),
                neighborhood: normalizeLocationNeighborhood(loc),
                imageUrl,
                avatarUrl: normalizeImageUrl(loc.avatarUrl ?? loc.pet?.avatarUrl),
                status: loc.status ?? loc.pet?.status,
                batteryPercent: normalizeBatteryPercent(
                  loc.batteryPercent,
                  loc.batteryPercentage,
                  loc.battery_percent,
                  loc.battery,
                  loc.batteryLevel,
                  loc.pet?.batteryPercent,
                  loc.pet?.batteryPercentage,
                  loc.pet?.battery_percent,
                  loc.pet?.battery,
                  loc.pet?.batteryLevel
                ),
              } satisfies PetLocation;
            })
            .filter(Boolean) as PetLocation[];

          if (active) setPetLocations(normalized);
        }
      } catch (error) {
        console.error("Error fetching pet locations:", error);
      } finally {
        if (active) setLocationRequestFinished(true);
      }
    };

    fetchPetLocations();
    const interval = window.setInterval(fetchPetLocations, 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [apiUrl]);

  useEffect(() => {
    const locations = petDataMode === "mock"
      ? mockPetLocations
      : petDataMode === "mixed"
        ? [...petLocations, ...mockPetLocations]
        : petLocations;
    onLocationsChange?.(locations);
  }, [petDataMode, petLocations, mockPetLocations, onLocationsChange]);

  useEffect(() => {
    let cancelled = false;
    const fetchPetGeofences = async () => {
      const petsForGeofences = mapPets
        .map((pet) => ({
          id: pet.apiId || pet.id,
          name: pet.name,
        }))
        .filter((pet) => pet.id && !String(pet.id).startsWith("mock-"));

      if (!petsForGeofences.length) {
        setPetGeofences([]);
        return;
      }

      const token = localStorage.getItem("token");
      const responses = await Promise.all(
        petsForGeofences.map(async (pet) => {
          try {
            const response = await axios.get(buildApiUrl(`/api/geofences/${pet.id}`), {
              headers: token ? { Authorization: `Bearer ${token}` } : undefined,
            });
            return normalizeGeofences(response.data, pet);
          } catch (error) {
            console.error(`Error fetching geofences for ${pet.name}:`, error);
            return [];
          }
        })
      );

      if (!cancelled) setPetGeofences(responses.flat());
    };

    fetchPetGeofences();
    return () => { cancelled = true; };
  }, [mapPets]);

  const displayMarkers = useMemo(() => {
    const locations = petDataMode === "mock" ? mockPetLocations
      : petDataMode === "database" ? petLocations : [...mockPetLocations, ...petLocations];
    const visible = locations.filter(location => visiblePetIds.has(String(location.petId ?? location.id)));
    if (!petDetail || visible.length < 2) return visible;
    const reportedAt = (location: PetLocation) => Date.parse(location.timestamp || "") || 0;
    return [visible.reduce((latest, location) => reportedAt(location) > reportedAt(latest) ? location : latest)];
  }, [petDataMode, petLocations, visiblePetIds, mockPetLocations, petDetail]);

  const markerPetIds = useMemo(
    () =>
      Array.from(
        new Set(
          displayMarkers
            .map((pet) => pet.petId)
            .filter((petId): petId is string | number => petId != null)
            .map(String)
        )
      ),
    [displayMarkers]
  );
  const markerPetIdsKey = markerPetIds.join("|");

  /*
   * Optional client-side outside-geofence marker detection.
   * Keep disabled for now; current alert styling follows explicit backend pet status only.
   *
   * const outsideGeofencePetIds = useMemo(() => { ... }, [displayMarkers, petGeofences]);
   */
  const alertPetIds = useMemo(
    () => new Set(statusAlertPetIds),
    [statusAlertPetIds]
  );

  useEffect(() => {
    if (petDetail || !markerPetIds.length) return undefined;

    let cancelled = false;

    const fetchMarkerImages = async () => {
      const entries = await Promise.all(
        markerPetIds.map(async (petId) => {
          try {
            const objectUrl = await loadPetImage(petId);
            if (!objectUrl) return null;
            return [petId, objectUrl] as const;
          } catch (error) {
            console.error(`Error loading marker image for pet ${petId}:`, error);
            return null;
          }
        })
      );

      if (!cancelled) {
        setPetImageBlobUrls(Object.fromEntries(entries.filter(Boolean) as Array<readonly [string, string]>));
      }
    };

    fetchMarkerImages();

    return () => {
      cancelled = true;
    };
  }, [markerPetIds, markerPetIdsKey, petDetail]);

  const onlineMarkerCount = displayMarkers.filter((pet) => isGpsOnline(pet.timestamp, now)).length;
  const hasOnlinePets = onlineMarkerCount > 0;
  const activeMapStyle = mapStyles[mapStyle];
  const mapCityLabel = locationCity || displayMarkers.find((marker) => marker.city)?.city || "GPS city";

  if (listOnly) return null;
  if (petDetail && !displayMarkers.length) {
    return (
      <div className="firu-detail-map-empty" role="status">
        <GpsFixedIcon />
        {locationRequestFinished ? "Sin ubicación GPS disponible" : "Buscando ubicación…"}
      </div>
    );
  }
  const detailPetApiId = petDetail ? mapPets[0]?.apiId || mapPets[0]?.id : undefined;
  const initialCenter: LatLngExpression = petDetail
    ? [displayMarkers[0].latitude, displayMarkers[0].longitude] : fallbackCenter;

  return (
    <Box
      ref={containerRef}
      className={petDetail ? "firu-live-map firu-live-map-detail" : "firu-live-map"}
      sx={{
        position: "relative",
        height: petDetail ? "100%" : { xs: "calc(100vh - 190px)", md: "calc(100vh - 300px)", xl: "calc(100vh - 290px)" },
        minHeight: petDetail ? 0 : { xs: 520, md: 620 },
      }}
    >
      {!petDetail && <Box
        className="firu-map-online-label"
        sx={{
          display: { xs: "flex", md: "none" },
          position: "absolute",
          top: 14,
          right: 12,
          zIndex: 1000,
          px: 1.25,
          py: 0.7,
          borderRadius: 999,
          bgcolor: "rgba(255,255,255,0.94)",
          border: "1px solid rgba(226,232,240,0.95)",
          boxShadow: "0 12px 26px rgba(15,23,42,0.12)",
          alignItems: "center",
          gap: 0.75,
        }}
      >
        <GpsFixedIcon sx={{ fontSize: 15, color: hasOnlinePets ? firuColors.green : firuColors.muted }} />
        <Typography variant="caption" sx={{ color: firuColors.dark, fontWeight: 900 }}>
          {onlineMarkerCount} online
        </Typography>
      </Box>}

      <Box
        sx={{
          height: "100%",
          borderRadius: petDetail ? 0 : { xs: 4, md: 5 },
          overflow: "hidden",
          border: "none",
          boxShadow: "none",
          "& .leaflet-container": { background: "#e7f4f6" },
          "& .leaflet-tile-pane": {
            filter: petDetail && mapStyle === "clean"
              ? "saturate(.58) contrast(.72) brightness(1.17) opacity(.82)"
              : activeMapStyle.filter,
          },
          "& .leaflet-control-zoom": { border: "none !important", boxShadow: "0 12px 28px rgba(15,23,42,.16)" },
          "& .leaflet-control-zoom a": { border: "none !important", color: firuColors.dark },
          "& .leaflet-popup-content-wrapper, & .leaflet-popup-tip": {
            borderRadius: 16,
            boxShadow: "0 18px 40px rgba(15,23,42,.18)",
          },
          "& .firu-pet-marker": {
            position: "relative",
            zIndex: 1,
            width: 50,
            height: 50,
            display: "grid",
            placeItems: "center",
            borderRadius: "50%",
            background: "#ffffff",
            border: `4px solid ${firuColors.green}`,
            boxShadow: "0 14px 30px rgba(15,23,42,.24)",
            overflow: "hidden",
            fontSize: 24,
          },
          "& .firu-pet-marker.lost": {
            borderColor: firuColors.orange,
          },
          "& .firu-pet-marker.alert": {
            borderColor: firuColors.red,
            boxShadow: "0 14px 32px rgba(239,68,68,.34)",
          },
          "& .firu-pet-marker.offline:not(.alert)": {
            borderColor: firuColors.muted,
          },
          "& .firu-pet-marker-shell": {
            position: "relative",
            width: 58,
            height: 58,
            display: "grid",
            placeItems: "center",
          },
          "& .firu-pet-marker-shell.alert::before": {
            content: '""',
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            border: `2px solid ${firuColors.red}`,
            background: "rgba(239,68,68,.2)",
            animation: "firuRedPulse 1.35s ease-out infinite",
          },
          "& .firu-pet-marker-wrapper:has(.firu-pet-marker-shell.alert)": {
            filter: "drop-shadow(0 0 12px rgba(239,68,68,.55))",
          },
          "& .firu-pet-dot": {
            position: "absolute",
            left: 24,
            top: 45,
            width: 16,
            height: 16,
            borderRadius: "50%",
            bgcolor: "#17c964",
            border: "3px solid #ffffff",
            boxShadow: "0 6px 16px rgba(15,23,42,.18)",
            zIndex: 3,
          },
          "& .firu-pet-dot.alert": {
            bgcolor: "#ff2534",
          },
          "& .firu-pet-dot.offline": {
            bgcolor: firuColors.muted,
          },
          "& .firu-pet-label": {
            position: "absolute",
            left: 54,
            top: 10,
            minWidth: 86,
            padding: "7px 10px",
            display: "grid",
            gap: 0.15,
            borderRadius: 2,
            background: "rgba(255,255,255,0.96)",
            border: "1px solid rgba(226,232,240,0.9)",
            boxShadow: "0 12px 28px rgba(15,23,42,.18)",
            fontFamily: "inherit",
            color: "#071735",
          },
          "& .firu-pet-label strong": {
            fontSize: 14,
            lineHeight: 1.05,
            fontWeight: 950,
          },
          "& .firu-pet-label span": {
            fontSize: 13,
            lineHeight: 1.05,
            fontWeight: 950,
            color: "#17c964",
          },
          "& .firu-pet-label.alert span": {
            color: "#ff2534",
          },
          "& .firu-pet-label.offline:not(.alert) span": {
            color: firuColors.muted,
          },
          "& .firu-pet-marker img": {
            width: "100%",
            height: "100%",
            objectFit: "cover",
          },
          "& .firu-geofence-alert": {
            animation: "firuGeofenceAlertPulse 1.4s ease-in-out infinite",
            filter: "drop-shadow(0 0 8px rgba(239,68,68,.45))",
          },
          "& .firu-marker-wrap": { position: "relative", width: 58, height: 58 },
          "& .firu-marker-pulse": {
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            background: "rgba(6,182,212,.22)",
            border: "2px solid rgba(6,182,212,.75)",
            animation: "firuPulse 1.8s ease-out infinite",
          },
          "& .firu-marker-core": {
            position: "absolute",
            left: 9,
            top: 9,
            width: 40,
            height: 40,
            display: "grid",
            placeItems: "center",
            borderRadius: "18px",
            background: "#ffffff",
            border: "4px solid #ffffff",
            boxShadow: "0 12px 28px rgba(15,23,42,.28)",
            fontSize: 23,
          },
          "@keyframes firuPulse": {
            "0%": { transform: "scale(.72)", opacity: 0.9 },
            "100%": { transform: "scale(1.65)", opacity: 0 },
          },
          "@keyframes firuRedPulse": {
            "0%": { transform: "scale(.72)", opacity: 0.85 },
            "100%": { transform: "scale(1.9)", opacity: 0 },
          },
          "@keyframes firuGeofenceAlertPulse": {
            "0%, 100%": { strokeOpacity: 1, fillOpacity: 0.14, strokeWidth: 4 },
            "50%": { strokeOpacity: 0.42, fillOpacity: 0.28, strokeWidth: 7 },
          },
        }}
      >
        <MapContainer center={initialCenter} zoom={14} zoomControl={false} style={{ height: "100%", width: "100%" }}>
          <TileLayer
            key={activeMapStyle.url}
            url={activeMapStyle.url}
            attribution={activeMapStyle.attribution}
          />
          <MapResizeSync resizeKey={mapResizeKey} />
          <CenterMap markers={displayMarkers} selectionKey={selectionKey} selectedPetId={detailPetApiId || selectedPetId} focusOnPetTap={focusOnPetTap} />
          <MapControls petDetail={petDetail} coordinates={displayMarkers.map(pet => [pet.latitude, pet.longitude])} cleanLayer={mapStyle === "clean"} onToggleLayer={() => setMapStyle(mapStyle === "natural" ? "clean" : "natural")} />

          {showGeofences && displayMarkers
            .filter((pet) => String(pet.petId ?? pet.id).startsWith("mock-"))
            .map((pet) => {
              const color = isAlertStatus(pet.status) ? firuColors.red : firuColors.green;
              return (
                <Circle
                  key={`mock-zone-${pet.id}`}
                  center={[pet.latitude, pet.longitude]}
                  radius={isAlertStatus(pet.status) ? 520 : 620}
                  pathOptions={petDetail && !isAlertStatus(pet.status) ? detailZoneStyle : { color, fillColor: color, fillOpacity: 0.13, weight: 3, dashArray: isAlertStatus(pet.status) ? "8 8" : undefined }}
                />
              );
            })}

          {showGeofences && petGeofences.map((geofence, index) => {
            if (petDetail && !visiblePetIds.has(String(geofence.petId))) return null;
            const isAlertGeofence = alertPetIds.has(String(geofence.petId));
            const color = isAlertGeofence ? firuColors.red : geofenceColors[index % geofenceColors.length];
            const pathOptions = petDetail && !isAlertGeofence ? detailZoneStyle : {
              color,
              fillColor: color,
              fillOpacity: isAlertGeofence ? 0.16 : 0.1,
              weight: isAlertGeofence ? 4 : 3,
              className: isAlertGeofence ? "firu-geofence-alert" : undefined,
            };
            return geofence.type === "circle" ? (
              <Circle
                key={`${geofence.petId}-${geofence.id}-${isAlertGeofence ? "alert" : "safe"}`}
                center={geofence.center as LatLngExpression}
                radius={geofence.radiusMeters}
                pathOptions={pathOptions}
              >
                <Popup>
                  <strong>{geofence.petName}</strong>
                  <br />
                  Saved circle geofence
                </Popup>
              </Circle>
            ) : (
              <Polygon
                key={`${geofence.petId}-${geofence.id}-${isAlertGeofence ? "alert" : "safe"}`}
                positions={geofence.coordinates as LatLngExpression[]}
                pathOptions={pathOptions}
              >
                <Popup>
                  <strong>{geofence.petName}</strong>
                  <br />
                  Saved polygon geofence
                </Popup>
              </Polygon>
            );
          })}

          {detailPetApiId && !detailPetApiId.startsWith("mock-") && (
            <PetRouteTrail key={detailPetApiId} petId={detailPetApiId} timestamp={displayMarkers[0]?.timestamp} />
          )}
          {displayMarkers.map((pet) => {
            const petId = pet.petId != null ? String(pet.petId) : undefined;
            const markerImage = petId ? petImageBlobUrls[petId] : undefined;
            const markerStatus = petId && alertPetIds.has(petId)
              ? "out_of_geofence"
              : (petId && statusByPetId[petId]) || pet.status;
            const markerState = isAlertStatus(markerStatus) ? "alert" : "safe";
            const dashboardPetId = dashboardPetIdByLocationPetId[petId ?? String(pet.id)];

            return (
              <Marker
                key={`${pet.id}-${markerState}-${markerImage || pet.imageUrl || pet.avatarUrl || "no-image"}`}
                position={[pet.latitude, pet.longitude]}
                alt={pet.petName || "Mascota"}
                interactive={!petDetail}
                keyboard={!petDetail}
                icon={petDetail ? detailPin : createPetIcon(markerImage || pet.imageUrl || pet.avatarUrl, markerStatus, pet.petName, isGpsOnline(pet.timestamp, now))}
                eventHandlers={{
                  click: () => {
                    if (dashboardPetId) onSelectPet?.(dashboardPetId);
                  },
                }}
              >
                {!petDetail && !focusOnPetTap && (
                  <Popup>
                    <strong>{pet.petName || "Unnamed Pet"}</strong>
                    <br />
                    Last seen: {pet.timestamp ? new Date(pet.timestamp).toLocaleString() : "Unknown"}
                  </Popup>
                )}
              </Marker>
            );
          })}
        </MapContainer>
      </Box>

      {!petDetail && <Box
        className="firu-map-desktop-overlay"
        sx={{
          position: "absolute",
          left: { xs: 12, md: 16 },
          right: { xs: 12, md: 16 },
          top: { xs: 76, md: 16 },
          zIndex: 1000,
          display: "flex",
          justifyContent: "space-between",
          gap: 1,
          pointerEvents: "none",
        }}
      >
        <Stack direction="row" spacing={1} sx={{ pointerEvents: "auto", minWidth: 0 }}>
          <Chip
            icon={<GpsFixedIcon sx={{ fontSize: 19 }} />}
            label={mapCityLabel}
            sx={{ height: 46, borderRadius: 2, bgcolor: "#ffffff", border: "1px solid #dbe7f3", color: "#0f1b34", fontWeight: 900, boxShadow: "0 12px 26px rgba(15,23,42,0.12)" }}
          />
          <Chip
            label="All pets"
            aria-pressed={showGeofences}
            aria-label="Toggle geofences"
            onClick={() => setShowGeofences(!showGeofences)}
            sx={{ height: 46, borderRadius: 2, bgcolor: "#ffffff", border: "1px solid #dbe7f3", color: "#0f1b34", fontWeight: 900, cursor: "pointer", boxShadow: "0 12px 26px rgba(15,23,42,0.12)" }}
          />
        </Stack>
        <Chip
          icon={<GpsFixedIcon sx={{ fontSize: 18 }} />}
          label={`${onlineMarkerCount} pets online`}
          sx={{
            pointerEvents: "auto",
            height: 42,
            borderRadius: 2,
            bgcolor: "#ffffff",
            border: "1px solid #dbe7f3",
            color: "#0f1b34",
            fontWeight: 950,
            boxShadow: "0 12px 26px rgba(15,23,42,0.12)",
            "& .MuiChip-icon": { color: hasOnlinePets ? firuColors.green : firuColors.muted },
          }}
        />
      </Box>}

      {!petDetail && <Box
        className="firu-map-desktop-overlay"
        sx={{
          position: "absolute",
          left: { xs: 12, md: 16 },
          bottom: { xs: 102, md: 112 },
          zIndex: 1000,
          display: "flex",
          gap: 0,
          maxWidth: { xs: "calc(100% - 24px)", md: "none" },
          bgcolor: "#ffffff",
          border: "1px solid #dbe7f3",
          borderRadius: 2,
          boxShadow: "0 12px 26px rgba(15,23,42,0.16)",
          overflow: "hidden",
        }}
      >
        <Box
          onClick={() => setMapStyle("natural")}
          sx={{
            px: 2,
            height: 46,
            display: "flex",
            alignItems: "center",
            gap: 0.9,
            bgcolor: mapStyle === "natural" ? "#062346" : "#ffffff",
            color: mapStyle === "natural" ? "#ffffff" : "#33445e",
            fontSize: 14,
            fontWeight: 950,
            cursor: "pointer",
          }}
        >
          <GpsFixedIcon sx={{ fontSize: 18 }} />
          Mapa
        </Box>
        <Box
          onClick={() => setMapStyle("clean")}
          sx={{
            px: 2,
            height: 46,
            display: "flex",
            alignItems: "center",
            gap: 0.9,
            bgcolor: mapStyle === "clean" ? "#062346" : "#ffffff",
            color: mapStyle === "clean" ? "#ffffff" : "#33445e",
            borderLeft: "1px solid #e6eef7",
            fontSize: 14,
            fontWeight: 950,
            cursor: "pointer",
          }}
        >
          <RadarIcon sx={{ fontSize: 18 }} />
          Claro
        </Box>
      </Box>}

      {!petDetail && <Box
        sx={{
          position: "absolute",
          right: 24,
          bottom: 24,
          zIndex: 1000,
          width: 220,
          p: 2,
          borderRadius: 4,
          bgcolor: "rgba(15,23,42,0.92)",
          color: "white",
          boxShadow: "0 18px 45px rgba(15,23,42,0.25)",
          display: "none",
        }}
      >
        <Typography variant="caption" sx={{ color: "#94a3b8", fontWeight: 900, letterSpacing: 1 }}>
          ACTIVE SIGNALS
        </Typography>
        <Typography variant="h4" sx={{ fontWeight: 950, mt: 0.5 }}>
          {onlineMarkerCount}
        </Typography>
        <Typography variant="body2" sx={{ color: "#cbd5e1" }}>
          Tracking collars reporting recently
        </Typography>
      </Box>}
    </Box>
  );
};

export default FiruappMapView;
