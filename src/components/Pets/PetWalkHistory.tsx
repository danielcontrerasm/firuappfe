import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DirectionsWalkRoundedIcon from "@mui/icons-material/DirectionsWalkRounded";
import { getStoredAuthToken } from "../../services/auth.ts";
import { getPetWalkHistory, type PetWalkSummary } from "../../services/petWalks.ts";
import { petWalkHref } from "./petTrackingLinks.ts";
import "./petWalkHistory.css";

export function HistoryNavigation({ walks }: { walks: boolean }) {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  params.delete("tab");
  const gps = { pathname, search: params.toString() };
  params.set("tab", "walks");
  return <nav className="firu-history-modes" aria-label="Tipo de historial">
    <Link to={gps} aria-current={!walks ? "page" : undefined}>Recorridos GPS</Link>
    <Link to={{ pathname, search: params.toString() }} aria-current={walks ? "page" : undefined}>Paseos guardados</Link>
  </nav>;
}

const dateLabel = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric" });
const timeLabel = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });

type Pet = { id: string; name: string };
type Props = { pet?: Pet; loadingPets: boolean; unavailable: boolean; petLoadError: boolean; justCompleted: boolean };

export function PetWalkHistory({ pet, loadingPets, unavailable, petLoadError, justCompleted }: Props) {
  const token = getStoredAuthToken();
  let message = "";
  if (!pet) {
    message = loadingPets ? "Cargando mascotas…" : petLoadError ? "No se pudieron cargar tus mascotas."
      : unavailable ? "Esta mascota ya no está disponible en tu cuenta." : "Selecciona una mascota para ver sus paseos.";
  } else if (pet.id.startsWith("mock-")) {
    message = "Esta mascota de demostración no tiene paseos guardados.";
  } else if (!token) {
    message = "Inicia sesión para consultar los paseos guardados.";
  }
  return <section className="firu-saved-walks" aria-label="Paseos guardados">
    {justCompleted && <p className="firu-saved-notice" role="status">
      {pet ? `Paseo guardado en el historial de ${pet.name}.` : "Paseo guardado en el historial de la mascota."}
    </p>}
    {message ? <p role="status">{message}</p> :
      pet && token && <SavedWalkList key={`${pet.id}/${token}`} pet={pet} token={token} />}
  </section>;
}

function SavedWalkList({ pet, token }: { pet: Pet; token: string }) {
  const [walks, setWalks] = useState<PetWalkSummary[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let request: AbortController | null = null;
    async function refresh() {
      if (request || document.hidden) return;
      const controller = new AbortController();
      request = controller;
      try {
        const result = await getPetWalkHistory(pet.id, token, controller.signal);
        if (!controller.signal.aborted) { setWalks(result); setError(""); }
      } catch (failure) {
        if (controller.signal.aborted) return;
        setWalks(null);
        const forbidden = failure?.response?.status === 403;
        setError(forbidden ? "Tu permiso no permite consultar el historial de esta mascota."
          : "No se pudieron cargar los paseos guardados.");
      } finally {
        request = null;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      request?.abort();
    };
  }, [pet.id, token, retry]);

  if (error) return <div role="alert" className="firu-saved-error">{error}
    <button type="button" onClick={() => { setError(""); setWalks(null); setRetry(value => value + 1); }}>Reintentar</button>
  </div>;
  if (!walks) return <p role="status">Cargando paseos…</p>;
  if (!walks.length) return <p role="status">Todavía no hay paseos guardados de {pet.name}.</p>;

  return <ul aria-label={`Paseos de ${pet.name}`}>{walks.map(walk => {
    const start = new Date(walk.startedAt);
    const end = new Date(walk.completedAt);
    const day = dateLabel.format(start);
    const startTime = timeLabel.format(start);
    const endTime = start.toDateString() === end.toDateString() ? timeLabel.format(end) : `${dateLabel.format(end)}, ${timeLabel.format(end)}`;
    const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
    return <li key={walk.walkId}>
      <Link to={petWalkHref(pet.id, walk.walkId)} aria-label={`Ver paseo de ${pet.name} del ${day}, ${startTime}`}>
        <span className="firu-saved-icon"><DirectionsWalkRoundedIcon /></span>
        <span className="firu-saved-date"><strong>{day}</strong><small>{startTime} – {endTime}</small></span>
        <span className="firu-saved-duration">{minutes ? `${minutes} min` : "< 1 min"}</span>
        <ChevronRightIcon />
      </Link>
    </li>;
  })}</ul>;
}
