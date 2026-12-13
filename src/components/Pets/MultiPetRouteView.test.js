import React from "react";
import { act, fireEvent, render as renderPage, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import { useMap } from "react-leaflet";
import { BrowserRouter } from "react-router-dom";
import MultiPetRouteView from "./MultiPetRouteView";

jest.mock("react-router-dom", () => {
  global.TextEncoder = require("util").TextEncoder;
  return jest.requireActual("react-router");
}, { virtual: true });
jest.mock("../../services/usePetImage.ts", () => ({ usePetImage: (_id, src) => src }));
const render = (page) => renderPage(page, { wrapper: BrowserRouter });

jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("react-leaflet", () => {
  const React = require("react");
  const Container = ({ children }) => <div>{children}</div>;
  return {
    useMap: jest.fn(),
    MapContainer: Container,
    Marker: ({ title, children }) => <div title={title}>{children}</div>,
    Tooltip: Container,
    Popup: Container,
    Polyline: () => null,
    TileLayer: () => null,
  };
});
jest.mock("../Dashboard/ui/FiruappPetList.tsx", () => {
  const React = require("react");
  return ({ pets, onSelect }) => (
    <div>
      {pets.map((pet) => (
        <button key={pet.id} onClick={() => onSelect(pet.id)}>Select {pet.name}</button>
      ))}
    </div>
  );
});

const now = new Date("2026-11-01T16:28:37Z");
const defaultPoints = [{ id: 1, petId: 1, petName: "Peluche", latitude: 10.973074, longitude: -74.791997 }];
const responseFor = (url) => ({
  data: url.endsWith("/api/pets")
    ? [{ id: 1, name: "Peluche" }]
    : url.includes("walk-distance") ? [] : defaultPoints,
});

beforeEach(() => {
  jest.useFakeTimers("modern");
  jest.setSystemTime(now);
  useMap.mockReturnValue({ setView: jest.fn(), fitBounds: jest.fn(), getZoom: () => 14, on: jest.fn(), off: jest.fn() });
  axios.get.mockImplementation((url) => Promise.resolve(responseFor(url)));
});

afterEach(() => {
  jest.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const selectPet = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Select Peluche" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "10 minutes" })).toBeEnabled());
};

const latestRangeRequest = () => axios.get.mock.calls
  .map(([url]) => new URL(url))
  .filter((url) => url.pathname.endsWith("/1/route/range"))
  .pop();

test("opens the linked pet's route once its record is available", async () => {
  const previousUrl = window.location.href;
  window.history.replaceState(null, "", "/routes/recent?petId=1");
  let resolvePets;
  const pendingPets = new Promise((resolve) => { resolvePets = resolve; });
  axios.get.mockImplementation((url) => url.endsWith("/api/pets")
    ? pendingPets
    : Promise.resolve(responseFor(url)));
  try {
    render(<MultiPetRouteView />);
    expect(axios.get.mock.calls.every(([url]) => url.endsWith("/api/pets"))).toBe(true);
    await act(async () => {
      resolvePets({ data: [{ id: 2, name: "Luna" }, { id: 1, name: "Peluche" }] });
    });
    expect(await screen.findByText(/Lat: 10\.97307/)).toBeInTheDocument();
    expect(axios.get.mock.calls.filter(([url]) => url.endsWith("/route")).map(([url]) => new URL(url).pathname))
      .toEqual(["/api/pets/1/route"]);
  } finally {
    window.history.replaceState(null, "", previousUrl);
  }
});

test("requires a selected pet before applying a recent period", async () => {
  render(<MultiPetRouteView />);
  await screen.findByRole("button", { name: "Select Peluche" });
  expect(screen.getByRole("button", { name: "10 minutes" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "1 hour" })).toBeDisabled();
  expect(latestRangeRequest()).toBeUndefined();
});

test.each([
  { label: "10 minutes", minutes: 10 },
  { label: "1 hour", minutes: 60 },
])("immediately requests the last $label and fills in the date fields", async ({ label, minutes }) => {
  render(<MultiPetRouteView />);
  await selectPet();
  const button = screen.getByRole("button", { name: label });
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());

  const request = latestRangeRequest();
  const from = request.searchParams.get("from");
  const to = request.searchParams.get("to");
  expect(to).toBe(now.toISOString());
  expect(new Date(to).getTime() - new Date(from).getTime()).toBe(minutes * 60 * 1000);
  expect(new Date(screen.getByLabelText("Route range from").value).toISOString()).toBe(from);
  expect(new Date(screen.getByLabelText("Route range to").value).toISOString()).toBe(to);
  expect(button).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("heading", { name: `Movement trail · Last ${label}` })).toBeInTheDocument();
});

test("Clear restores the default route and clears the selected period", async () => {
  render(<MultiPetRouteView />);
  await selectPet();
  fireEvent.click(screen.getByRole("button", { name: "10 minutes" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "10 minutes" })).toBeEnabled());

  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "10 minutes" })).toBeEnabled());

  expect(screen.getByLabelText("Route range from")).toHaveValue("");
  expect(screen.getByLabelText("Route range to")).toHaveValue("");
  expect(screen.getByRole("button", { name: "10 minutes" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("heading", { name: "Movement trail · Last 3 hours" })).toBeInTheDocument();
  expect(new URL(axios.get.mock.calls[axios.get.mock.calls.length - 1][0]).pathname).toBe("/api/pets/1/route");
});

test("a custom search replaces the selected recent period", async () => {
  render(<MultiPetRouteView />);
  await selectPet();
  fireEvent.click(screen.getByRole("button", { name: "1 hour" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "1 hour" })).toBeEnabled());

  const from = "2026-10-06T15:00:00";
  const to = "2026-10-06T15:20:00";
  fireEvent.change(screen.getByLabelText("Route range from"), { target: { value: from } });
  fireEvent.change(screen.getByLabelText("Route range to"), { target: { value: to } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Search" })).toBeEnabled());

  expect(latestRangeRequest().searchParams.get("from")).toBe(new Date(from).toISOString());
  expect(latestRangeRequest().searchParams.get("to")).toBe(new Date(to).toISOString());
  expect(screen.getByRole("button", { name: "1 hour" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("heading", { name: "Movement trail · Selected time range" })).toBeInTheDocument();
});

test("an older period response cannot replace the route after Clear", async () => {
  let resolveRange;
  const pendingRange = new Promise((resolve) => { resolveRange = resolve; });
  axios.get.mockImplementation((url) => url.includes("/route/range?")
    ? pendingRange
    : Promise.resolve(responseFor(url)));
  render(<MultiPetRouteView />);
  await selectPet();

  fireEvent.click(screen.getByRole("button", { name: "10 minutes" }));
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "10 minutes" })).toBeEnabled());
  await act(async () => {
    resolveRange({ data: [{ ...defaultPoints[0], latitude: 10.62445 }] });
  });

  expect(screen.getByText(/Lat: 10\.97307/)).toBeInTheDocument();
  expect(screen.queryByText(/Lat: 10\.62445/)).not.toBeInTheDocument();
});

describe("mobile route history", () => {
  const previousMedia = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = query => ({
      matches: query === "(max-width:899.95px)", media: query,
      addEventListener: jest.fn(), removeEventListener: jest.fn(),
    });
  });
  afterEach(() => { window.matchMedia = previousMedia; });

  test("opens the map pet, requests the local day and measures only its plotted points", async () => {
    window.history.replaceState(null, "", "/routes/recent?petId=2");
    axios.get.mockImplementation(url => Promise.resolve({
      data: url.endsWith("/api/pets") ? [{ id: 1, name: "Luna" }, { id: 2, name: "Rocky", breed: "Beagle" }]
        : url.endsWith("/locations") ? { locations: [{ petId: 2, timestamp: now.toISOString(), status: "inside_safe_zone", batteryPercent: 0 }] }
        : url.includes("/walk-distance/") ? [{ day: "monday", distanceKm: 105 }]
        : [
          { petId: 2, latitude: 6.0, longitude: -75, timestamp: "2026-11-01T12:03:00Z" },
          { petId: 2, latitude: 6.009, longitude: -75, timestamp: "2026-11-01T12:01:00Z" },
          { petId: 2, latitude: 6.00901, longitude: -75, timestamp: "2026-11-01T12:02:00Z" },
          { petId: 1, latitude: 1, longitude: 1 },
          { petId: 2, latitude: 10, longitude: -75, timestamp: "2026-10-31T12:03:00Z" },
        ],
    }));
    render(<MultiPetRouteView />);
    await waitFor(() => expect(screen.getByLabelText("Mascota del historial")).toHaveValue("2"));
    expect(await screen.findByText("En zona segura")).toBeInTheDocument();
    expect(screen.getByText("Beagle")).toBeInTheDocument();
    expect(screen.getByLabelText("Batería 0%")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ruta de hoy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver al mapa" })).toHaveAttribute("href", "/owner-dashboard?pet=db-2");
    const dayRequest = axios.get.mock.calls.map(([url]) => new URL(url)).find(url => url.pathname.endsWith("/2/route/range"));
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    expect(dayRequest.searchParams.get("from")).toBe(start.toISOString());
    expect(new Date(dayRequest.searchParams.get("to")).getTime()).toBeGreaterThanOrEqual(now.getTime());
    expect(new Date(dayRequest.searchParams.get("to")).getTime()).toBeLessThanOrEqual(Date.now());
    const summary = within(screen.getByLabelText("Resumen del recorrido"));
    expect(await summary.findByText("1 km")).toBeInTheDocument();
    expect(summary.getByText("3")).toBeInTheDocument();
    expect(screen.getByTitle("Última posición de Rocky")).toHaveTextContent("6.00000, -75.00000");
    expect(screen.queryByTitle("Posición 2")).toBeNull();
    expect(axios.get.mock.calls.some(([url]) => url.includes("/1/route"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Opciones de historial" }));
    expect(screen.getByText("Distancia semanal")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "CSV" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Últimos 10 minutos" }));
    expect(await screen.findByRole("heading", { name: "Últimos 10 minutos" })).toBeInTheDocument();
  });

  test("keeps range validation and export restrictions accessible from the map", async () => {
    window.history.replaceState(null, "", "/routes/recent?petId=1");
    render(<MultiPetRouteView />);
    expect(await screen.findByRole("option", { name: "Peluche", selected: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Opciones de historial" }));
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2025-01-01T08:00" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-11-01T09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Consultar recorrido" }));
    expect(await screen.findByText(/únicamente los últimos 30 días/)).toBeInTheDocument();
    expect(latestRangeRequest().searchParams.get("from")).not.toContain("2025");
    fireEvent.click(screen.getByRole("button", { name: "PDF" }));
    expect(await screen.findByText(/disponible únicamente para usuarios Premium/)).toBeInTheDocument();
  });

  test("shows a linked demo pet with no fabricated walk or API call for its ID", async () => {
    window.history.replaceState(null, "", "/routes/recent?petId=mock-2");
    render(<MultiPetRouteView />);
    expect(await screen.findByLabelText("Mascota del historial")).toHaveValue("mock-2");
    expect(screen.getByText(/demostración no tiene recorridos/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver al mapa" })).toHaveAttribute("href", "/owner-dashboard?pet=mock-2");
    expect(await screen.findByRole("option", { name: "Peluche" })).toBeInTheDocument();
    expect(axios.get.mock.calls.some(([url]) => url.includes("mock-"))).toBe(false);
  });
});
