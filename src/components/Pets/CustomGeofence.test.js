import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import { useMap, useMapEvents } from "react-leaflet";
import { useLocation, useSearchParams } from "react-router-dom";
import CustomGeofence from "./CustomGeofence";
import MobileNavigation from "../Dashboard/ui/MobileNavigation.tsx";

jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() }));
jest.mock("react-router-dom", () => ({
  useSearchParams: jest.fn(),
  useLocation: jest.fn(),
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
}), { virtual: true });
jest.mock("react-leaflet", () => {
  const React = require("react");
  const Container = ({ children }) => <div>{children}</div>;
  return {
    useMap: jest.fn(),
    useMapEvents: jest.fn(),
    MapContainer: ({ center, children }) => <div data-testid="zone-map" data-center={JSON.stringify(center)}>{children}</div>,
    FeatureGroup: Container,
    TileLayer: () => null,
    Circle: () => null,
    CircleMarker: () => null,
    Polygon: () => null,
    Polyline: () => null,
    Popup: Container,
  };
});

const pets = [{ id: 1, name: "Peluche", status: "active" }];
const savedGeofences = [{
  id: 7,
  petId: 1,
  name: "Home",
  type: "polygon",
  coordinates: [[-74.792, 10.973], [-74.791, 10.973], [-74.791, 10.974]],
}];
let map;

beforeEach(() => {
  map = { fitBounds: jest.fn(), setView: jest.fn() };
  useMap.mockReturnValue(map);
  useLocation.mockReturnValue({ pathname: "/geofence" });
  useSearchParams.mockReturnValue([new URLSearchParams("petId=1"), jest.fn()]);
  axios.get.mockImplementation((url) => Promise.resolve({
    data: url.endsWith("/api/pets") ? pets : savedGeofences,
  }));
});

const clickMap = (lat, lng) => {
  act(() => {
    const handlers = useMapEvents.mock.calls[useMapEvents.mock.calls.length - 1][0];
    handlers.click({ latlng: { lat, lng } });
  });
};

const expectViewportUnchanged = () => {
  expect(map.fitBounds).not.toHaveBeenCalled();
  expect(map.setView).not.toHaveBeenCalled();
};

test("opens the linked pet's geofences after the pet list loads", async () => {
  let resolvePets;
  const pendingPets = new Promise((resolve) => { resolvePets = resolve; });
  useSearchParams.mockReturnValue([new URLSearchParams("petId=4"), jest.fn()]);
  axios.get.mockImplementation((url) => url.endsWith("/api/pets")
    ? pendingPets
    : Promise.resolve({ data: [{ ...savedGeofences[0], petId: 4 }] }));

  render(<CustomGeofence />);
  expect(axios.get.mock.calls.every(([url]) => url.endsWith("/api/pets"))).toBe(true);
  await act(async () => {
    resolvePets({ data: [...pets, { id: 4, name: "Rocky" }] });
  });

  expect(await screen.findByText("1 SAVED")).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "Rocky" }).selected).toBe(true);
  expect(axios.get.mock.calls.filter(([url]) => url.includes("/api/geofences/")).map(([url]) => new URL(url).pathname))
    .toEqual(["/api/geofences/4"]);
});

test("fits saved geofences on load but preserves the viewport while adding polygon vertices", async () => {
  render(<CustomGeofence />);
  await screen.findByText("1 SAVED");
  expect(map.fitBounds).toHaveBeenCalled();
  map.fitBounds.mockClear();
  map.setView.mockClear();

  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  clickMap(10.973, -74.792);
  clickMap(10.973, -74.791);
  clickMap(10.974, -74.791);

  expect(screen.getByText("3 POINTS")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  expectViewportUnchanged();
});

test("does not reset the zoom to 14 when placing the first point without saved geofences", async () => {
  axios.get.mockImplementation((url) => Promise.resolve({
    data: url.endsWith("/api/pets") ? pets : [],
  }));
  render(<CustomGeofence />);
  await screen.findByRole("option", { name: "Peluche" });

  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  clickMap(10.973, -74.792);

  expect(screen.getByText("1 POINTS")).toBeInTheDocument();
  expectViewportUnchanged();
});

test("preserves the viewport when switching to a circle, moving its center, and changing its radius", async () => {
  render(<CustomGeofence />);
  await screen.findByText("1 SAVED");
  map.fitBounds.mockClear();
  map.setView.mockClear();

  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  clickMap(10.973, -74.792);
  fireEvent.click(screen.getByRole("button", { name: "Circle" }));
  clickMap(10.973, -74.792);
  clickMap(10.974, -74.791);
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "650" } });

  expect(screen.getByText("650 meter circle ready")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  expectViewportUnchanged();
});

test("does not interrupt drawing when saved geofences finish loading", async () => {
  let resolveGeofences;
  const pendingGeofences = new Promise((resolve) => { resolveGeofences = resolve; });
  axios.get.mockImplementation((url) => url.endsWith("/api/pets")
    ? Promise.resolve({ data: pets })
    : pendingGeofences);
  render(<CustomGeofence />);
  await screen.findByRole("option", { name: "Peluche" });

  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  clickMap(10.973, -74.792);
  await act(async () => {
    resolveGeofences({ data: savedGeofences });
  });

  expect(screen.getByText("1 SAVED")).toBeInTheDocument();
  expect(screen.getByText("1 POINTS")).toBeInTheDocument();
  expectViewportUnchanged();

  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  expect(map.fitBounds).toHaveBeenCalled();
});

describe("mobile safe zones", () => {
  const oldMatchMedia = window.matchMedia;
  const rocky = { id: 4, name: "Rocky" };
  const home = { id: 2, petId: 4, name: "Casa", type: "circle", centerLat: 6.24, centerLng: -75.58, radiusMeters: 300 };

  beforeEach(() => {
    window.matchMedia = query => ({
      matches: query === "(max-width:899.95px)", media: query,
      addEventListener: jest.fn(), removeEventListener: jest.fn(),
    });
    useSearchParams.mockReturnValue([new URLSearchParams("petId=4"), jest.fn()]);
  });
  afterEach(() => { window.matchMedia = oldMatchMedia; });

  test("saves a zone's enabled state without changing the other zones, even when reopening during the save", async () => {
    const saved = [{ ...home }, { ...home, id: 3, name: "Parque" }];
    axios.get.mockImplementation(async url => ({ data: url.endsWith("/api/pets") ? [rocky] : saved.map(zone => ({ ...zone })) }));
    let finishSave;
    axios.put.mockImplementationOnce((url, { enabled }) => new Promise(resolve => {
      finishSave = () => {
        saved[0].enabled = enabled;
        resolve({ data: { ...saved[0] } });
      };
    })).mockImplementationOnce(async (url, { enabled }) => {
      saved[0].enabled = enabled;
      return { data: { ...saved[0] } };
    });

    const firstVisit = render(<CustomGeofence />);
    const casa = await screen.findByRole("switch", { name: /Casa/ });
    expect(casa).toBeChecked();
    fireEvent.click(casa);
    expect(casa).toBeDisabled();
    expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/api\/geofences\/4\/2\/enabled$/), { enabled: false }, expect.anything());
    firstVisit.unmount();

    render(<CustomGeofence />);
    await act(async () => finishSave());
    const reopened = await screen.findByRole("switch", { name: /Casa/ });
    expect(reopened).not.toBeChecked();
    expect(screen.getByRole("switch", { name: /Parque/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Ver Casa en el mapa" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(reopened);
    await waitFor(() => expect(reopened).toBeChecked());
    expect(axios.put).toHaveBeenLastCalledWith(expect.stringMatching(/\/api\/geofences\/4\/2\/enabled$/), { enabled: true }, expect.anything());
    expect(axios.delete).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("keeps the confirmed switch state when saving fails and allows retry", async () => {
    axios.get.mockImplementation(async url => ({ data: url.endsWith("/api/pets") ? [rocky] : [{ ...home, enabled: false }] }));
    axios.put.mockRejectedValueOnce({ response: { status: 403 } });
    render(<CustomGeofence />);
    const casa = await screen.findByRole("switch", { name: /Casa/ });
    fireEvent.click(casa);
    expect(await screen.findByRole("alert")).toHaveTextContent("Tu cuenta no tiene permiso");
    expect(casa).not.toBeChecked();
    expect(casa).toBeEnabled();
  });

  test("keeps the linked pet selected while loading and expands only that pet's zone", async () => {
    let resolvePets;
    axios.get.mockImplementation(url => url.endsWith("/api/pets")
      ? new Promise(resolve => { resolvePets = resolve; })
      : Promise.resolve({ data: [home, ...savedGeofences] }));
    useLocation.mockReturnValue({ pathname: "/geofence", search: "?petId=4" });
    render(<><CustomGeofence /><MobileNavigation /></>);
    expect(screen.getByRole("combobox")).toHaveValue("4");
    expect(screen.getByRole("link", { name: "Volver al mapa" })).toHaveAttribute("href", "/owner-dashboard?pet=db-4");
    await act(async () => { resolvePets({ data: [...pets, rocky] }); });
    expect(screen.getByRole("option", { name: "Rocky" }).selected).toBe(true);
    expect(screen.queryByText("Home")).not.toBeInTheDocument();
    expect(screen.getByText("Zona segura · 300 m")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Controles del mapa" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver Casa en el mapa" }));
    expect(screen.getByRole("group", { name: "Controles del mapa" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Historial" })).toHaveAttribute("href", "/routes/recent?petId=4");
    expect(axios.get.mock.calls.filter(([url]) => url.includes("/api/geofences/"))).toHaveLength(1);
    expect(axios.get.mock.calls.at(-1)[0]).toMatch(/\/api\/geofences\/4$/);
  });

  test("resolves a map-only pet before requesting its own safe zones", async () => {
    axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith("/api/pets") ? pets
      : url.endsWith("/locations") ? [{ petId: 4, petName: "Rocky", latitude: 6.24, longitude: -75.58 }]
      : [home] }));
    render(<CustomGeofence />);
    expect(await screen.findByRole("button", { name: "Ver Casa en el mapa" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Rocky" }).selected).toBe(true);
    expect(axios.get.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      "/api/pets", "/api/pets/locations", "/api/geofences/4",
    ]);
  });

  test("saves a circle with the linked pet and returns to its list", async () => {
    axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith("/api/pets") ? [...pets, rocky] : [] }));
    useLocation.mockReturnValue({ pathname: "/geofence", state: { petLocation: { petId: "4", latitude: 4.67, longitude: -74.05 } } });
    axios.post.mockResolvedValue({ data: { ...home, name: "Casa abuelos", radiusMeters: 250 } });
    render(<CustomGeofence />);
    await screen.findByText("Rocky aún no tiene zonas seguras.");
    fireEvent.click(screen.getByRole("button", { name: "Nueva geocerca" }));
    expect(screen.getByTestId("zone-map")).toHaveAttribute("data-center", "[4.67,-74.05]");
    fireEvent.change(screen.getByLabelText("Nombre de la zona"), { target: { value: "Casa abuelos" } });
    fireEvent.change(screen.getByLabelText("Radio (metros)"), { target: { value: "250" } });
    clickMap(home.centerLat, home.centerLng);
    fireEvent.click(screen.getByRole("button", { name: "Guardar zona" }));
    expect(await screen.findByRole("button", { name: "Ver Casa abuelos en el mapa" })).toBeInTheDocument();
    expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/api\/geofences\/circle\/4$/),
      { petId: 4, type: "circle", name: "Casa abuelos", radiusMeters: 250, centerLat: home.centerLat, centerLng: home.centerLng },
      expect.anything());
  });

  test("enforces the pet's plan limit and reopens creation after deleting the chosen zone", async () => {
    const saved = [home, { ...home, id: 3, name: "Parque" }, { ...home, id: 4, name: "Trabajo" }];
    axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith("/api/pets") ? [rocky] : saved }));
    axios.delete.mockResolvedValue({ data: null });
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
    try {
      render(<CustomGeofence />);
      fireEvent.click(await screen.findByRole("button", { name: "Ver Parque en el mapa" }));
      expect(screen.getByRole("button", { name: "Nueva geocerca" })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Eliminar zona" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Nueva geocerca" })).toBeEnabled());
      expect(axios.delete).toHaveBeenCalledWith(expect.stringMatching(/\/api\/geofences\/4\/3$/), expect.anything());
      expect(screen.queryByText("Parque")).not.toBeInTheDocument();
      expect(screen.getByText("Trabajo")).toBeInTheDocument();
    } finally {
      confirm.mockRestore();
    }
  });

  test("discards an unfinished zone when browser navigation changes the selected pet", async () => {
    axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith("/api/pets") ? [...pets, rocky] : [] }));
    const { rerender } = render(<CustomGeofence />);
    await screen.findByText("Rocky aún no tiene zonas seguras.");
    fireEvent.click(screen.getByRole("button", { name: "Nueva geocerca" }));
    clickMap(home.centerLat, home.centerLng);
    expect(screen.getByRole("button", { name: "Guardar zona" })).toBeEnabled();
    useSearchParams.mockReturnValue([new URLSearchParams("petId=1"), jest.fn()]);
    rerender(<CustomGeofence />);
    await screen.findByText("Peluche aún no tiene zonas seguras.");
    expect(screen.queryByRole("button", { name: "Guardar zona" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nueva geocerca" }));
    expect(screen.getByRole("button", { name: "Guardar zona" })).toBeDisabled();
  });

  test("opens the demo zone and remembers its switch on this device without sending API requests", async () => {
    useSearchParams.mockReturnValue([new URLSearchParams("petId=mock-3"), jest.fn()]);
    const firstVisit = render(<CustomGeofence />);
    await waitFor(() => expect(screen.getByText("Zona segura · 520 m")).toBeVisible());
    fireEvent.click(screen.getByRole("button", { name: "Ver Zona de demostración en el mapa" }));
    expect(screen.getByRole("group", { name: "Controles del mapa" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver al mapa" })).toHaveAttribute("href", "/owner-dashboard?pet=mock-3");
    expect(screen.queryByRole("button", { name: /Eliminar|Nueva geocerca/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(screen.getByRole("switch")).not.toBeChecked());
    firstVisit.unmount();
    render(<CustomGeofence />);
    expect(await screen.findByRole("switch")).not.toBeChecked();
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(screen.getByRole("switch")).toBeChecked());
    expect(axios.get).not.toHaveBeenCalled();
    expect(axios.put).not.toHaveBeenCalled();
  });
});
