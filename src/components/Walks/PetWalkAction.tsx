import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import DirectionsWalkRoundedIcon from "@mui/icons-material/DirectionsWalkRounded";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";
import StopRoundedIcon from "@mui/icons-material/StopRounded";
import { getStoredAuthToken } from "../../services/auth.ts";
import { changePetWalk, getCurrentPetWalk, PetWalkState } from "../../services/petWalks.ts";
import { petWalkHistoryHref, petWalkHref } from "../Pets/petTrackingLinks.ts";
import "./petWalkAction.css";

type Props = {
  petId: string;
  petName: string;
  showUnavailable?: boolean;
  onWalkChange?: () => void;
};

const accessDenied = (error: any) => [401, 403].includes(error?.response?.status);
const timeFormat = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });

function WalkControl({ petId, petName, token, showUnavailable, onWalkChange }: Props & { token: string }) {
  const navigate = useNavigate();
  const [walk, setWalk] = useState<PetWalkState | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const reading = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const mounted = useRef(false);

  const refresh = useCallback(async () => {
    if (writing.current) return;
    reading.current?.abort();
    const request = new AbortController();
    reading.current = request;
    try {
      const current = await getCurrentPetWalk(petId, token, request.signal);
      if (request.signal.aborted) return;
      setWalk(current);
      setUnavailable(false);
      setError("");
    } catch (failure) {
      if (request.signal.aborted) return;
      setWalk(null);
      setUnavailable(accessDenied(failure));
      setError(accessDenied(failure) ? "" : "No se pudo consultar el paseo.");
    }
  }, [petId, token]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const whenVisible = () => { if (!document.hidden) void refresh(); };
    const interval = window.setInterval(whenVisible, 30000);
    window.addEventListener("focus", whenVisible);
    document.addEventListener("visibilitychange", whenVisible);
    return () => {
      mounted.current = false;
      reading.current?.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", whenVisible);
      document.removeEventListener("visibilitychange", whenVisible);
    };
  }, [refresh]);

  async function change() {
    if (!walk || writing.current || (walk.walkId !== null && !walk.canFinish)) return;
    writing.current = true;
    reading.current?.abort();
    setSaving(true);
    setError("");
    try {
      const updated = await changePetWalk(petId, token, walk.walkId);
      if (!mounted.current) return;
      setWalk(updated);
      if (walk.walkId !== null) {
        navigate(petWalkHistoryHref(petId), { state: { completedPetWalk: walk.walkId } });
      } else if (updated.walkId !== null && updated.directWalk !== false) {
        navigate(petWalkHref(petId, updated.walkId));
      }
    } catch (failure) {
      if (!mounted.current) return;
      setUnavailable(accessDenied(failure));
      setWalk(null);
      setError(accessDenied(failure) ? "Tu acceso a esta mascota ya no permite gestionar el paseo."
        : "No se pudo confirmar el cambio. Consulta el estado del paseo.");
      return;
    } finally {
      writing.current = false;
      if (mounted.current) setSaving(false);
    }
    onWalkChange?.();
  }

  if (unavailable) {
    if (error) return <p role="alert" className="firu-walk-note">{error}</p>;
    return showUnavailable
      ? <p className="firu-walk-note">Para pasear con {petName} necesitas ser su dueño o tener acceso temporal vigente.</p>
      : null;
  }
  if (error) return <div className="firu-pet-walk">
    <span role="alert" className="firu-walk-note">{error}</span>
    <button type="button" className="firu-walk-action" onClick={refresh}>Volver a consultar</button>
  </div>;
  if (!walk) return <div className="firu-pet-walk">
    <button type="button" className="firu-walk-action" disabled aria-busy="true">
      <DirectionsWalkRoundedIcon />Consultando paseo…
    </button>
  </div>;

  const active = walk.walkId !== null;
  const started = walk.startedAt ? Date.parse(walk.startedAt) : NaN;
  const status = active ? `Paseo en curso${Number.isFinite(started) ? ` desde las ${timeFormat.format(started)}` : ""}` : "";
  return <div className="firu-pet-walk">
    {status && <span className="firu-walk-note" role="status">{status}</span>}
    {walk.walkId !== null && walk.directWalk !== false && <Link className="firu-walk-resume" to={petWalkHref(petId, walk.walkId)}>
      <MapOutlinedIcon />Ver paseo en vivo
    </Link>}
    {(!active || walk.canFinish) && <button type="button" className="firu-walk-action"
      onClick={change} disabled={saving} aria-busy={saving}>
      {active ? <StopRoundedIcon /> : <DirectionsWalkRoundedIcon />}
      {active ? saving ? "Finalizando…" : "Finalizar paseo" : saving ? "Comenzando…" : "Comenzar paseo"}
    </button>}
  </div>;
}

export default function PetWalkAction(props: Props) {
  const token = getStoredAuthToken();
  if (!token || !props.petId || props.petId.startsWith("mock-")) return null;
  return <WalkControl key={`${props.petId}:${token}`} {...props} token={token} />;
}
