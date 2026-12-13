import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Avatar } from "@mui/material";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import HistoryRoundedIcon from "@mui/icons-material/HistoryRounded";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import NearMeRoundedIcon from "@mui/icons-material/NearMeRounded";
import NotificationsNoneRoundedIcon from "@mui/icons-material/NotificationsNoneRounded";
import PersonOutlineRoundedIcon from "@mui/icons-material/PersonOutlineRounded";
import PetsRoundedIcon from "@mui/icons-material/PetsRounded";
import RouteOutlinedIcon from "@mui/icons-material/RouteOutlined";
import ShareOutlinedIcon from "@mui/icons-material/ShareOutlined";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import FiruBrand from "./ui/FiruBrand.tsx";
import FiruappMapView from "./ui/FiruappMapView.tsx";
import DashboardControls, { DashboardControlsProps } from "./ui/DashboardControls.tsx";
import type { Pet, PetDataMode } from "./ui/FiruappStyles.ts";
import type { DashboardPetLocation } from "./FiruappDashboard.tsx";
import MobilePetRow, { MobilePetPhoto } from "../Pets/MobilePetRow.tsx";
import { PetStatusBadge, PetBattery, formatReportAge } from "../Pets/mobilePetTelemetry.tsx";
import { petSectionHref } from "../Pets/petTrackingLinks.ts";
import PetWalkAction from "../Walks/PetWalkAction.tsx";
import "./mobileTracking.css";

type PetFilters = { city: string; neighborhood: string; ownerName: string; petName: string };

function PetLocationSheet({ pet, location, trailVisible, onToggleTrail }: {
  pet: Pet;
  location?: DashboardPetLocation;
  trailVisible: boolean;
  onToggleTrail: () => void;
}) {
  const [shareFeedback, setShareFeedback] = useState<"copied" | "manual" | null>(null);
  const point = location && `${location.latitude},${location.longitude}`;
  const mapLink = point ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(point)}` : "";
  const directions = point ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(point)}` : undefined;
  const age = formatReportAge(location?.timestamp, Date.now());
  const place = location && ([location.neighborhood, location.city].filter(Boolean).join(", ")
    || location.address || `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`);
  const ageLabel = age ? `${pet.gpsOnline ? "Actualizado" : "Última ubicación"} hace ${age}` : "Sin hora de actualización";
  const petId = pet.apiId || pet.id;

  async function shareLocation() {
    setShareFeedback(null);
    if (navigator.share) {
      try {
        await navigator.share({ title: `Ubicación de ${pet.name}`, url: mapLink });
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(mapLink);
      setShareFeedback("copied");
    } catch {
      setShareFeedback("manual");
    }
  }

  return (
    <section className="firu-location-sheet" aria-label={`Ubicación de ${pet.name}`}>
      <Link to="/pets" className="firu-sheet-grip" aria-label="Abrir mis mascotas"><span /></Link>
      <div className="firu-location-title">
        <h1>{pet.name}</h1>
        <PetStatusBadge online={Boolean(pet.gpsOnline)} lost={pet.status === "lost"} zoneStatus={pet.zoneStatus} />
        <PetBattery value={pet.battery} />
      </div>
      <div className={`firu-fix-info${pet.gpsOnline ? " is-online" : ""}`}>
        <p className="firu-fix-place"><LocationOnOutlinedIcon /><span>{place || "Ubicación no disponible"}</span></p>
        {location && <p className="firu-fix-age">{pet.gpsOnline ? <i /> : <AccessTimeIcon />}<span>{ageLabel}</span></p>}
      </div>
      <div className="firu-location-actions">
        <a className="firu-directions" href={directions} target="_blank" rel="noopener noreferrer" aria-disabled={!point}>
          <NearMeRoundedIcon />{pet.gpsOnline ? "Cómo llegar" : "Ir al último punto"}
        </a>
        <button className="firu-share-location" type="button" disabled={!point} onClick={shareLocation} aria-label={`Compartir ubicación de ${pet.name}`}><ShareOutlinedIcon /></button>
      </div>
      {shareFeedback === "copied" && <p className="firu-share-message" role="status">Enlace copiado</p>}
      {shareFeedback === "manual" && <input className="firu-share-url" aria-label="Enlace de ubicación para copiar" readOnly value={mapLink} onFocus={e => e.target.select()} autoFocus />}
      {pet.apiId && <div className="firu-sheet-walk-action">
        <PetWalkAction petId={pet.apiId} petName={pet.name} />
      </div>}
      <nav className="firu-location-tools" aria-label={`Seguimiento de ${pet.name}`}>
        <button type="button" onClick={onToggleTrail} aria-pressed={trailVisible}><RouteOutlinedIcon />Recorrido</button>
        <Link to={petSectionHref("/routes/recent", petId)}><HistoryRoundedIcon />Historial</Link>
        <Link to={petSectionHref("/geofence", petId)} state={location ? {
          petLocation: { petId, latitude: location.latitude, longitude: location.longitude },
        } : undefined}><VerifiedUserOutlinedIcon />Zona segura</Link>
      </nav>
    </section>
  );
}

export default function MobileTrackingDashboard({ pets, locations, onLocationsChange, filters, onFiltersChange, controls, petDataMode, hasAlerts, avatarUrl }: {
  pets: Pet[];
  locations: ReadonlyMap<string, DashboardPetLocation>;
  onLocationsChange: (locations: DashboardPetLocation[]) => void;
  filters: PetFilters;
  onFiltersChange: React.Dispatch<React.SetStateAction<PetFilters>>;
  controls: DashboardControlsProps;
  petDataMode: PetDataMode;
  hasAlerts: boolean;
  avatarUrl?: string;
}) {
  const [params, setParams] = useSearchParams();
  const petParam = params.get("pet");
  const selectedPet = petParam ? pets.find(pet => pet.id === petParam) : pets[0];
  const view = params.get("view");
  const [showFilters, setShowFilters] = useState(false);

  function selectPet(id: string, nextView?: string) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      next.set("pet", id);
      if (nextView) next.set("view", nextView);
      else next.delete("view");
      return next;
    });
  }

  return (
    <main className="firu-tracker">
      <div className="firu-tracker-map" role="region" aria-label="Mapa en vivo">
        <FiruappMapView
          pets={pets}
          petDataMode={petDataMode}
          mobileTracking
          petDetail={Boolean(selectedPet)}
          showTrail={view === "route"}
          selectedPetId={selectedPet?.id}
          onSelectPet={selectPet}
          mapResizeKey={selectedPet?.id || "overview"}
          focusOnPetTap
          onLocationsChange={onLocationsChange}
          showGeofences={view === "geofence" || controls.showGeofences}
          mapStyle={controls.mapStyle}
          onMapStyleChange={controls.onMapStyleChange}
        />
        {view === "route" && selectedPet?.id.startsWith("mock-") &&
          <p className="firu-tracker-note" role="status">Esta mascota de demostración aún no tiene recorridos guardados.</p>}
      </div>
      <div className="firu-tracker-overlay">
        <header className="firu-map-toolbar">
          <Link className="firu-tracker-brand" to="/pets" aria-label="Mis mascotas"><FiruBrand horizontal /></Link>
          <Link className="firu-tracker-bell" to="/alerts" aria-label={hasAlerts ? "Alertas pendientes" : "Alertas"}><NotificationsNoneRoundedIcon />{hasAlerts && <i />}</Link>
          <Link className="firu-tracker-profile" to="/profile" aria-label="Mi perfil"><Avatar src={avatarUrl || undefined} alt=""><PersonOutlineRoundedIcon /></Avatar></Link>
        </header>
        <nav className="firu-pet-picker" aria-label="Seleccionar mascota">
          <button type="button" aria-pressed={!selectedPet} onClick={() => selectPet("all")}>
            <span className="firu-picker-photo firu-picker-all"><PetsRoundedIcon /></span><span>Todas</span>
          </button>
          {pets.map(pet => (
            <button key={pet.id} type="button" aria-label={pet.name} aria-pressed={selectedPet?.id === pet.id} onClick={() => selectPet(pet.id)}>
              <span className="firu-picker-photo"><MobilePetPhoto petId={pet.apiId || pet.id} name={pet.name} imageUrl={pet.imageUrl || pet.avatarUrl} /></span>
              <span>{pet.name}</span>
            </button>
          ))}
        </nav>
      </div>
      {selectedPet ? (
        <PetLocationSheet key={selectedPet.id} pet={selectedPet} location={locations.get(selectedPet.apiId || selectedPet.id)}
          trailVisible={view === "route"} onToggleTrail={() => selectPet(selectedPet.id, view === "route" ? undefined : "route")} />
      ) : (
        <section className="firu-location-sheet firu-overview-sheet" aria-label="Mis mascotas">
          <Link to="/pets" className="firu-sheet-grip" aria-label="Abrir mis mascotas"><span /></Link>
          <div className="firu-overview-heading">
            <h1>Mis mascotas ({pets.length})</h1>
            <Link to="/pets">Ver todas</Link>
            <button type="button" aria-label="Filtrar" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}><TuneRoundedIcon /></button>
          </div>
          {showFilters && <div className="firu-mobile-filters">
            {([["petName", "Mascota"], ["city", "Ciudad"], ["neighborhood", "Barrio"], ["ownerName", "Nombre del dueño"]] as const).map(([key, label]) => (
              <label key={key}>{label}<input value={filters[key]} onChange={e => onFiltersChange(current => ({ ...current, [key]: e.target.value }))} /></label>
            ))}
            <button type="button" className="firu-text-button" onClick={() => onFiltersChange({ petName: "", city: "", neighborhood: "", ownerName: "" })}>Limpiar filtros</button>
            <DashboardControls {...controls} />
          </div>}
          {pets.map(pet => <MobilePetRow key={pet.id} petId={pet.apiId || pet.id} name={pet.name} imageUrl={pet.imageUrl || pet.avatarUrl}
            breed={pet.breed || pet.race} status={pet.status === "lost" ? "lost" : pet.gpsOnline ? "online" : "offline"}
            battery={pet.battery} onClick={() => selectPet(pet.id)} />)}
          {!pets.length && <p className="firu-overview-empty">No hay mascotas para mostrar. <Link to="/pets">Gestionar mascotas</Link></p>}
        </section>
      )}
    </main>
  );
}
