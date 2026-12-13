import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import FullscreenRoundedIcon from "@mui/icons-material/FullscreenRounded";
import HistoryRoundedIcon from "@mui/icons-material/HistoryRounded";
import LocationSearchingRoundedIcon from "@mui/icons-material/LocationSearchingRounded";
import StopRoundedIcon from "@mui/icons-material/StopRounded";
import FiruBrand from "../Dashboard/ui/FiruBrand.tsx";
import type { Pet } from "../Dashboard/ui/FiruappStyles.ts";
import MobileRouteMap from "../Pets/MobileRouteMap.tsx";
import { MobilePetPhoto } from "../Pets/MobilePetRow.tsx";
import { summarizeRoute, type RouteFix } from "../Pets/mobileRouteGeometry.ts";
import { petMapHref, petWalkHistoryHref } from "../Pets/petTrackingLinks.ts";
import { getStoredAuthToken } from "../../services/auth.ts";
import { changePetWalk, getPetWalkRoute, type PetWalkRoute } from "../../services/petWalks.ts";
import "../Dashboard/mobileRouteScreen.css";
import "./petWalkRoute.css";

type Props = { pet: Pet; walkId: number; lastKnownCenter?: [number, number] };
const noPoints: RouteFix[] = [];
const worldCenter: [number, number] = [15, 0];
const refreshMs = 5000;
const time = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });
const dateTime = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const distance = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

function ElapsedTime({ start, end }: { start: string; end: string | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (end) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [end]);
  const seconds = Math.floor(Math.max(0, (end ? Date.parse(end) : now) - Date.parse(start)) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = String(Math.floor(seconds / 60) % 60).padStart(2, "0");
  return <>{hours ? `${hours}:` : ""}{minutes}:{String(seconds % 60).padStart(2, "0")}</>;
}

function samePositions(left: RouteFix[], right: RouteFix[]) {
  return left.length === right.length && left.every((point, i) =>
    point.timestamp === right[i].timestamp && point.latitude === right[i].latitude && point.longitude === right[i].longitude);
}

function WalkRouteView({ pet, walkId, token, lastKnownCenter }: Props & { token: string | null }) {
  const navigate = useNavigate();
  const petId = pet.apiId || pet.id;
  const historyUrl = petWalkHistoryHref(petId);
  const [route, setRoute] = useState<PetWalkRoute | null>(null);
  const [loadError, setLoadError] = useState("");
  const [finishError, setFinishError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [fitKey, setFitKey] = useState(0);
  const mounted = useRef(false);
  const finishing = useRef(false);
  const awaitingConfirmation = useRef(false);
  const active = route?.status === "IN_PROGRESS";
  const points = route?.canViewRoute ? route.points : noPoints;
  const summary = useMemo(() => summarizeRoute(points), [points]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!token || saving) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let pending = false;
    let poll = true;

    async function read() {
      if (!poll || pending || finishing.current || document.hidden) return;
      window.clearTimeout(timer);
      pending = true;
      try {
        const result = await getPetWalkRoute(petId, walkId, token!, controller.signal);
        if (controller.signal.aborted || finishing.current) return;
        poll = result.status === "IN_PROGRESS";
        if (!poll && awaitingConfirmation.current) {
          awaitingConfirmation.current = false;
          navigate(historyUrl, { replace: true, state: { completedPetWalk: walkId } });
          return;
        }
        setRoute(previous => previous && samePositions(previous.points, result.points)
          ? { ...result, points: previous.points } : result);
        setLoadError("");
      } catch (failure) {
        if (controller.signal.aborted || finishing.current) return;
        const status = (failure as { response?: { status: number } }).response?.status;
        if (status === 401 || status === 403 || status === 404) {
          poll = false;
          setRoute(null);
          setFinishError("");
          setLoadError(status === 404 ? "No se encontró este paseo para la mascota." : "Tu acceso no permite consultar este paseo.");
        } else {
          setLoadError("No se pudo actualizar el recorrido.");
        }
      } finally {
        pending = false;
        if (poll && !controller.signal.aborted && !finishing.current) timer = window.setTimeout(read, refreshMs);
      }
    }

    void read();
    document.addEventListener("visibilitychange", read);
    window.addEventListener("focus", read);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("focus", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [petId, walkId, token, attempt, saving, navigate, historyUrl]);

  async function finish() {
    if (!token || !active || !route?.canFinish || finishing.current) return;
    finishing.current = true;
    setSaving(true);
    setFinishError("");
    try {
      await changePetWalk(petId, token, walkId);
      if (mounted.current) navigate(historyUrl, { replace: true, state: { completedPetWalk: walkId } });
    } catch (failure) {
      if (!mounted.current) return;
      const status = (failure as { response?: { status: number } }).response?.status;
      if (status === 401 || status === 403 || status === 404) {
        setRoute(null);
        setFinishError("Ya no puedes finalizar este paseo.");
      } else {
        awaitingConfirmation.current = true;
        setFinishError("No se pudo confirmar el fin del paseo. Comprueba su estado e inténtalo de nuevo.");
      }
    } finally {
      finishing.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  const title = active ? "Paseo en vivo" : route ? "Paseo guardado" : "Recorrido del paseo";
  const last = points.at(-1);
  const gps = !route ? "" : !route.canViewRoute ? "Tu permiso no incluye ver las ubicaciones de este paseo."
    : !last ? active ? "Esperando la primera posición GPS del collar." : "El collar no registró posiciones durante este paseo."
      : `Última posición GPS · ${time.format(new Date(last.timestamp))}`;

  return <main className="firu-route-screen firu-walk-route" aria-label={`Paseo de ${pet.name}`}>
    <div className="firu-route-surface">
      {route?.canViewRoute && <MobileRouteMap pet={pet} points={points} stops={summary.stops}
        currentIndex={null} fitKey={fitKey} emptyCenter={lastKnownCenter ?? worldCenter} emptyZoom={lastKnownCenter ? 14 : 2} />}
      {route && !last && <div className="firu-walk-route-empty" role="status"><LocationSearchingRoundedIcon />{gps}</div>}
      <div className="firu-route-floating">
        <header className="firu-section-topbar firu-route-screen-header">
          <Link to={route?.status === "COMPLETED" ? historyUrl : petMapHref(petId)} className="firu-route-circle"
            aria-label={route?.status === "COMPLETED" ? "Volver al historial" : "Volver al mapa"}><ChevronLeftRoundedIcon /></Link>
          <FiruBrand horizontal />
        </header>
        <div className="firu-route-pickers">
          <div className="firu-route-picker firu-route-pet"><MobilePetPhoto petId={petId} name={pet.name} imageUrl={pet.imageUrl || pet.avatarUrl} /><span>{pet.name}</span></div>
        </div>
      </div>
      {last && <button type="button" className="firu-route-circle firu-route-fit" aria-label="Ajustar mapa al paseo" onClick={() => setFitKey(key => key + 1)}><FullscreenRoundedIcon /></button>}
    </div>
    <section className="firu-route-sheet" aria-labelledby="walk-route-title">
      <div className="firu-route-handle" aria-hidden="true" />
      <div className="firu-route-sheet-title">
        <h1 id="walk-route-title">{title}</h1>
        <Link to={historyUrl}><HistoryRoundedIcon />Historial</Link>
      </div>
      {!token && <p role="alert" className="firu-route-message">Inicia sesión para ver el paseo.</p>}
      {token && !route && !loadError && !finishError && <p className="firu-route-message" role="status">Cargando paseo…</p>}
      {loadError && <p className="firu-route-message" role="alert">{loadError} <button type="button" onClick={() => setAttempt(a => a + 1)}>Reintentar</button></p>}
      {route && <>
        <p className="firu-walk-route-clock">
          Inicio <time dateTime={route.startedAt}>{dateTime.format(new Date(route.startedAt))}</time>
          {route.completedAt && <> · Fin <time dateTime={route.completedAt}>{dateTime.format(new Date(route.completedAt))}</time></>}
        </p>
        {last && <p className="firu-walk-route-gps">{gps}</p>}
        <dl className="firu-route-stats">
          <div><dt>Duración</dt><dd><ElapsedTime start={route.startedAt} end={route.completedAt} /></dd></div>
          <div><dt>Distancia</dt><dd>{points.length > 1 ? `${distance.format(summary.distanceMeters / 1000)} km` : "—"}</dd></div>
          <div><dt>Posiciones GPS</dt><dd>{route.canViewRoute ? points.length : "—"}</dd></div>
        </dl>
      </>}
      {finishError && <p role="alert" className="firu-route-message">{finishError}</p>}
      {active && route?.canFinish && <button type="button" className="firu-walk-route-finish" onClick={finish} disabled={saving} aria-busy={saving}>
        <StopRoundedIcon />{saving ? "Finalizando…" : "Finalizar paseo"}
      </button>}
    </section>
  </main>;
}

export default function PetWalkRouteScreen({ pet, walkId, lastKnownCenter }: Props) {
  const token = getStoredAuthToken();
  return <WalkRouteView key={`${pet.id}/${walkId}/${token}`} pet={pet} walkId={walkId} token={token} lastKnownCenter={lastKnownCenter} />;
}
