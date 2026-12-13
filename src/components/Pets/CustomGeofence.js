import { useMediaQuery } from "@mui/material";
import { Alert } from "@mui/material";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FeatureGroup,
  Circle,
  CircleMarker,
  MapContainer,
  Polygon,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import axios from "axios";
import { useLocation, useSearchParams } from "react-router-dom";
import "./routeMapStyles.css";
import { buildApiUrl } from "../../config/runtime";
import { isOwnedByCurrentUser } from "../../services/auth.ts";
import { extractPetDtos } from "../../services/petData.ts";
import { getPetGeofences, setGeofenceEnabled } from "../../services/geofences.ts";
import { useMapPetFallback } from "../../services/useMapPetFallback.ts";
import { usePlan } from "../../context/PlanContext.tsx";
import MapControls from "./MapControls.tsx";
import MobileGeofenceView, { GeofenceSwitch } from "./MobileGeofenceView.jsx";
import { createDemoPetLocations, createDemoGeofence, demoPets, setDemoGeofenceEnabled } from "../Dashboard/ui/dashboardDemoData.ts";
import { latLng, latLngBounds } from "leaflet";

const defaultGeofenceNames = ["Casa", "Parque", "Casa de los abuelos", "Familia", "Finca"];
const mapStyles = {
  clean: {
    label: "Mapa claro",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  },
  natural: {
    label: "Mapa detallado",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  },
};

const normalizeCoordinate = (coordinate) => {
  if (Array.isArray(coordinate)) {
    // Stored polygons commonly come back as GeoJSON-style [longitude, latitude].
    // Leaflet renders positions as [latitude, longitude].
    const longitude = Number(coordinate[0]);
    const latitude = Number(coordinate[1]);
    return Number.isFinite(latitude) && Number.isFinite(longitude)
      ? [latitude, longitude]
      : null;
  }

  const latitude = Number(coordinate?.latitude ?? coordinate?.lat);
  const longitude = Number(coordinate?.longitude ?? coordinate?.lng ?? coordinate?.lon);
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? [latitude, longitude]
    : null;
};

function petMapCenter(location) {
  if (!location) return null;
  const rawLat = Array.isArray(location) ? location[0] : location.latitude ?? location.lat;
  const rawLng = Array.isArray(location) ? location[1] : location.longitude ?? location.lng ?? location.lon;
  if (rawLat == null || rawLng == null || String(rawLat).trim() === "" || String(rawLng).trim() === "") return null;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

const normalizeCircleCenter = (geofence) => {
  const center = geofence.center || geofence;
  const latitude = Number(center.latitude ?? center.lat ?? geofence.centerLat ?? geofence.centerLatitude ?? geofence.latitude);
  const longitude = Number(center.longitude ?? center.lng ?? center.lon ?? geofence.centerLng ?? geofence.centerLongitude ?? geofence.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? [latitude, longitude]
    : null;
};

const normalizeGeofences = (data, activePetId, fallbackName, fallbackPet) => {
  const rawGeofences = data?.geofences || data?.items || data || [];
  const geofences = Array.isArray(rawGeofences) ? rawGeofences : [rawGeofences];

  return geofences
    .map((geofence, index) => {
      if (activePetId !== "all" && geofence.petId != null && String(geofence.petId) !== String(activePetId)) {
        return null;
      }

      const type = (geofence.type || geofence.shape || "").toLowerCase();
      const radiusMeters = Number(geofence.radiusMeters ?? geofence.radius ?? geofence.radiusInMeters);
      const center = normalizeCircleCenter(geofence);
      const details = {
        id: geofence.id ?? `geofence-${fallbackPet?.id ?? activePetId}-${index}`,
        petId: geofence.petId ?? fallbackPet?.id ?? activePetId,
        petName: geofence.petName ?? geofence.pet?.name ?? fallbackPet?.name,
        name: geofence.name ?? geofence.label ?? fallbackName ?? defaultGeofenceNames[index % defaultGeofenceNames.length],
        enabled: geofence.enabled !== false,
        toggleUnavailable: geofence.id == null ? "Esta zona aún no tiene un identificador guardado." : undefined,
      };

      if (type === "circle" || (center && Number.isFinite(radiusMeters))) {
        if (!center || !Number.isFinite(radiusMeters)) return null;
        return {
          ...details,
          type: "circle",
          center,
          radiusMeters,
        };
      }

      const rawCoordinates =
        geofence.coordinates || geofence.polygon || geofence.points || [];
      const coordinates = rawCoordinates.map(normalizeCoordinate).filter(Boolean);

      if (coordinates.length < 3) return null;

      return {
        ...details,
        type: "polygon",
        coordinates,
      };
    })
    .filter(Boolean);
};

const ClickHandler = ({ onClick }) => {
  useMapEvents({
    click(e) {
      onClick(e);
    },
  });
  return null;
};

const geofenceBounds = (zone) => {
  if (zone.type !== "circle") return zone.coordinates;
  const bounds = latLng(zone.center).toBounds(zone.radiusMeters * 2);
  return [bounds.getSouthWest(), bounds.getNorthEast()].map(({ lat, lng }) => [lat, lng]);
};

const FitGeofences = ({ geofences, isCreatingGeofence }) => {
  const map = useMap();

  useEffect(() => {
    if (isCreatingGeofence) return;

    const coordinates = geofences.flatMap(geofenceBounds);

    if (!coordinates.length) return;

    if (coordinates.length === 1) {
      map.setView(coordinates[0], 14);
      return;
    }

    map.fitBounds(coordinates, { padding: [32, 32] });
  }, [geofences, isCreatingGeofence, map]);

  return null;
};

const CustomGeofence = () => {
  const isMobile = useMediaQuery("(max-width:899.95px)");
  const [searchParams, setSearchParams] = useSearchParams();
  const activePetId = searchParams.get("petId") || "all";
  const linkedLocation = useLocation().state?.petLocation;
  const activePetIdNumber = Number(activePetId);
  const demoPet = isMobile && demoPets.find(pet => pet.id === activePetId);
  const selectionVersion = useRef(0);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [petLoadError, setPetLoadError] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const [drawMode, setDrawMode] = useState("polygon");
  const [isCreatingGeofence, setIsCreatingGeofence] = useState(false);
  const [polygon, setPolygon] = useState([]);
  const [circleCenter, setCircleCenter] = useState(null);
  const [circleRadius, setCircleRadius] = useState(500);
  const [geofenceName, setGeofenceName] = useState(defaultGeofenceNames[0]);
  const [storedGeofences, setStoredGeofences] = useState([]);
  const [pets, setPets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingPets, setLoadingPets] = useState(true);
  const [mapStyle, setMapStyle] = useState("clean");
  const [planFeedback, setPlanFeedback] = useState("");
  const [petFilters, setPetFilters] = useState({
    city: "",
    neighborhood: "",
    ownerName: "",
    petName: "",
  });

  const token = useMemo(() => localStorage.getItem("token"), []);
  const { limits, isAdmin, plan, loading: loadingPlan } = usePlan();
  const activeMapStyle = mapStyles[mapStyle];
  const directoryPet = pets.find(pet => pet.id === activePetId);
  const fallback = useMapPetFallback(activePetId, isMobile && activePetId !== "all" && !demoPet && !loadingPets && !directoryPet);
  const selectedPet = demoPet || directoryPet || fallback.pet;
  const pendingPet = !demoPet && (loadingPets || fallback.loading);
  const selectedPetLabel = activePetId === "all" ? "All pets" : selectedPet?.name || "Selected pet";
  const selectedPetGeofenceCount = useMemo(
    () => activePetId === "all"
      ? 0
      : storedGeofences.filter((geofence) => String(geofence.petId) === String(activePetId)).length,
    [activePetId, storedGeofences]
  );
  const geofenceLimitReached = activePetId !== "all" && !isAdmin && selectedPetGeofenceCount >= limits.geofencesPerPet;
  const handlePetSelection = useCallback((nextPetId) => {
    if (nextPetId === "all") {
      setSearchParams({});
      return;
    }

    setSearchParams({ petId: nextPetId });
  }, [setSearchParams]);
  const filteredPets = useMemo(() => {
    const cityTerm = petFilters.city.trim().toLowerCase();
    const neighborhoodTerm = petFilters.neighborhood.trim().toLowerCase();
    const ownerTerm = petFilters.ownerName.trim().toLowerCase();
    const petTerm = petFilters.petName.trim().toLowerCase();

    return pets.filter((pet) => {
      const matchesCity = !cityTerm || pet.city.toLowerCase().includes(cityTerm);
      const matchesNeighborhood = !neighborhoodTerm || pet.neighborhood.toLowerCase().includes(neighborhoodTerm);
      const matchesOwner = !ownerTerm || pet.ownerName.toLowerCase().includes(ownerTerm);
      const matchesPet = !petTerm || pet.name.toLowerCase().includes(petTerm);
      return matchesCity && matchesNeighborhood && matchesOwner && matchesPet;
    });
  }, [petFilters.city, petFilters.neighborhood, petFilters.ownerName, petFilters.petName, pets]);

  useEffect(() => {
    if (demoPet) return;
    let cancelled = false;

    const fetchPets = async () => {
      setLoadingPets(true);
      setPetLoadError(false);
      try {
        const response = await axios.get(buildApiUrl("/api/pets"), {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        const petDtos = extractPetDtos(response.data);
        if (!cancelled) {
          setPets(
            petDtos.filter((pet) => isOwnedByCurrentUser(pet)).map((pet) => ({
              id: String(pet.id),
              location: petMapCenter(pet.latestLocation ?? pet.location ?? pet),
              name: pet.name || `Pet ${pet.id}`,
              status: String(pet.status || "active").toLowerCase(),
              ownerName: pet.ownerName || pet.owner?.name || "",
              city: pet.city || pet.owner?.city || pet.address?.city || "",
              neighborhood:
                pet.neighborhood ||
                pet.owner?.neighborhood ||
                pet.address?.neighborhood ||
                pet.zone ||
                "",
            }))
          );
        }
      } catch (error) {
        console.error("Error fetching pets for geofence builder:", error);
        if (!cancelled) {
          setPets([]);
          setPetLoadError(true);
        }
      } finally {
        if (!cancelled) {
          setLoadingPets(false);
        }
      }
    };

    fetchPets();

    return () => {
      cancelled = true;
    };
  }, [demoPet, token]);

  useEffect(() => {
    if (isMobile || !selectedPet) return;
    if (filteredPets.some((pet) => pet.id === String(activePetId))) return;
    if (filteredPets.length === 1) {
      handlePetSelection(filteredPets[0].id);
    }
  }, [activePetId, filteredPets, handlePetSelection, isMobile, selectedPet]);

  useEffect(() => {
    if (demoPet) {
      const location = createDemoPetLocations().find(item => item.petId === demoPet.id);
      setStoredGeofences([createDemoGeofence(location)]);
      setLoading(false);
      setLoadError("");
      return;
    }
    if (pendingPet) return;

    let cancelled = false;
    const petsToLoad = activePetId === "all" ? pets : selectedPet ? [selectedPet] : [];
    setStoredGeofences([]);
    setLoading(true);
    setLoadError("");

    const fetchStoredGeofences = async () => {
      const results = await Promise.all(petsToLoad.map(async (pet) => {
        try {
          const response = await getPetGeofences(pet.id, token);
          return normalizeGeofences(response.data, pet.id, undefined, pet);
        } catch (error) {
          console.error(`Error fetching stored geofences for ${pet.name}:`, error);
          if (!cancelled) setLoadError("No se pudieron cargar las zonas seguras.");
          return [];
        }
      }));

      if (!cancelled) {
        setStoredGeofences(results.flat());
        setLoading(false);
      }
    };

    fetchStoredGeofences();
    return () => { cancelled = true; };
  }, [activePetId, demoPet, pendingPet, pets, refreshCount, selectedPet, token]);

  useEffect(() => {
    setPolygon([]);
    setCircleCenter(null);
    setIsCreatingGeofence(false);
    setSaving(false);
    setPlanFeedback("");
    return () => { selectionVersion.current += 1; };
  }, [activePetId]);

  const handlePetFilterChange = (event) => {
    handlePetSelection(event.target.value);
  };

  const handleDrawModeChange = (nextMode) => {
    if (nextMode === drawMode) return;
    setDrawMode(nextMode);
    setPolygon([]);
    setCircleCenter(null);
  };

  const handleStartGeofence = () => {
    setPlanFeedback("");
    if (!selectedPet) {
      alert("Select one pet before creating a new geofence.");
      return;
    }
    if (geofenceLimitReached) {
      setPlanFeedback(`Tu plan ${plan} permite hasta ${limits.geofencesPerPet} geocercas para ${selectedPetLabel}.`);
      return;
    }

    setPolygon([]);
    setCircleCenter(null);
    if (isMobile) {
      setDrawMode("circle");
      setCircleRadius(200);
      setGeofenceName(defaultGeofenceNames[0]);
    }
    setIsCreatingGeofence(true);
  };

  const handleMapClick = (e) => {
    if (!isCreatingGeofence) return;

    const { lat, lng } = e.latlng;
    if (drawMode === "circle") {
      setCircleCenter([lat, lng]);
      return;
    }

    setPolygon((prev) => [...prev, [lat, lng]]);
  };

  const handleClearPolygon = () => {
    setPolygon([]);
    setCircleCenter(null);
    setIsCreatingGeofence(false);
  };

  const handleSaveGeofence = async () => {
    setPlanFeedback("");
    if (!selectedPet) {
      alert("Select one pet before saving a new geofence.");
      return;
    }

    if (geofenceLimitReached) {
      setPlanFeedback(`Tu plan ${plan} permite hasta ${limits.geofencesPerPet} geocercas por mascota.`);
      return;
    }

    if (!isCreatingGeofence) {
      alert("Click Create before drawing a new geofence.");
      return;
    }

    if (drawMode === "circle" && !circleCenter) {
      alert("Click the map to choose the circle center.");
      return;
    }

    if (drawMode === "polygon" && polygon.length < 3) {
      alert("A polygon needs at least 3 points.");
      return;
    }

    if (saving || demoPet) return;
    const startedOn = selectionVersion.current;
    setSaving(true);
    try {
      const isCircle = drawMode === "circle";
      const payloadPetId = Number.isFinite(activePetIdNumber) ? activePetIdNumber : activePetId;
      const response = await axios.post(
        buildApiUrl(`/api/geofences/${isCircle ? "circle" : "polygon"}/${encodeURIComponent(activePetId)}`),
        isCircle
          ? {
              petId: payloadPetId,
              name: geofenceName.trim(),
              type: "circle",
              centerLat: circleCenter[0],
              centerLng: circleCenter[1],
              radiusMeters: Number(circleRadius),
            }
          : { petId: payloadPetId, name: geofenceName.trim(), type: "polygon", coordinates: polygon },
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (selectionVersion.current !== startedOn) return;
      const saved = response.data && normalizeGeofences([response.data], activePetId, geofenceName.trim(), selectedPet);
      if (saved?.length) setStoredGeofences((prev) => [...prev, ...saved]);
      else setRefreshCount(count => count + 1);
      setPolygon([]);
      setCircleCenter(null);
      setIsCreatingGeofence(false);
      if (!isMobile) alert("Geofence saved successfully!");
    } catch (error) {
      console.error("Error saving geofence:", error);
      const message = error?.response?.data?.message || error?.response?.data?.error || error?.message || "Unknown error";
      if (selectionVersion.current !== startedOn) return;
      if (isMobile) setPlanFeedback(`No se pudo guardar la zona. ${message}`);
      else alert(`Failed to save geofence for pet ${activePetId}: ${message}`);
    } finally {
      if (selectionVersion.current === startedOn) setSaving(false);
    }
  };

  const handleToggleGeofence = async (zone, enabled) => {
    if (zone.toggleUnavailable || zone.togglePending || zone.enabled === enabled) return;
    const startedOn = selectionVersion.current;
    const updateRow = (changes) => {
      if (selectionVersion.current !== startedOn) return;
      setStoredGeofences(current => current.map(item =>
        String(item.petId) === String(zone.petId) && String(item.id) === String(zone.id)
          ? { ...item, ...changes } : item
      ));
    };
    updateRow({ togglePending: true, toggleError: "" });
    try {
      if (demoPet) {
        setDemoGeofenceEnabled(demoPet.id, enabled);
      } else {
        await setGeofenceEnabled(zone.petId, zone.id, enabled, token);
      }
      updateRow({ enabled, togglePending: false });
    } catch (error) {
      const toggleError = error.response?.status === 403
        ? "Tu cuenta no tiene permiso para cambiar esta zona."
        : "No se pudo confirmar el cambio. Vuelve a intentarlo.";
      updateRow({ togglePending: false, toggleError });
    }
  };

  const handleDeleteGeofence = async (geofence) => {
    const deletePetId = geofence?.petId ?? activePetId;
    const petName = geofence?.petName || pets.find((pet) => pet.id === String(deletePetId))?.name || "this pet";
    if (demoPet || geofence.togglePending) return;
    const startedOn = selectionVersion.current;
    const numericGeofenceId = Number(geofence?.id);
    const deletesOne = Number.isFinite(numericGeofenceId) && numericGeofenceId > 0;
    const prompt = deletesOne ? `¿Eliminar la zona «${geofence.name}» de ${petName}?` : `¿Eliminar todas las zonas guardadas de ${petName}?`;
    const confirmed = window.confirm(isMobile ? prompt : `Delete saved geofence for ${petName}?`);
    if (!confirmed) return;

    try {
      const endpoint = deletesOne
        ? `/api/geofences/${encodeURIComponent(deletePetId)}/${numericGeofenceId}`
        : `/api/geofences/${encodeURIComponent(deletePetId)}`;
      await axios.delete(buildApiUrl(endpoint), {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (selectionVersion.current !== startedOn) return;
      setStoredGeofences(current => current.filter(item =>
        String(item.petId) !== String(deletePetId) || (deletesOne && String(item.id) !== String(geofence.id))
      ));
    } catch (error) {
      console.error("Error deleting geofence:", error);
      if (selectionVersion.current !== startedOn) return;
      if (isMobile) setPlanFeedback("No se pudo eliminar la zona.");
      else alert("Failed to delete geofence.");
    }
  };

  const renderMap = (geofences) => {
    const bounds = geofences.flatMap(geofenceBounds);
    const petCenter = String(linkedLocation?.petId) === activePetId && petMapCenter(linkedLocation);
    const center = isMobile && bounds.length ? latLngBounds(bounds).getCenter()
      : (isMobile && (petCenter || petMapCenter(selectedPet?.location))) || [6.235, -75.585];
    const zoneStyle = (zone) => {
      if (zone.enabled === false) return { color: "#74808c", fillColor: "#a4acb5", fillOpacity: 0.09, weight: 2, dashArray: "5 5" };
      return isMobile ? { color: "#008578", fillColor: "#53c7a7", fillOpacity: 0.23, weight: 2, dashArray: "7 5" }
        : { color: "#27b365", fillColor: "#63db7d", fillOpacity: 0.18, weight: 3 };
    };
    return (
      <div className="firu-map-canvas">
        <MapContainer
          center={center}
          zoom={13}
          zoomControl={false}
          style={{ width: "100%", height: "100%" }}
        >
          <TileLayer
            key={mapStyle}
            url={activeMapStyle.url}
            attribution={activeMapStyle.attribution}
          />

          <MapControls compact={isMobile && !isCreatingGeofence} coordinates={bounds} cleanLayer={mapStyle === "clean"} onToggleLayer={() => setMapStyle(current => current === "natural" ? "clean" : "natural")} />
          <ClickHandler onClick={handleMapClick} />
          <FitGeofences geofences={geofences} isCreatingGeofence={isCreatingGeofence} />

          <FeatureGroup>
            {geofences.map((geofence) =>
              geofence.type === "circle" ? (
                <Circle
                  key={`${geofence.petId}-${geofence.id}`}
                  center={geofence.center}
                  radius={geofence.radiusMeters}
                  pathOptions={zoneStyle(geofence)}
                >
                  {!isMobile && <Popup>
                    <div className="firu-geofence-popup">
                      <strong>{geofence.name}</strong>
                      <span>{geofence.petName || "Pet"} · Circle · {Math.round(geofence.radiusMeters)} m</span>
                      <button type="button" onClick={() => handleDeleteGeofence(geofence)}>
                        Delete
                      </button>
                    </div>
                  </Popup>}
                </Circle>
              ) : (
                <Polygon
                  key={`${geofence.petId}-${geofence.id}`}
                  positions={geofence.coordinates}
                  pathOptions={zoneStyle(geofence)}
                >
                  {!isMobile && <Popup>
                    <div className="firu-geofence-popup">
                      <strong>{geofence.name}</strong>
                      <span>{geofence.petName || "Pet"} · Polygon · {geofence.coordinates.length} points</span>
                      <button type="button" onClick={() => handleDeleteGeofence(geofence)}>
                        Delete
                      </button>
                    </div>
                  </Popup>}
                </Polygon>
              )
            )}

            {isMobile && drawMode === "polygon" && polygon.length === 1 && (
              <CircleMarker center={polygon[0]} radius={5} pathOptions={{ color: "#008578" }} />
            )}
            {drawMode === "polygon" && polygon.length > 1 && (
              <Polyline
                positions={[...polygon, polygon[0]]}
                pathOptions={{ color: "#8b5cf6", weight: 4, opacity: 0.75, dashArray: "8 8" }}
              />
            )}

            {drawMode === "polygon" && polygon.length > 2 && (
              <Polygon
                positions={polygon}
                pathOptions={{ color: "#f97316", fillColor: "#f97316", fillOpacity: 0.16, weight: 3 }}
              />
            )}

            {drawMode === "circle" && circleCenter && (
              <Circle
                center={circleCenter}
                radius={Math.max(0, Number(circleRadius))}
                pathOptions={{ color: "#f97316", fillColor: "#f97316", fillOpacity: 0.16, weight: 3 }}
              />
            )}
          </FeatureGroup>
        </MapContainer>
      </div>
    );
  };

  if (isMobile) {
    return (
      <MobileGeofenceView key={activePetId} petId={activePetId} selectedPet={selectedPet}
        pets={demoPet ? [demoPet] : fallback.pet ? [...pets, fallback.pet] : pets}
        onSelectPet={handlePetSelection} loadingPets={pendingPet}
        loading={loading} error={loadError || (!demoPet && !selectedPet && (petLoadError || fallback.error) && "No se pudieron cargar las mascotas.")}
        demo={Boolean(demoPet)} zones={activePetId === "all" ? storedGeofences : storedGeofences.filter(zone => String(zone.petId) === activePetId)}
        limitReached={geofenceLimitReached} plan={plan} loadingPlan={loadingPlan} feedback={planFeedback}
        creating={isCreatingGeofence} onStart={handleStartGeofence} onCancel={handleClearPolygon}
        name={geofenceName} setName={setGeofenceName} mode={drawMode} setMode={handleDrawModeChange}
        radius={circleRadius} setRadius={setCircleRadius} pointCount={polygon.length}
        canSave={!loading && !loadingPlan && !loadError && !geofenceLimitReached && Boolean(geofenceName.trim()) &&
          (drawMode === "circle" ? circleCenter && circleRadius >= 50 && circleRadius <= 2000 : polygon.length >= 3)}
        saving={saving} onSave={handleSaveGeofence} onDelete={handleDeleteGeofence} onToggle={handleToggleGeofence} renderMap={renderMap} />
    );
  }

  return (
    <div className={`firu-route-page geofence-page${isCreatingGeofence ? " is-creating" : ""}`}>
      <div className="firu-route-header">
        <h2>Geofence builder</h2>
        <p>
          {activePetId === "all"
            ? "Viewing saved safe zones for all pets. Select one pet to draw and save a new geofence."
            : isCreatingGeofence
              ? `Click the map to draw a safe zone, then save it for ${selectedPetLabel}.`
              : `Click Create to start a new safe zone for ${selectedPetLabel}.`}
        </p>
      </div>

      <Alert severity={geofenceLimitReached || (!loadingPets && activePetId !== "all" && !selectedPet) ? "warning" : "info"} sx={{ mb: 1.5 }}>
        {activePetId === "all"
          ? "Selecciona una mascota para crear una zona segura."
          : !selectedPet
            ? (loadingPets ? "Cargando mascota…" : "Esta mascota no está disponible.")
            : isAdmin
            ? "Administrador: puedes crear geocercas sin límite de plan."
            : `Geocercas de ${selectedPetLabel}: ${selectedPetGeofenceCount} de ${limits.geofencesPerPet} disponibles en ${plan}.`}
      </Alert>
      {planFeedback && <Alert severity="error" sx={{ mb: 1.5 }}>{planFeedback}</Alert>}

      <div className="firu-geofence-searchbar">
        <input
          className="firu-geofence-search-input"
          placeholder="Search by city"
          value={petFilters.city}
          onChange={(event) =>
            setPetFilters((current) => ({ ...current, city: event.target.value }))
          }
        />
        <input
          className="firu-geofence-search-input"
          placeholder="Search by neighborhood"
          value={petFilters.neighborhood}
          onChange={(event) =>
            setPetFilters((current) => ({ ...current, neighborhood: event.target.value }))
          }
        />
        <input
          className="firu-geofence-search-input"
          placeholder="Search by owner name"
          value={petFilters.ownerName}
          onChange={(event) =>
            setPetFilters((current) => ({ ...current, ownerName: event.target.value }))
          }
        />
        <input
          className="firu-geofence-search-input"
          placeholder="Search by pet name"
          value={petFilters.petName}
          onChange={(event) =>
            setPetFilters((current) => ({ ...current, petName: event.target.value }))
          }
        />
      </div>

      <div className={`firu-route-map-shell map-style-${mapStyle}`}>
        {renderMap(storedGeofences)}

        <div className="firu-geofence-pets">
          <div className="firu-geofence-pets-title">Pets</div>
          <button
            type="button"
            className={`firu-geofence-pet-row ${activePetId === "all" ? "active" : ""}`}
            onClick={() => handlePetSelection("all")}
          >
            <div>
              <strong>All pets</strong>
              <span>View all saved geofences</span>
            </div>
          </button>
          {loadingPets ? (
            <div className="firu-geofence-pets-empty">Loading pets...</div>
          ) : filteredPets.length === 0 ? (
            <div className="firu-geofence-pets-empty">No pets match the current filters.</div>
          ) : pets.length === 0 ? (
            <div className="firu-geofence-pets-empty">No pets available.</div>
          ) : (
            filteredPets.map((pet) => (
              <button
                type="button"
                key={pet.id}
                className={`firu-geofence-pet-row ${activePetId === pet.id ? "active" : ""}`}
                onClick={() => handlePetSelection(pet.id)}
              >
                <div>
                  <strong>{pet.name}</strong>
                  <span>
                    {pet.ownerName ? `${pet.ownerName} · ` : ""}
                    {pet.neighborhood ? `${pet.neighborhood}, ` : ""}
                    {pet.city || (pet.status === "lost" ? "Lost pet" : "Active tracking")}
                  </span>
                </div>
                <span className={`firu-geofence-pet-badge ${pet.status === "lost" ? "lost" : "active"}`}>
                  {pet.status === "lost" ? "Lost" : "Live"}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="firu-route-tools firu-geofence-actions">
          <select
            className="firu-geofence-pet-select"
            value={activePetId}
            onChange={handlePetFilterChange}
          >
            <option value="all">All pets</option>
            {filteredPets.map((pet) => (
              <option key={pet.id} value={pet.id}>
                {pet.name}
              </option>
            ))}
          </select>
          <select
            className="firu-geofence-name-select"
            aria-label="Nombre de la zona"
            value={geofenceName}
            onChange={(event) => setGeofenceName(event.target.value)}
          >
            {defaultGeofenceNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <button
            className={`firu-route-tool firu-geofence-button ${isCreatingGeofence ? "active" : ""}`}
            onClick={handleStartGeofence}
            disabled={!selectedPet || geofenceLimitReached}
          >
            Create
          </button>
          <button
            className={`firu-route-tool firu-geofence-button ${drawMode === "polygon" ? "active" : ""}`}
            onClick={() => handleDrawModeChange("polygon")}
          >
            Polygon
          </button>
          <button
            className={`firu-route-tool firu-geofence-button ${drawMode === "circle" ? "active" : ""}`}
            onClick={() => handleDrawModeChange("circle")}
          >
            Circle
          </button>
          <button
            className="firu-route-tool firu-geofence-button"
            onClick={() => setMapStyle((current) => current === "natural" ? "clean" : "natural")}
          >
            {activeMapStyle.label}
          </button>
          {drawMode === "circle" && (
            <input
              className="firu-geofence-radius"
              aria-label="Radio de la zona en metros"
              min="50"
              max="2000"
              step="50"
              type="number"
              value={circleRadius}
              onChange={(event) => setCircleRadius(Number(event.target.value))}
            />
          )}
          <button
            className="firu-route-tool firu-geofence-button"
            onClick={handleSaveGeofence}
            disabled={saving || !selectedPet || geofenceLimitReached || !isCreatingGeofence || (drawMode === "circle" ? !circleCenter : polygon.length < 3)}
          >
            Save
          </button>
          <button
            className="firu-route-tool firu-geofence-button"
            onClick={handleClearPolygon}
            disabled={!isMobile && (drawMode === "circle" ? !circleCenter : !polygon.length)}
          >
            Clear
          </button>
        </div>

        <div className="firu-route-status">
          <span className="firu-route-pill"><span className="firu-route-dot" /> {isCreatingGeofence ? "CREATING" : "VIEWING"}</span>
          <span className="firu-route-pill"><span className="firu-route-dot" /> {drawMode.toUpperCase()} MODE</span>
          <span className="firu-route-pill"><span className="firu-route-dot" /> {selectedPetLabel.toUpperCase()}</span>
          <span className="firu-route-pill"><span className="firu-route-dot" /> {drawMode === "circle" ? `${circleRadius} M` : `${polygon.length} POINTS`}</span>
          <span className="firu-route-pill"><span className="firu-route-dot" /> {storedGeofences.length} SAVED</span>
        </div>

        {(!loading || storedGeofences.length > 0) && (
          <div className="firu-geofence-list">
            <div className="firu-geofence-list-title"><span className="firu-desktop-only">Saved geofences</span><span className="firu-mobile-only">Mis geocercas</span><span>{storedGeofences.length} zonas</span></div>
            {!storedGeofences.length && <p className="firu-geofence-empty">Aún no hay zonas guardadas. Crea una para proteger a tu mascota.</p>}
            {storedGeofences.map((geofence) => (
              <div className="firu-geofence-list-row" key={`${geofence.petId}-${geofence.id}`}>
                <div>
                  <strong>{geofence.name}</strong>
                  <span>
                    {geofence.petName ? `${geofence.petName} · ` : ""}
                    {geofence.type === "circle"
                      ? `Zona segura · ${Math.round(geofence.radiusMeters)} m`
                      : `Polígono · ${geofence.coordinates.length} puntos`}
                  </span>
                </div>
                <GeofenceSwitch zone={geofence} onToggle={handleToggleGeofence} />
                <button type="button" disabled={geofence.togglePending} aria-label={`Eliminar zona ${geofence.name}`} onClick={() => handleDeleteGeofence(geofence)}>
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="firu-route-card">
          <div className="firu-route-card-label">GEOFENCES</div>
          <div className="firu-route-card-value">{storedGeofences.length}</div>
          <div className="firu-route-card-copy">
            {loading
              ? "Loading saved safe zones"
              : !isCreatingGeofence
                ? "Click Create to start drawing"
              : drawMode === "circle" && circleCenter
                ? `${circleRadius} meter circle ready`
                : polygon.length > 0
                ? `${polygon.length} points in current drawing`
                : "Click the map to start drawing"}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CustomGeofence;
