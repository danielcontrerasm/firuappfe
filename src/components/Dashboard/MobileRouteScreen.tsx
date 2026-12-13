import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import CalendarTodayOutlinedIcon from "@mui/icons-material/CalendarTodayOutlined";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import FullscreenRoundedIcon from "@mui/icons-material/FullscreenRounded";
import HistoryRoundedIcon from "@mui/icons-material/HistoryRounded";
import PauseRoundedIcon from "@mui/icons-material/PauseRounded";
import PlayArrowOutlinedIcon from "@mui/icons-material/PlayArrowOutlined";
import ShareOutlinedIcon from "@mui/icons-material/ShareOutlined";
import { usePlan } from "../../context/PlanContext.tsx";
import { getApiErrorMessage } from "../../config/plans.ts";
import { MobilePetPhoto } from "../Pets/MobilePetRow.tsx";
import { petMapHref, petRouteHref, petSectionHref } from "../Pets/petTrackingLinks.ts";
import MobileRouteMap from "../Pets/MobileRouteMap.tsx";
import { summarizeRoute, type RouteFix } from "../Pets/mobileRouteGeometry.ts";
import FiruBrand from "./ui/FiruBrand.tsx";
import type { Pet } from "./ui/FiruappStyles.ts";
import { calendarDay, loadRouteDay, validRouteDay } from "./mobileRouteDay.ts";
import "./mobileRouteScreen.css";

type Props = { pets: Pet[]; selectedPet: Pet };
type RouteState = { points: RouteFix[]; loading: boolean; error: string };
const clock = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit", hour12: true });
const dateLabel = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });
const kilometers = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const timeLabel = (point: RouteFix) => clock.format(new Date(point.timestamp));

export default function MobileRouteScreen(props: Props) {
  const [params] = useSearchParams();
  const today = calendarDay(new Date());
  const requested = params.get("date");
  const day = validRouteDay(requested, today) ? requested : today;
  return <RouteDay key={`${props.selectedPet.id}/${day}`} {...props} day={day} today={today} />;
}

function RouteDay({ pets, selectedPet: pet, day, today }: Props & { day: string; today: string }) {
  const navigate = useNavigate();
  const { limits, isAdmin } = usePlan();
  const apiId = pet.apiId;
  const id = apiId || pet.id;
  const [route, setRoute] = useState<RouteState>({ points: [], loading: Boolean(apiId), error: "" });
  const [attempt, setAttempt] = useState(0);
  const [index, setIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [fitKey, setFitKey] = useState(0);
  const [shareResult, setShareResult] = useState<"copied" | "manual" | null>(null);
  const points = route.points;
  const summary = useMemo(() => summarizeRoute(points), [points]);
  const first = points[0];
  const lastIndex = points.length - 1;
  const last = points[lastIndex];
  const playable = lastIndex > 0;
  const progress = playable ? (index ?? 0) * 100 / lastIndex : 0;
  const sharedUrl = new URL(petRouteHref(id, day), window.location.origin).href;
  const oldest = new Date();
  if (!isAdmin) oldest.setDate(oldest.getDate() - limits.historyDays + 1);

  useEffect(() => {
    if (!apiId) return;
    const controller = new AbortController();
    setRoute({ points: [], loading: true, error: "" });
    loadRouteDay(apiId, day, controller.signal).then(data => {
      if (!controller.signal.aborted) setRoute({ points: data, loading: false, error: "" });
    }).catch(error => {
      if (!controller.signal.aborted) setRoute({
        points: [], loading: false, error: getApiErrorMessage(error, "No se pudo cargar el recorrido."),
      });
    });
    return () => controller.abort();
  }, [apiId, day, attempt]);

  useEffect(() => {
    if (!playing || index === null) return;
    if (index >= lastIndex) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setIndex(index + 1), 1000 / speed);
    return () => window.clearTimeout(timer);
  }, [playing, speed, index, lastIndex]);

  function togglePlayback() {
    if (!playable) return;
    if (!playing && (index === null || index >= lastIndex)) setIndex(0);
    setPlaying(!playing);
  }

  async function share() {
    setShareResult(null);
    if (navigator.share) {
      try {
        await navigator.share({ title: `Recorrido de ${pet.name}`, url: sharedUrl });
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(sharedUrl);
      setShareResult("copied");
    } catch {
      setShareResult("manual");
    }
  }

  const status = !apiId ? "Esta mascota de demostración aún no tiene recorridos guardados."
    : route.loading ? "Cargando recorrido…" : !first ? "Sin posiciones GPS para esta fecha."
      : !playable ? "Solo hay una posición GPS para esta fecha." : "";

  return <main className="firu-route-screen" aria-label={`Recorrido de ${pet.name}`}>
    <div className="firu-route-surface">
      <MobileRouteMap points={points} stops={summary.stops} pet={pet} currentIndex={index ?? lastIndex} fitKey={fitKey} />
      <div className="firu-route-floating">
        <header className="firu-section-topbar firu-route-screen-header">
          <Link className="firu-route-circle" to={petMapHref(id)} aria-label={`Volver al mapa de ${pet.name}`}><ChevronLeftRoundedIcon /></Link>
          <FiruBrand horizontal />
          <button type="button" className="firu-route-circle" aria-label="Compartir recorrido" onClick={share}><ShareOutlinedIcon /></button>
        </header>
        <div className="firu-route-pickers">
          <label className="firu-route-picker firu-route-pet">
            <MobilePetPhoto petId={id} name={pet.name} imageUrl={pet.imageUrl || pet.avatarUrl} />
            <span>{pet.name}</span><ExpandMoreRoundedIcon />
            <select aria-label="Mascota del recorrido" value={pet.id} onChange={e => navigate(petRouteHref(e.target.value, day), { replace: true })}>
              {pets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="firu-route-picker firu-route-date">
            <CalendarTodayOutlinedIcon /><span>{day === today ? "Hoy" : dateLabel.format(new Date(`${day}T12:00:00`))}</span><ExpandMoreRoundedIcon />
            <input type="date" aria-label="Fecha del recorrido" value={day} max={today} min={isAdmin ? undefined : calendarDay(oldest)}
              onChange={e => { if (validRouteDay(e.target.value, today)) navigate(petRouteHref(id, e.target.value), { replace: true }); }} />
          </label>
        </div>
        {shareResult === "copied" && <p className="firu-route-share-result" role="status">Enlace copiado</p>}
        {shareResult === "manual" && <input readOnly className="firu-route-share-result" aria-label="Enlace del recorrido para copiar" value={sharedUrl} onFocus={e => e.target.select()} autoFocus />}
      </div>
      <button type="button" className="firu-route-circle firu-route-fit" aria-label="Ajustar mapa al recorrido" disabled={!first} onClick={() => setFitKey(fitKey + 1)}><FullscreenRoundedIcon /></button>
    </div>
    <section className="firu-route-sheet" aria-labelledby="route-title">
      <div className="firu-route-handle" aria-hidden="true" />
      <div className="firu-route-sheet-title"><h1 id="route-title">Recorrido</h1>
        <Link to={petSectionHref("/routes/recent", id)}><HistoryRoundedIcon />Historial</Link>
      </div>
      {route.error ? <div className="firu-route-message" role="alert">{route.error} <button type="button" onClick={() => setAttempt(attempt + 1)}>Reintentar</button></div>
        : status && <p className="firu-route-message" role="status">{status}</p>}
      <dl className="firu-route-stats">
        <div><dt>Distancia</dt><dd>{playable ? `${kilometers.format(summary.distanceMeters / 1000)} km` : "—"}</dd></div>
        <div><dt>Duración</dt><dd>{playable ? `${Math.round(summary.durationMs / 60000)} min` : "—"}</dd></div>
        <div><dt title="Paradas estimadas por GPS">Paradas</dt><dd>{playable ? summary.stops.length : "—"}</dd></div>
      </dl>
      <div className="firu-route-timeline">
        <div className="firu-route-slider">
          <div className="firu-route-rail" aria-hidden="true"><i style={{ width: `${progress}%` }} />
            {summary.stops.map(stop => <b key={stop.startIndex} style={{ left: `${stop.startIndex * 100 / lastIndex}%` }} />)}
          </div>
          <input type="range" aria-label="Posición en el recorrido" aria-valuetext={first ? timeLabel(points[index ?? 0]) : "Sin posiciones"}
            min="0" max={Math.max(lastIndex, 1)} value={index ?? 0} disabled={!playable} onChange={e => { setPlaying(false); setIndex(Number(e.target.value)); }} />
        </div>
        <div className="firu-route-times"><span>{first ? timeLabel(first) : "—"}</span><span>{last ? timeLabel(last) : "—"}</span></div>
      </div>
      <div className="firu-route-playback">
        <button type="button" className="firu-route-play" onClick={togglePlayback} disabled={!playable}>
          {playing ? <PauseRoundedIcon /> : <PlayArrowOutlinedIcon />}{playing ? "Pausar" : "Reproducir"}
        </button>
        <label className="firu-route-speed"><span>{speed}×</span><ExpandMoreRoundedIcon />
          <select aria-label="Velocidad de reproducción" value={speed} disabled={!playable} onChange={e => setSpeed(Number(e.target.value))}>
            {[1, 2, 4].map(value => <option key={value} value={value}>{value}×</option>)}
          </select>
        </label>
      </div>
    </section>
  </main>;
}
