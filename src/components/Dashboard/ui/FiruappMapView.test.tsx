import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import axios from "axios";
import { useMap } from "react-leaflet";
import FiruappMapView, { CenterMap } from "./FiruappMapView.tsx";
import { demoPets, setDemoGeofenceEnabled } from "./dashboardDemoData.ts";

jest.mock("react-leaflet", () => {
  const React = require("react");
  const Container = ({ children }: any) => <div>{children}</div>;
  return {
    useMap: jest.fn(),
    MapContainer: Container,
    Popup: Container,
    Tooltip: Container,
    CircleMarker: Container,
    TileLayer: () => null,
    Circle: ({ children, pathOptions }: any) => <div data-testid="map-geofence" data-style={JSON.stringify(pathOptions)}>{children}</div>,
    Polyline: ({ positions }: any) => <div data-testid="map-route" data-points={JSON.stringify(positions)} />,
    Polygon: ({ children }: any) => <div data-testid="map-geofence">{children}</div>,
    Marker: ({ icon, children, position, eventHandlers }: any) => (
      <div data-testid="map-marker" className={icon.options.className} onClick={eventHandlers.click} data-latitude={position[0]} data-longitude={position[1]}>
        <div dangerouslySetInnerHTML={{ __html: icon.options.html }} />
        {children}
      </div>
    ),
  };
});
jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("../../../services/usePetImage.ts", () => ({
  loadPetImage: () => Promise.resolve(undefined),
}));

const locations = [
  { id: 80133, petId: 1, latitude: 10.973074, longitude: -74.791997 },
  { id: 80134, petId: 4, latitude: 10.624448333333333, longitude: -74.923545 },
];

test("fits both distant pet locations in the viewport", () => {
  const fitBounds = jest.fn();
  (useMap as jest.Mock).mockReturnValue({ fitBounds });
  render(<CenterMap markers={locations} selectionKey="all" />);

  const [bounds, options] = fitBounds.mock.calls[0];
  locations.forEach(({ latitude, longitude }) => {
    expect(bounds.contains([latitude, longitude])).toBe(true);
  });
  expect(options).toEqual({ padding: [80, 80], maxZoom: 14 });
});

test("keeps the default viewport when no locations are available", () => {
  const fitBounds = jest.fn();
  (useMap as jest.Mock).mockReturnValue({ fitBounds });
  render(<CenterMap markers={[]} selectionKey="all" />);
  expect(fitBounds).not.toHaveBeenCalled();
});

test("limits zoom for a single pet and fits again when the selected pets change", () => {
  const fitBounds = jest.fn();
  (useMap as jest.Mock).mockReturnValue({ fitBounds });
  const { rerender } = render(<CenterMap markers={[locations[0]]} selectionKey="pet-1" />);
  expect(fitBounds.mock.calls[0][1].maxZoom).toBe(14);

  rerender(<CenterMap markers={locations} selectionKey="all" />);
  expect(fitBounds).toHaveBeenCalledTimes(2);
  expect(fitBounds.mock.calls[1][0].contains([locations[1].latitude, locations[1].longitude])).toBe(true);
});

test("preserves the viewport across moved, reordered, and temporarily empty location refreshes", () => {
  const fitBounds = jest.fn();
  (useMap as jest.Mock).mockReturnValue({ fitBounds });
  const { rerender } = render(<CenterMap markers={locations} selectionKey="all" />);

  const refreshed = locations.map((location) => ({
    ...location,
    id: location.id + 100,
    latitude: location.latitude + 0.01,
  })).reverse();
  rerender(<CenterMap markers={refreshed} selectionKey="all" />);
  rerender(<CenterMap markers={[]} selectionKey="all" />);
  rerender(<CenterMap markers={refreshed} selectionKey="all" />);

  expect(fitBounds).toHaveBeenCalledTimes(1);
});

test("waits for location data before fitting a new selection", () => {
  const fitBounds = jest.fn();
  (useMap as jest.Mock).mockReturnValue({ fitBounds });
  const { rerender } = render(<CenterMap markers={[]} selectionKey="all" />);
  rerender(<CenterMap markers={locations} selectionKey="all" />);
  expect(fitBounds).toHaveBeenCalledTimes(1);

  rerender(<CenterMap markers={[]} selectionKey="pet-4" />);
  expect(fitBounds).toHaveBeenCalledTimes(1);
  rerender(<CenterMap markers={[locations[1]]} selectionKey="pet-4" />);
  expect(fitBounds).toHaveBeenCalledTimes(2);
});

test("waits for the tapped pet's coordinates when other markers are already visible", () => {
  const map = { fitBounds: jest.fn(), getZoom: () => 14, getMaxZoom: () => 19, flyTo: jest.fn() };
  (useMap as jest.Mock).mockReturnValue(map);
  const props = { selectedPetId: "db-4", selectionKey: "focus-4", focusOnPetTap: true };
  const { rerender } = render(<CenterMap {...props} markers={[locations[0]]} />);
  expect(map.fitBounds).not.toHaveBeenCalled();
  expect(map.flyTo).not.toHaveBeenCalled();

  rerender(<CenterMap {...props} markers={locations} />);
  expect(map.flyTo).toHaveBeenCalledWith([locations[1].latitude, locations[1].longitude], 15, expect.anything());
});

describe("GPS connectivity on the map", () => {
  const pets = [
    { id: "db-1", apiId: "1", name: "Peluche", status: "active" as const },
    { id: "db-4", apiId: "4", name: "Rocky", status: "active" as const },
  ];
  const reports = [
    { ...locations[0], petName: "Peluche", timestamp: "2026-10-06T15:03:00.400963" },
    { ...locations[1], petName: "Rocky", timestamp: "2026-11-01T16:26:34" },
  ];
  const markerFor = (name: string) => screen.getAllByTestId("map-marker").find(
    (marker) => within(marker).queryByText(name, { selector: ".firu-pet-label strong" })
  )!;

  beforeEach(() => {
    jest.useFakeTimers("modern");
    jest.setSystemTime(new Date(2026, 10, 1, 16, 28));
    (useMap as jest.Mock).mockReturnValue({ fitBounds: jest.fn() });
    (axios.get as jest.Mock).mockImplementation((url: string) => Promise.resolve({
      data: url.endsWith("/api/pets/locations") ? reports : [],
    }));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("refreshes all fences with one request per interval, independent of GPS and battery changes", async () => {
    const zones = () => (axios.get as jest.Mock).mock.calls.filter(([url]) => url.includes("/geofences/"));
    const { rerender, unmount } = render(<FiruappMapView pets={pets} />);
    await screen.findByText("1 pets online");
    expect(zones()).toHaveLength(1);
    expect(zones()[0][0]).toMatch(/\/api\/geofences\/dashboard$/);
    const { timeout, signal } = zones()[0][1];
    expect(timeout).toBe(15000);
    rerender(<FiruappMapView pets={pets.map(p => ({ ...p, battery: 30 }))} />);
    expect(zones()).toHaveLength(1);
    await act(async () => { jest.advanceTimersByTime(30000); });
    expect(zones()).toHaveLength(2);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  test("joins an early batch to pets by ID and filters it locally without refetching", async () => {
    const disk = { id: 1, petId: 1, type: "CIRCLE", centerLat: 10.97, centerLng: -74.79, radiusMeters: 200 };
    const polygon = { id: 2, petId: 4, type: "POLYGON", coordinates: [
      [-74.92, 10.62], [-74.93, 10.63], [-74.92, 10.64], [-74.92, 10.62],
    ] };
    (axios.get as jest.Mock).mockImplementation(async (url: string) => ({
      data: url.endsWith("/locations") ? reports : [
        disk, polygon, { ...disk, petId: 8 }, { ...disk, petId: 99 },
        { ...disk, id: 3, enabled: false }, { ...disk, petId: undefined },
      ],
    }));
    const shared = { ...pets[0], id: "db-8", apiId: "8", name: "Nube", canManage: false };
    const count = jest.fn();
    const { rerender } = render(<FiruappMapView pets={[]} onVisibleZoneCountChange={count} />);
    await act(() => Promise.resolve());
    expect(screen.queryByTestId("map-geofence")).toBeNull();
    await act(async () => { rerender(<FiruappMapView pets={[...pets, shared]} onVisibleZoneCountChange={count} />); });
    expect(count).toHaveBeenLastCalledWith(2);
    const zones = screen.getAllByTestId("map-geofence");
    expect(zones).toHaveLength(2);
    expect(zones[0]).toHaveTextContent("Peluche");
    expect(zones[1]).toHaveTextContent("Rocky");
    await act(async () => {
      rerender(<FiruappMapView pets={[{ ...pets[1], name: "Rocco" }]} onVisibleZoneCountChange={count} />);
    });
    expect(count).toHaveBeenLastCalledWith(1);
    expect(screen.getByTestId("map-geofence")).toHaveTextContent("Rocco");
    const requests = (axios.get as jest.Mock).mock.calls.filter(([url]) => url.includes("/geofences/"));
    expect(requests).toHaveLength(1);
    expect(requests[0][0]).toMatch(/geofences\/dashboard$/);
  });

  test("does not overlap batches or apply a deferred response after the layer is hidden", async () => {
    let finish!: (value: unknown) => void;
    const pending = new Promise(resolve => { finish = resolve; });
    (axios.get as jest.Mock).mockImplementation((url: string) =>
      url.endsWith("/locations") ? Promise.resolve({ data: reports }) : pending);
    const zones = () => (axios.get as jest.Mock).mock.calls.filter(([url]) => url.includes("/geofences/"));
    const { rerender } = render(<FiruappMapView pets={pets} />);
    await screen.findByText("1 pets online");
    await act(async () => { jest.advanceTimersByTime(60000); });
    expect(zones()).toHaveLength(1);
    rerender(<FiruappMapView pets={pets} showGeofences={false} />);
    expect(zones()[0][1].signal.aborted).toBe(true);
    await act(async () => {
      finish({ data: [{ petId: 1, type: "circle", center: reports[0], radius: 100 }] });
      jest.advanceTimersByTime(30000);
    });
    expect(zones()).toHaveLength(1);
    expect(screen.queryByTestId("map-geofence")).toBeNull();
  });

  test("a denied refresh removes all zones without starting individual requests", async () => {
    let allowed = true;
    (axios.get as jest.Mock).mockImplementation(async (url: string) => {
      if (url.endsWith("/locations")) return { data: reports };
      if (!allowed) throw Object.assign(new Error("forbidden"), { response: { status: 403 } });
      return { data: [{ petId: 4, type: "circle", center: reports[1], radius: 80 }] };
    });
    render(<FiruappMapView pets={pets} />);
    expect(await screen.findByTestId("map-geofence")).toHaveTextContent("Rocky");
    allowed = false;
    await act(async () => { jest.advanceTimersByTime(30000); });
    expect(screen.queryByTestId("map-geofence")).toBeNull();
    expect((axios.get as jest.Mock).mock.calls.some(([url]) => /geofences\/\d+$/.test(url))).toBe(false);
  });

  test("discards cached fixes when access to the location feed is denied", async () => {
    render(<FiruappMapView pets={pets} />);
    await screen.findByText("1 pets online");
    expect(screen.getAllByTestId("map-marker")).toHaveLength(2);
    (axios.get as jest.Mock).mockRejectedValue({ response: { status: 403 } });
    await act(async () => { jest.advanceTimersByTime(30000); });
    expect(screen.queryByTestId("map-marker")).toBeNull();
  });

  test("a mobile marker selects its pet without a Leaflet popup and focuses its coordinates on each tap", async () => {
    const map = { fitBounds: jest.fn(), getZoom: jest.fn(() => 12), getMaxZoom: () => 19, flyTo: jest.fn() };
    (useMap as jest.Mock).mockReturnValue(map);
    const onSelectPet = jest.fn();
    const { rerender } = render(<FiruappMapView pets={pets} onSelectPet={onSelectPet} />);
    await screen.findByText("1 pets online");
    expect(within(markerFor("Rocky")).getByText(/Last seen:/)).toBeInTheDocument();

    const mobileMap = (selectedPetId?: string, mapFocusKey = 0) => (
      <FiruappMapView pets={pets} onSelectPet={onSelectPet} focusOnPetTap selectedPetId={selectedPetId} mapFocusKey={mapFocusKey} />
    );
    rerender(mobileMap());
    fireEvent.click(markerFor("Rocky"));
    expect(onSelectPet).toHaveBeenCalledWith("db-4");
    expect(within(markerFor("Rocky")).queryByText(/Last seen:/)).toBeNull();

    const position = [reports[1].latitude, reports[1].longitude];
    rerender(mobileMap("db-4", 1));
    expect(map.flyTo).toHaveBeenLastCalledWith(position, 15, expect.anything());
    map.getZoom.mockReturnValue(15);
    rerender(mobileMap("db-4", 2));
    expect(map.flyTo).toHaveBeenLastCalledWith(position, 16, expect.anything());
    map.getZoom.mockReturnValue(19);
    rerender(mobileMap("db-4", 3));
    expect(map.flyTo).toHaveBeenLastCalledWith(position, 19, expect.anything());
  });

  test("opens a single-pet map from the overview while the dashboard keeps receiving all positions", async () => {
    const onLocationsChange = jest.fn();
    (useMap as jest.Mock).mockReturnValue({ fitBounds: jest.fn(), flyTo: jest.fn(), getZoom: () => 14 });
    const route = [{ ...reports[1], latitude: 10.62 }, reports[1]];
    (axios.get as jest.Mock).mockImplementation((url: string) => {
      if (url.endsWith("/locations")) return Promise.resolve({ data: reports });
      if (url.endsWith("/4/route")) return Promise.resolve({ data: route });
      return Promise.resolve({ data: [{ type: "circle", center: reports[1], radius: 100 }] });
    });

    const withoutLocation = { id: "db-77", apiId: "77", name: "Maya", status: "active" as const };
    const props = { pets: [...pets, withoutLocation], onLocationsChange };
    const { rerender } = render(<FiruappMapView {...props} compactControls />);
    await act(() => Promise.resolve());
    expect(onLocationsChange.mock.calls.at(-1)[0]).toHaveLength(2);
    expect(screen.getAllByTestId("map-marker")).toHaveLength(2);
    expect(within(screen.getByRole("group", { name: "Controles del mapa" })).getAllByRole("button")).toHaveLength(3);
    (axios.get as jest.Mock).mockClear();

    await act(async () => { rerender(<FiruappMapView {...props} petDetail selectedPetId="db-4" />); });
    const trail = await screen.findByTestId("map-route");
    expect(JSON.parse(trail.getAttribute("data-points")!)).toEqual(route.map(p => [p.latitude, p.longitude]));
    expect(screen.getByTestId("map-marker")).toHaveAttribute("data-latitude", String(reports[1].latitude));
    expect(screen.getByTestId("map-geofence")).toBeInTheDocument();
    expect(screen.queryByText("All pets")).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Controles del mapa" })).getAllByRole("button")).toHaveLength(3);
    expect((axios.get as jest.Mock).mock.calls.some(([url]) => /geofences\/1$/.test(url))).toBe(false);

    await act(async () => {
      rerender(<FiruappMapView {...props} petDetail selectedPetId="db-77" />);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Sin ubicación GPS disponible");
    expect(screen.queryByTestId("map-route")).not.toBeInTheDocument();
    expect(screen.queryByTestId("map-marker")).not.toBeInTheDocument();
  });

  test("matches mobile photo pins and named fences to the latest fix, and loads a route only on request", async () => {
    const map = { fitBounds: jest.fn(), getSize: () => ({ x: 390, y: 560 }) };
    (useMap as jest.Mock).mockReturnValue(map);
    const onSelectPet = jest.fn();
    const onMapStyleChange = jest.fn();
    const trackedPets = [
      { ...pets[0], imageUrl: "/peluche.jpg" },
      { ...pets[1], zoneStatus: "outside" as const, imageUrl: "/rocky.jpg" },
    ];
    (axios.get as jest.Mock).mockImplementation((url: string) => {
      if (url.endsWith("/locations")) return Promise.resolve({ data: [...reports, { ...reports[1], id: 9, timestamp: "2025-01-01" }] });
      if (url.endsWith("/route")) return Promise.resolve({ data: [] });
      return Promise.resolve({ data: [{ name: "Casa", type: "circle", center: reports[1], radiusMeters: 310 }] });
    });
    const props = { pets: trackedPets, mobileTracking: true, onSelectPet, onMapStyleChange };
    const { rerender } = render(<FiruappMapView {...props} />);
    await act(() => Promise.resolve());
    const markers = screen.getAllByTestId("map-marker");
    expect(markers).toHaveLength(2);
    expect(markers[0]).toHaveClass("firu-photo-pin-offline");
    expect(markers[1]).toHaveClass("firu-photo-pin-outside");
    expect(markers[1].querySelector("img")).toHaveAttribute("src", "/rocky.jpg");
    fireEvent.click(markers[1]);
    expect(onSelectPet).toHaveBeenCalledWith("db-4");

    await act(async () => { rerender(<FiruappMapView {...props} petDetail selectedPetId="db-4" />); });
    expect(await screen.findByText("Casa")).toBeInTheDocument();
    expect(screen.getByTestId("map-geofence")).toHaveAttribute("data-style", expect.stringContaining('"dashArray":"6 6"'));
    const buttons = within(screen.getByRole("group", { name: "Controles del mapa" })).getAllByRole("button");
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);
    expect(onMapStyleChange).toHaveBeenCalledWith("natural");
    map.fitBounds.mockClear();
    fireEvent.click(buttons[1]);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect((axios.get as jest.Mock).mock.calls.some(([url]) => url.endsWith("/route"))).toBe(false);

    rerender(<FiruappMapView {...props} petDetail selectedPetId="db-4" showTrail />);
    expect(await screen.findByText("Aún no hay suficientes posiciones para mostrar el recorrido.")).toBeInTheDocument();
  });

  test("retains old positions but excludes them from the online count", async () => {
    render(<FiruappMapView pets={pets} />);
    await screen.findByText("1 pets online");

    expect(screen.getAllByTestId("map-marker")).toHaveLength(2);
    expect(within(markerFor("Peluche")).getByText("Offline")).toBeInTheDocument();
    expect(within(markerFor("Rocky")).getByText("Online")).toBeInTheDocument();
  });

  test("refreshes marker positions and dashboard data without changing the viewport", async () => {
    const onLocationsChange = jest.fn();
    const { rerender } = render(<FiruappMapView pets={pets} onLocationsChange={onLocationsChange} />);
    await screen.findByText("1 pets online");
    const map = (useMap as jest.Mock).mock.results[0].value;
    expect(map.fitBounds).toHaveBeenCalledTimes(1);

    const refreshedReports = reports.map((report) => ({
      ...report,
      id: report.id + 100,
      latitude: report.latitude + 0.01,
      longitude: report.longitude - 0.01,
      timestamp: new Date().toISOString(),
    }));
    (axios.get as jest.Mock).mockImplementation((url: string) => Promise.resolve({
      data: url.endsWith("/api/pets/locations") ? refreshedReports : [],
    }));
    await act(async () => {
      jest.advanceTimersByTime(30000);
    });

    expect(markerFor("Rocky")).toHaveAttribute("data-latitude", String(refreshedReports[1].latitude));
    expect(markerFor("Rocky")).toHaveAttribute("data-longitude", String(refreshedReports[1].longitude));
    expect(onLocationsChange).toHaveBeenLastCalledWith(expect.arrayContaining([
      expect.objectContaining(refreshedReports[1]),
    ]));
    expect(map.fitBounds).toHaveBeenCalledTimes(1);

    // A parent re-render with updated pet metadata must also preserve the viewport.
    rerender(<FiruappMapView pets={pets.map((pet) => ({ ...pet, battery: 50 }))} onLocationsChange={onLocationsChange} />);
    // Settle asynchronous geofence and image requests triggered by the new props.
    await act(() => Promise.resolve());
    expect(map.fitBounds).toHaveBeenCalledTimes(1);

    // Deliberately narrowing the visible pets still fits the resulting selection.
    rerender(<FiruappMapView pets={[pets[1]]} onLocationsChange={onLocationsChange} />);
    await act(() => Promise.resolve());
    expect(map.fitBounds).toHaveBeenCalledTimes(2);
  });

  test("expires online indicators even when location requests stop responding", async () => {
    render(<FiruappMapView pets={pets} />);
    await screen.findByText("1 pets online");
    (axios.get as jest.Mock).mockImplementation(() => new Promise(() => {}));

    await act(async () => {
      jest.advanceTimersByTime(4 * 60 * 1000);
    });

    expect(screen.getByText("0 pets online")).toBeInTheDocument();
    expect(within(markerFor("Rocky")).getByText("Offline")).toBeInTheDocument();
    expect(screen.getAllByTestId("map-marker")).toHaveLength(2);
  });

  test("a lost pet can still have a recent GPS report", async () => {
    render(<FiruappMapView pets={[pets[0], { ...pets[1], status: "lost" }]} />);
    await screen.findByText("1 pets online");

    expect(within(markerFor("Rocky")).getByText("Lost · Online")).toBeInTheDocument();
  });

  test("a shared pet that can be selected for a walk does not preload zones without an authorized location", async () => {
    const shared = { ...pets[0], id: "db-8", apiId: "8", name: "Nube", canManage: false };
    render(<FiruappMapView pets={[...pets, shared]} />);
    await screen.findByText("1 pets online");
    expect((axios.get as jest.Mock).mock.calls.some(([url]) => url.endsWith("/geofences/8"))).toBe(false);
  });

  test("demo mode adds markers, safe zones, and detail data without removing real locations", async () => {
    const onLocationsChange = jest.fn();
    const { rerender } = render(<FiruappMapView pets={pets} onLocationsChange={onLocationsChange} />);
    await screen.findByText("1 pets online");

    await act(async () => {
      rerender(<FiruappMapView pets={[...pets, ...demoPets]} petDataMode="mixed" onLocationsChange={onLocationsChange} />);
    });
    await screen.findByText("3 pets online");
    expect(screen.getAllByTestId("map-marker")).toHaveLength(4);
    expect(screen.getAllByTestId("map-geofence")).toHaveLength(2);
    expect(onLocationsChange).toHaveBeenLastCalledWith(expect.arrayContaining([
      expect.objectContaining({ petId: "mock-2", city: "Medellín", batteryPercent: 82 }),
      expect.objectContaining({ petId: "mock-3", city: "Medellín", batteryPercent: 18 }),
      expect.objectContaining({ petId: 1 }),
      expect.objectContaining({ petId: 4 }),
    ]));
    expect((axios.get as jest.Mock).mock.calls.some(([url]) => url.includes("/mock-"))).toBe(false);

    await act(async () => {
      rerender(<FiruappMapView pets={pets} petDataMode="database" onLocationsChange={onLocationsChange} />);
    });
    await screen.findByText("1 pets online");
    expect(screen.getAllByTestId("map-marker")).toHaveLength(2);
    expect(screen.queryByTestId("map-geofence")).not.toBeInTheDocument();
    expect(onLocationsChange).toHaveBeenLastCalledWith(expect.arrayContaining([
      expect.objectContaining({ petId: 1 }), expect.objectContaining({ petId: 4 }),
    ]));
    expect(onLocationsChange.mock.calls.at(-1)[0]).toHaveLength(2);
  });

  test("restores each demo zone's saved switch when reopening the map", async () => {
    const open = () => render(<FiruappMapView pets={demoPets} petDataMode="mock" />);
    try {
      setDemoGeofenceEnabled("mock-2", false);
      const { unmount } = open();
      await act(() => Promise.resolve());
      expect(await screen.findAllByTestId("map-geofence")).toHaveLength(1);
      expect(screen.getAllByTestId("map-marker")).toHaveLength(2);
      unmount();
      setDemoGeofenceEnabled("mock-2", true);
      await act(async () => { open(); });
      expect(await screen.findAllByTestId("map-geofence")).toHaveLength(2);
      expect((axios.get as jest.Mock).mock.calls.some(([url]) => url.includes("/mock-"))).toBe(false);
    } finally {
      setDemoGeofenceEnabled("mock-2", true);
    }
  });

  test("draws active and legacy saved zones but leaves disabled zones off the tracking map", async () => {
    (useMap as jest.Mock).mockReturnValue({ fitBounds: jest.fn(), getSize: () => ({ x: 390, y: 560 }) });
    const pet = pets[0];
    const circle = { type: "circle", center: reports[0], radiusMeters: 200, petId: pet.apiId };
    const zones = [
      { ...circle, id: 1, name: "Casa", enabled: true },
      { ...circle, id: 2, name: "Parque", enabled: false },
      { ...circle, id: 3, name: "Guardería" },
      { id: 4, name: "Jardín", type: "polygon", enabled: false, petId: pet.apiId,
        coordinates: [[-74.79, 10.97], [-74.8, 10.98], [-74.81, 10.96]] },
    ];
    (axios.get as jest.Mock).mockImplementation(async (url: string) => ({
      data: url.endsWith("/locations") ? reports : zones,
    }));
    render(<FiruappMapView pets={[pet]} mobileTracking />);
    expect(await screen.findByText("Casa")).toBeInTheDocument();
    expect(screen.getByText("Guardería")).toBeInTheDocument();
    expect(screen.queryByText("Parque")).not.toBeInTheDocument();
    expect(screen.queryByText("Jardín")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("map-geofence")).toHaveLength(2);
    expect(screen.getByTestId("map-marker")).toBeInTheDocument();
  });

  test("hides and restores saved geofences while keeping pet markers visible", async () => {
    (axios.get as jest.Mock).mockImplementation((url: string) => Promise.resolve({
      data: url.endsWith("/api/pets/locations") ? reports : [
        { id: 1, petId: 1, type: "CIRCLE", centerLat: 10.97, centerLng: -74.79, radiusMeters: 200 },
        { id: 2, petId: 4, type: "CIRCLE", centerLat: 10.62, centerLng: -74.92, radiusMeters: 95 },
      ],
    }));
    const onShowGeofencesChange = jest.fn();
    const { rerender } = render(<FiruappMapView pets={pets} showGeofences onShowGeofencesChange={onShowGeofencesChange} />);
    expect(await screen.findAllByTestId("map-geofence")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Toggle geofences" }));
    expect(onShowGeofencesChange).toHaveBeenCalledWith(false);
    await act(async () => {
      rerender(<FiruappMapView pets={pets} showGeofences={false} onShowGeofencesChange={onShowGeofencesChange} />);
    });
    expect(screen.queryByTestId("map-geofence")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("map-marker")).toHaveLength(2);

    await act(async () => {
      rerender(<FiruappMapView pets={pets} showGeofences onShowGeofencesChange={onShowGeofencesChange} />);
    });
    expect(screen.getAllByTestId("map-geofence")).toHaveLength(2);
  });

  test("keeps the map's layer button in sync with the selected map style", async () => {
    const onMapStyleChange = jest.fn();
    const { rerender } = render(<FiruappMapView pets={pets} mapStyle="clean" onMapStyleChange={onMapStyleChange} />);
    await screen.findByText("1 pets online");
    const layerButton = screen.getByRole("button", { name: "Cambiar capa del mapa" });
    expect(layerButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(layerButton);
    expect(onMapStyleChange).toHaveBeenCalledWith("natural");
    await act(async () => {
      rerender(<FiruappMapView pets={pets} mapStyle="natural" onMapStyleChange={onMapStyleChange} />);
    });
    expect(layerButton).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(layerButton);
    expect(onMapStyleChange).toHaveBeenLastCalledWith("clean");
  });
});
