import React from "react";
import axios from "axios";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import FiruappDashboard from "../Dashboard/FiruappDashboard.tsx";
import MultiPetRouteView from "../Pets/MultiPetRouteView";

jest.mock("react-router-dom", () => {
  global.TextEncoder = require("util").TextEncoder;
  return jest.requireActual("react-router");
}, { virtual: true });
jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock("react-leaflet", () => ({}));
jest.mock("../Dashboard/ui/FiruappMapView.tsx", () => () => null);
jest.mock("../Pets/MobileRouteMap.tsx", () => ({ pet, points }: any) =>
  <output aria-label="Ruta dibujada">{pet.name}: {points.map((p: any) => p.timestamp).join(", ")}</output>);
jest.mock("../../services/usePetImage.ts", () => ({ usePetImage: () => undefined }));
jest.mock("../../services/useLiveAlerts.ts", () => ({ useLiveAlerts: () => ({ alerts: [], connected: false }) }));

function Location() {
  const { pathname, search } = useLocation();
  return <output aria-label="URL actual">{pathname}{search}</output>;
}

const previousViewport = window.matchMedia;
beforeEach(() => {
  window.matchMedia = jest.fn().mockImplementation(query => ({
    matches: query === "(max-width:899.95px)", media: query,
    addEventListener: jest.fn(), removeEventListener: jest.fn(),
  }));
  jest.clearAllMocks();
});
afterEach(() => { localStorage.clear(); window.matchMedia = previousViewport; });

test.each([["dueño", 11], ["cuidador con acceso temporal", 71]])(
  "%s inicia desde el mapa, finaliza y vuelve a abrir el paseo de la mascota seleccionada", async (_role, id) => {
    const profile = { id, role: "USER", email: `test${id}@example.test` };
    const token = `test.${window.btoa(JSON.stringify(profile))}.test`;
    localStorage.setItem("token", token);
    const startedAt = "2026-12-13T14:00:00Z";
    const completedAt = "2026-12-13T14:18:00Z";
    const fix = { latitude: 6.24, longitude: -75.59, timestamp: "2026-12-13T14:01:00Z" };
    const idle = { walkId: null, startedAt: null, canFinish: false };
    const active = { walkId: 55, startedAt, canFinish: true, directWalk: true };
    const record = { walkId: 55, petId: 4, status: "COMPLETED", startedAt, completedAt };
    let phase = "idle";
    (axios.get as jest.Mock).mockImplementation(async (url, config) => {
      const path = new URL(url).pathname;
      if (path === "/api/me") return { data: profile };
      if (path === "/api/pets") return { data: [{ id: 7, name: "Luna", ownerId: id }, { id: 4, name: "Rocky", ownerId: 11 }] };
      if (!path.includes("/walks/")) return { data: [] };
      expect(config.headers.Authorization).toBe(`Bearer ${token}`);
      if (path === "/api/pets/4/walks/current") return { data: phase === "active" ? active : idle };
      if (path === "/api/pets/4/walks/55/route" && phase !== "idle") return { data: {
        ...record, completedAt: phase === "finished" ? completedAt : null, status: phase === "finished" ? "COMPLETED" : "IN_PROGRESS",
        canFinish: phase === "active", canViewRoute: true, points: [fix],
      } };
      if (path === "/api/pets/4/walks/history" && phase === "finished") return { data: [
        record, { ...record, walkId: 29, startedAt: "2026-12-12T14:15:00Z", completedAt: "2026-12-12T14:18:00Z" },
      ] };
      throw Error(`Unexpected walk request: ${path}`);
    });
    (axios.post as jest.Mock).mockImplementation(async (url, _body, config) => {
      expect(config.headers.Authorization).toBe(`Bearer ${token}`);
      if (phase === "idle" && url.endsWith("/api/pets/4/walks/start")) { phase = "active"; return { data: active }; }
      if (phase === "active" && url.endsWith("/api/pets/4/walks/55/finish")) { phase = "finished"; return { data: idle }; }
      throw Error(`Unexpected walk update: ${url}`);
    });

    render(<MemoryRouter initialEntries={["/owner-dashboard?pet=db-4"]}>
      <Location />
      <Routes>
        <Route path="/owner-dashboard" element={<FiruappDashboard />} />
        <Route path="/routes/recent" element={<MultiPetRouteView />} />
      </Routes>
    </MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Comenzar paseo" }));
    expect(await screen.findByRole("heading", { name: "Paseo en vivo" })).toBeVisible();
    expect(screen.getByLabelText("URL actual")).toHaveTextContent("/owner-dashboard?pet=db-4&walk=55");
    expect(screen.getByLabelText("Ruta dibujada")).toHaveTextContent(`Rocky: ${fix.timestamp}`);
    fireEvent.click(screen.getByRole("button", { name: "Finalizar paseo" }));
    expect(await screen.findByText("Paseo guardado en el historial de Rocky.")).toBeVisible();
    expect(screen.getByLabelText("URL actual")).toHaveTextContent("/routes/recent?petId=4&tab=walks");
    const list = await screen.findByRole("list", { name: "Paseos de Rocky" });
    const [link] = within(list).getAllByRole("link", { name: /Ver paseo de Rocky/ });
    expect(within(link).getByText("18 min")).toBeVisible();
    expect(link).toHaveAttribute("href", "/owner-dashboard?pet=db-4&walk=55");
    fireEvent.click(link);
    expect(await screen.findByRole("heading", { name: "Paseo guardado" })).toBeVisible();
    expect(await screen.findByText("18:00")).toBeVisible();
    expect(screen.getByLabelText("Ruta dibujada")).toHaveTextContent(`Rocky: ${fix.timestamp}`);
    expect(screen.queryByRole("button", { name: "Finalizar paseo" })).toBeNull();
    expect(axios.post).toHaveBeenCalledTimes(2);
    expect((axios.get as jest.Mock).mock.calls.every(([url]) => !url.includes("/7/walks/") && !url.includes("/walks/29/"))).toBe(true);
  }
);
