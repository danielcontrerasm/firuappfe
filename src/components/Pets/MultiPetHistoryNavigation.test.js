import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import { MemoryRouter, useNavigate } from "react-router-dom";
import MultiPetRouteView from "./MultiPetRouteView";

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
    <HistoryControls /><MultiPetRouteView />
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
