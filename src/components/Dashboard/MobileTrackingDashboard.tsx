import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SearchIcon from "@mui/icons-material/Search";
import TuneIcon from "@mui/icons-material/Tune";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import PetsOutlinedIcon from "@mui/icons-material/PetsOutlined";
import FiruBrand from "./ui/FiruBrand.tsx";
import FiruappMapView from "./ui/FiruappMapView.tsx";
import MobileNavigation from "./ui/MobileNavigation.tsx";
import { Pet, PetDataMode } from "./ui/FiruappStyles.ts";
import DashboardControls, { DashboardControlsProps } from "./ui/DashboardControls.tsx";
import MobilePetRow, { MobilePetPhoto } from "../Pets/MobilePetRow.tsx";

type PetFilters = { city: string; neighborhood: string; ownerName: string; petName: string };

function PetTrackingHeader({ pet }: { pet: Pet }) {
  const alert = pet.status === "lost" || pet.zoneStatus === "outside";
  const status = pet.status === "lost" ? "Se busca"
    : pet.zoneStatus === "outside" ? "Fuera de zona segura"
    : !pet.gpsOnline ? "Sin conexión"
    : pet.zoneStatus === "inside" ? "En zona segura" : "GPS en línea";

  return (
    <header className="firu-pet-detail-header">
      <MobilePetPhoto petId={pet.apiId || pet.id} name={pet.name} imageUrl={pet.imageUrl || pet.avatarUrl} />
      <div className="firu-pet-detail-identity">
        <h1>{pet.name}</h1>
        <p>{pet.breed || pet.race || "Mascota"}</p>
        <span className={alert ? "is-alert" : pet.gpsOnline ? "is-online" : ""}>{status}</span>
      </div>
      <div className="firu-pet-detail-battery">
        <span>Batería</span>
        <strong>{pet.battery == null ? "—" : `${pet.battery}%`}
          {pet.battery != null && (
            <span aria-hidden="true" className={`firu-charge-icon${pet.battery <= 20 ? " is-low" : ""}`}>
              <span style={{ height: `${pet.battery}%` }} />
            </span>
          )}
        </strong>
      </div>
    </header>
  );
}

export default function MobileTrackingDashboard({ pets, onLocationsChange, filters, onFiltersChange, controls, petDataMode }: {
  pets: Pet[];
  onLocationsChange: (locations: any[]) => void;
  filters: PetFilters;
  onFiltersChange: React.Dispatch<React.SetStateAction<PetFilters>>;
  controls: DashboardControlsProps;
  petDataMode: PetDataMode;
}) {
  const [params, setParams] = useSearchParams();
  const selectedPet = pets.find(pet => pet.id === params.get("pet"));
  const view = selectedPet ? params.get("view") : null;
  const showGeofences = view === "geofence" || (view !== "route" && controls.showGeofences);
  const [showFilters, setShowFilters] = useState(false);
  const selectPet = (id: string) => {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      next.set("pet", id);
      return next;
    });
  };

  return (
    <div className={`firu-mobile-tracking${selectedPet ? " firu-pet-detail" : ""}`}>
      <MobileNavigation trackingPet={selectedPet} />
      {selectedPet ? <PetTrackingHeader pet={selectedPet} /> : (
        <header className="firu-tracking-header"><FiruBrand horizontal /></header>
      )}
      <main>
        <div className="firu-tracking-map" role="region" aria-label="Mapa en vivo">
          <FiruappMapView
            pets={pets}
            petDataMode={petDataMode}
            petDetail={Boolean(selectedPet)}
            focusOnPetTap
            compactControls
            onSelectPet={selectPet}
            mapResizeKey={selectedPet?.id || "overview"}
            selectedPetId={selectedPet?.id}
            onLocationsChange={onLocationsChange}
            showGeofences={showGeofences}
            mapStyle={controls.mapStyle}
          />
          {view === "route" && selectedPet?.id.startsWith("mock-") && (
            <p className="firu-route-empty-note" role="status">Esta mascota de demostración aún no tiene recorridos guardados.</p>
          )}
        </div>
        {!selectedPet && <section className="firu-pets-sheet firu-tracking-list" aria-label="Mis mascotas">
          <div className="firu-sheet-handle" aria-hidden="true" />
          <div className="firu-section-heading"><h1>Mis mascotas ({pets.length})</h1><Link to="/pets">Ver todas <ChevronRightIcon /></Link></div>
          <div className="firu-pet-search">
            <label><SearchIcon /><input aria-label="Buscar mascota" placeholder="Buscar mascota…" value={filters.petName} onChange={e => onFiltersChange(current => ({ ...current, petName: e.target.value }))} /></label>
            <button type="button" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}><TuneIcon /><span>Filtrar</span></button>
          </div>
          {showFilters && <div className="firu-mobile-filters">
            {([['city', 'Ciudad'], ['neighborhood', 'Barrio'], ['ownerName', 'Nombre del dueño']] as const).map(([key, label]) => <label key={key}>{label}<input value={filters[key]} onChange={event => onFiltersChange(current => ({ ...current, [key]: event.target.value }))} /></label>)}
            <button type="button" className="firu-text-button" onClick={() => onFiltersChange({ city: '', neighborhood: '', ownerName: '', petName: '' })}>Limpiar filtros</button>
            <DashboardControls {...controls} />
          </div>}
          <div className="firu-mobile-pet-list">
            {pets.map(pet => (
              <MobilePetRow
                key={pet.id}
                petId={pet.apiId || pet.id}
                name={pet.name}
                imageUrl={pet.imageUrl || pet.avatarUrl}
                breed={pet.breed || pet.race}
                status={pet.status === "lost" ? "lost" : pet.gpsOnline ? "online" : "offline"}
                battery={pet.battery}
                onClick={() => selectPet(pet.id)}
              />
            ))}
            {!pets.length && <div className="firu-empty-state"><PetsOutlinedIcon /><h2>No hay mascotas para mostrar</h2><p>Agrega una mascota o ajusta los filtros para encontrarla.</p><Link to="/pets">Gestionar mascotas</Link></div>}
          </div>
        </section>}
      </main>
    </div>
  );
}
