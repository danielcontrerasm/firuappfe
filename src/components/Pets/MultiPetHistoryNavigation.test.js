import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import { MemoryRouter, useNavigate } from "react-router-dom";
import MultiPetRouteView from "./MultiPetRouteView";
import MobileNavigation from "../Dashboard/ui/MobileNavigation.tsx";

jest.mock("react-router-dom", () => {
  global.TextEncoder = require("util").TextEncoder;
  return jest.requireActual("react-router");
}, { virtual: true });
jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("react-leaflet", () => ({
  MapContainer: () => null, Marker: () => null, Polyline: () => null,
  Popup: () => null, TileLayer: () => null, Tooltip: () => null,
}));
jest.mock("../../services/usePetImage.ts", () => ({ usePetImage: () => undefined }));

function HistoryControls() {
  const navigate = useNavigate();
  return <>
    <button onClick={() => navigate(-1)}>Atrás</button>
    <button onClick={() => navigate(1)}>Adelante</button>
  </>;
}

const previousMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = query => ({
    matches: query === "(max-width:899.95px)", media: query,
    addEventListener: jest.fn(), removeEventListener: jest.fn(),
  });
});

afterEach(() => {
  window.matchMedia = previousMatchMedia;
  localStorage.removeItem("token");
});

test("uses the pet in each mobile history entry when going back and forward", async () => {
  const pets = [{ id: 1, name: "Peluche" }, { id: 4, name: "Rocky" }];
  axios.get.mockImplementation(async url => ({ data: url.endsWith("/api/pets") ? pets : [] }));
  const expectPet = async id => {
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Mascota del historial" })).toHaveValue(id));
    expect(screen.getByRole("link", { name: "Volver al mapa" })).toHaveAttribute("href", `/owner-dashboard?pet=db-${id}`);
    expect(screen.getByRole("link", { name: "Zonas" })).toHaveAttribute("href", `/geofence?petId=${id}`);
    const requests = axios.get.mock.calls.map(([url]) => new URL(url).pathname).filter(path => path.endsWith("/route/range"));
    expect(requests.at(-1)).toBe(`/api/pets/${id}/route/range`);
  };
  render(<MemoryRouter initialEntries={["/routes/recent?petId=4"]}>
    <HistoryControls /><MultiPetRouteView /><MobileNavigation />
  </MemoryRouter>);
  await expectPet("4");
  fireEvent.change(screen.getByRole("combobox", { name: "Mascota del historial" }), { target: { value: "1" } });
  await expectPet("1");
  fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
  await expectPet("4");
  fireEvent.click(screen.getByRole("button", { name: "Adelante" }));
  await expectPet("1");
});

test("opens the linked GPS-only pet using the owner's latest matching fix", async () => {
  localStorage.setItem("token", `header.${window.btoa(JSON.stringify({ id: 42 }))}.signature`);
  const locations = [
    { petId: 8, ownerId: 42, petName: "Luna", timestamp: "2026-12-12T10:02:00Z" },
    { petId: 8, ownerId: 7, petName: "Otro dueño", timestamp: "2026-12-12T10:06:00Z" },
    { petId: 5, ownerId: 42, petName: "Otra mascota", timestamp: "2026-12-12T10:04:00Z" },
    { petId: 8, ownerId: 42, petName: "Nombre anterior", timestamp: "2026-12-12T10:01:00Z" },
  ];
  axios.get.mockImplementation(async url => {
    if (url.endsWith("/api/pets")) return { data: [{ id: 4, name: "Rocky" }] };
    if (url.endsWith("/locations")) return { data: { data: { locations } } };
    return { data: [] };
  });
  render(<MemoryRouter initialEntries={["/routes/recent?petId=8"]}><MultiPetRouteView /></MemoryRouter>);

  expect(await screen.findByRole("option", { name: "Luna", selected: true })).toHaveValue("8");
  expect(screen.getByRole("link", { name: "Volver al mapa" })).toHaveAttribute("href", "/owner-dashboard?pet=db-8");
  const requestedRoutes = axios.get.mock.calls.map(([url]) => new URL(url).pathname).filter(path => path.endsWith("/route/range"));
  expect(requestedRoutes).toEqual(["/api/pets/8/route/range"]);
});

const finishedWalk = {
  walkId: 55, petId: 4, status: "COMPLETED",
  startedAt: "2026-12-13T13:00:00Z", completedAt: "2026-12-13T13:18:00Z",
};
const authorizeGuest = () => localStorage.setItem("token", `header.${window.btoa(JSON.stringify({ id: 71 }))}.signature`);
const linkedPets = [{ id: 4, ownerId: 11, name: "Rocky" }, { id: 7, ownerId: 71, name: "Luna" }];

test.each(["móvil", "escritorio"])("opens the finished shared pet's walk in the history on %s", async viewport => {
  authorizeGuest();
  if (viewport === "escritorio") window.matchMedia = query => ({
    matches: false, media: query, addEventListener: jest.fn(), removeEventListener: jest.fn(),
  });
  axios.get.mockImplementation(async url => ({
    data: url.endsWith("/api/pets") ? linkedPets : url.endsWith("/4/walks/history") ? [finishedWalk] : [],
  }));
  render(<MemoryRouter initialEntries={[{
    pathname: "/routes/recent", search: "?petId=4&tab=walks", state: { completedPetWalk: 55 },
  }]}><MultiPetRouteView /></MemoryRouter>);
  const link = await screen.findByRole("link", { name: /Ver paseo de Rocky/ });
  expect(link).toHaveAttribute("href", "/owner-dashboard?pet=db-4&walk=55");
  expect(screen.getByText("Paseo guardado en el historial de Rocky.")).toBeVisible();
  expect(screen.getByText("18 min")).toBeVisible();
  expect(screen.getByRole("link", { name: "Paseos guardados" })).toHaveAttribute("aria-current", "page");
  expect(axios.get.mock.calls.map(([url]) => url).some(url => url.includes("/route/range"))).toBe(false);
  fireEvent.change(screen.getByRole("combobox", { name: "Mascota del historial" }), { target: { value: "7" } });
  expect(await screen.findByText("Todavía no hay paseos guardados de Luna.")).toBeVisible();
  expect(screen.queryByRole("link", { name: /Ver paseo de Rocky/ })).toBeNull();
});

test("a refused history permission clears stale data and preserves the finish confirmation", async () => {
  authorizeGuest();
  let canRead = true;
  axios.get.mockImplementation(async url => {
    if (url.endsWith("/api/pets")) return { data: linkedPets };
    if (url.endsWith("/walks/history")) {
      if (!canRead) throw Object.assign(new Error("forbidden"), { response: { status: 403 } });
      return { data: [finishedWalk] };
    }
    return { data: [] };
  });
  render(<MemoryRouter initialEntries={[{
    pathname: "/routes/recent", search: "?petId=4&tab=walks", state: { completedPetWalk: 55 },
  }]}><MultiPetRouteView /></MemoryRouter>);
  await screen.findByRole("link", { name: /Ver paseo de Rocky/ });
  canRead = false;
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(await screen.findByRole("alert")).toHaveTextContent("Tu permiso no permite consultar el historial de esta mascota.");
  expect(screen.queryByRole("link", { name: /Ver paseo de Rocky/ })).toBeNull();
  expect(screen.getByText("Paseo guardado en el historial de Rocky.")).toBeVisible();
});
