import React, { useEffect, useState } from "react";
import { Avatar } from "@mui/material";
import BatteryAlertOutlinedIcon from "@mui/icons-material/BatteryAlertOutlined";
import CheckIcon from "@mui/icons-material/Check";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import NearMeOutlinedIcon from "@mui/icons-material/NearMeOutlined";
import NotificationsNoneIcon from "@mui/icons-material/NotificationsNone";
import PetsIcon from "@mui/icons-material/Pets";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import WifiOffOutlinedIcon from "@mui/icons-material/WifiOffOutlined";
import axios from "axios";
import { Link } from "react-router-dom";
import { buildApiUrl } from "../../config/runtime";
import { getAuthHeaders } from "../../services/currentUser.ts";
import { isOwnedByCurrentUser } from "../../services/auth.ts";
import { extractPetDtos } from "../../services/petData.ts";
import { usePetImage } from "../../services/usePetImage.ts";
import type { LiveAlert } from "../../services/useLiveAlerts.ts";
import { formatReportAge } from "../Pets/mobilePetTelemetry.tsx";
import MobileSectionHeader from "./ui/MobileSectionHeader.tsx";
import AlertLocationPreview from "./AlertLocationPreview.tsx";
import "./mobileAlerts.css";

const categoryNames = { zone: "Zona segura", battery: "Batería", connection: "Conexión", other: "Otras" };
type Category = keyof typeof categoryNames;
type AlertPet = { id: string; name: string; imageUrl?: string };

function alertCategory(alert: LiveAlert): Category {
  const text = `${alert.type || ""} ${alert.title || alert.message}`.toLowerCase();
  if (/bater[ií]a|battery/.test(text)) return "battery";
  if (/disconnect|reconnect|offline|sin conexi[oó]n|conectarse|desconect/.test(text)) return "connection";
  if (/geofence|safe.?zone|zona segura|fuera de zona|sali[oó] de|per[ií]metro/.test(text)) return "zone";
  return "other";
}

const symbols = { zone: LocationOnOutlinedIcon, battery: BatteryAlertOutlinedIcon, connection: WifiOffOutlinedIcon, other: NotificationsNoneIcon };

function AlertCard({ alert, pet, featured, editing, now, dismiss }: {
  alert: LiveAlert;
  pet?: AlertPet;
  featured: boolean;
  editing: boolean;
  now: number;
  dismiss: (id: string) => void;
}) {
  const category = alertCategory(alert);
  const petId = alert.petId ?? pet?.id;
  const photo = usePetImage(petId, alert.imageUrl ?? pet?.imageUrl);
  const Icon = alert.resolved ? CheckIcon : symbols[category];
  const elapsed = formatReportAge(alert.occurredAt, now);
  const title = alert.title || alert.message;
  const target = petId ? `/owner-dashboard?pet=${encodeURIComponent("db-" + petId)}` : undefined;
  const action = category === "battery" ? "Ver collar" : category === "connection" ? "Ver última ubicación" : "Ver en el mapa";
  return (
    <article className={`firu-event-card${featured ? " is-featured" : ""}`}>
      <div className="firu-event-summary">
        <Avatar className="firu-event-photo" src={photo} alt={pet?.name || alert.petName || ""}><PetsIcon /></Avatar>
        <div className="firu-event-text">
          <h3>{title}</h3>
          <p>{category === "battery" && alert.batteryPercent != null && `${alert.batteryPercent} % restante · `}
            {elapsed ? `Hace ${elapsed}` : alert.receivedAt}
          </p>
          {target && !alert.resolved && !featured && (
            <Link className="firu-event-link" to={target}>{action}<ChevronRightIcon /></Link>
          )}
        </div>
        <span className={`firu-event-icon is-${alert.resolved ? "resolved" : category}`}><Icon /></span>
      </div>
      {featured && alert.position && <AlertLocationPreview position={alert.position} zone={alert.zone} photo={photo} />}
      {featured && target && <Link className="firu-event-map-link" to={target}><NearMeOutlinedIcon />Ver en el mapa</Link>}
      {editing && <button className="firu-event-dismiss" type="button" onClick={() => dismiss(alert.id)} aria-label={`Descartar alerta ${title}`}><CloseIcon />Descartar</button>}
    </article>
  );
}

export default function MobileAlertsPage({ alerts, dismissAlert, ownerId }: {
  alerts: LiveAlert[];
  dismissAlert: (id: string) => void;
  ownerId?: string;
}) {
  const [tab, setTab] = useState("Todas");
  const [category, setCategory] = useState<Category | "all">("all");
  const [settings, setSettings] = useState(false);
  const [pets, setPets] = useState<AlertPet[]>([]);
  const [now, setNow] = useState(Date.now);
  const hasAlerts = alerts.length > 0;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!hasAlerts || !ownerId) return;
    const controller = new AbortController();
    axios.get(buildApiUrl("/api/pets"), { headers: getAuthHeaders(), signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setPets(extractPetDtos(data).filter(pet => pet?.id != null && isOwnedByCurrentUser(pet)).map(pet => ({
          id: String(pet.id), name: pet.name || "", imageUrl: pet.imageUrl ?? pet.avatarUrl ?? pet.photoUrl,
        })));
      })
      .catch(() => { if (!controller.signal.aborted) setPets([]); });
    return () => controller.abort();
  }, [hasAlerts, ownerId]);

  const visible = alerts.filter(alert => category === "all" || alertCategory(alert) === category);
  const sections = [
    { name: "Activas", items: visible.filter(alert => !alert.resolved) },
    { name: "Resueltas", items: visible.filter(alert => alert.resolved) },
  ].filter(section => (tab === "Todas" || tab === section.name) && section.items.length);
  const featuredId = visible.find(alert => !alert.resolved && alertCategory(alert) === "zone" && (alert.petId || alert.position))?.id;

  return (
    <main className="firu-mobile-alerts">
      <MobileSectionHeader action={
        <button type="button" className="firu-alert-options" aria-label="Opciones de alertas" aria-expanded={settings} onClick={() => setSettings(current => !current)}>
          {settings ? <CloseIcon /> : <SettingsOutlinedIcon />}
        </button>
      } />
      <div className="firu-inbox-content">
        <h1>Alertas</h1>
        {settings && <label className="firu-inbox-settings">Tipo de alerta
          <select value={category} onChange={event => setCategory(event.target.value as Category | "all")}>
            <option value="all">Todos los tipos</option>
            {Object.entries(categoryNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>}
        <div className="firu-inbox-tabs" role="group" aria-label="Estado de las alertas">
          {["Todas", "Activas", "Resueltas"].map(label => <button type="button" key={label} aria-pressed={label === tab} onClick={() => setTab(label)}>{label}</button>)}
        </div>
        {sections.map(({ name, items }) => (
          <section className="firu-inbox-section" key={name} aria-label={name}>
            <h2>{name} {name === "Activas" && <span>{items.length}</span>}</h2>
            <div className="firu-inbox-cards">
              {items.map(alert => <AlertCard key={alert.id} alert={alert} now={now} editing={settings} dismiss={dismissAlert}
                pet={pets.find(p => p.id === alert.petId || (!alert.petId && alert.petName && p.name === alert.petName))} featured={alert.id === featuredId} />)}
            </div>
          </section>
        ))}
        {!sections.length && <div className="firu-inbox-empty">
          <NotificationsNoneIcon /><h2>{tab === "Todas" && category === "all" ? "Todo tranquilo por aquí" : `Sin alertas ${tab === "Todas" ? "de este tipo" : tab.toLowerCase()}`}</h2>
          {tab === "Todas" && category === "all" && <p>Las nuevas alertas de tus mascotas aparecerán aquí.</p>}
        </div>}
      </div>
    </main>
  );
}
