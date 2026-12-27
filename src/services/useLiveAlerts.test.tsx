import React from "react";
import axios from "axios";
import { fetchCurrentUser } from "./currentUser.ts";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  formatAlertDateTime,
  normalizeLiveAlert,
  useLiveAlerts,
} from "./useLiveAlerts";

let mockClientOptions: any;
let mockDestination: string | undefined;
const mockDeactivate = jest.fn();
let mockSubscriptionCallback: ((event: { body: string }) => void) | undefined;

jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("sockjs-client", () => jest.fn(() => ({})));
jest.mock("@stomp/stompjs", () => ({
  Client: class {
    constructor(options: any) {
      mockClientOptions = options;
    }

    activate() {
      mockClientOptions?.onConnect?.();
    }

    subscribe(destination: string, callback: (event: { body: string }) => void) {
      mockDestination = destination;
      mockSubscriptionCallback = callback;
      return { unsubscribe: jest.fn() };
    }

    deactivate() { mockDeactivate(); }
  },
}));

const tokenFor = (claims: Record<string, unknown>) => {
  const payload = window.btoa(JSON.stringify(claims));
  return `header.${payload}.signature`;
};

function AlertProbe() {
  const { alerts, dismissAlert } = useLiveAlerts();
  return (
    <div>
      <div data-testid="messages">{alerts.map((alert) => <span key={alert.id}>{alert.message}</span>)}</div>
      <button type="button" onClick={() => alerts[0] && dismissAlert(alerts[0].id)}>Dismiss first</button>
    </div>
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  mockClientOptions = undefined;
  mockSubscriptionCallback = undefined;
  mockDestination = undefined;
  mockDeactivate.mockClear();
  (axios.get as jest.Mock).mockReset();
});

test("adds the event date directly to geofence alert messages", () => {
  const occurredAt = new Date("2026-11-05T15:30:00.000Z");
  const alert = normalizeLiveAlert({
    id: "geo-1",
    ownerId: 42,
    type: "GEOFENCE_EXIT",
    message: "Rocky left the safe zone",
    timestamp: occurredAt.toISOString(),
  }, occurredAt);

  expect(alert.type).toBe("geofence");
  expect(alert.message).toContain(formatAlertDateTime(occurredAt));
  expect(alert.receivedAt).toBe(formatAlertDateTime(occurredAt));
});

test("only subscribes to the authenticated owner's channel and dismisses alerts", async () => {
  localStorage.setItem("token", tokenFor({ id: 42, role: "USER" }));
  render(<AlertProbe />);
  await act(async () => Promise.resolve());

  expect(mockClientOptions).toBeDefined();
  expect(mockDestination).toBe("/topic/alerts/42");
  expect(axios.get).not.toHaveBeenCalled();
  expect(mockSubscriptionCallback).toBeDefined();

  act(() => {
    mockSubscriptionCallback?.({
      body: JSON.stringify({ id: "other", ownerId: 7, message: "Other owner left a geofence", type: "GEOFENCE_EXIT" }),
    });
    mockSubscriptionCallback?.({
      body: JSON.stringify({ id: "mine", ownerId: 42, message: "Rocky left a geofence", type: "GEOFENCE_EXIT" }),
    });
  });

  expect(screen.getByTestId("messages")).toHaveTextContent("Rocky left a geofence");
  expect(screen.getByTestId("messages")).not.toHaveTextContent("Other owner");

  fireEvent.click(screen.getByRole("button", { name: "Dismiss first" }));
  expect(screen.getByTestId("messages")).not.toHaveTextContent("Rocky left a geofence");
  expect(JSON.parse(sessionStorage.getItem("firuapp-alerts:42") || "[]")).toHaveLength(0);
});

test.each(["owner@example.test", "demo"])("uses the shared /api/me profile for %s and resubscribes after reconnect", async sub => {
  const token = tokenFor({ sub });
  localStorage.setItem("token", token);
  (axios.get as jest.Mock).mockResolvedValue({ data: { id: 42 } });
  const profile = fetchCurrentUser();
  render(<AlertProbe />);
  expect(mockClientOptions).toBeUndefined();
  await waitFor(() => expect(mockDestination).toBe("/topic/alerts/42"));
  await expect(profile).resolves.toMatchObject({ id: 42 });
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/api\/me$/), expect.objectContaining({
    headers: { Authorization: `Bearer ${token}` },
  }));
  expect(mockClientOptions.connectHeaders.Authorization).toBe(`Bearer ${token}`);
  act(() => {
    mockSubscriptionCallback?.({ body: "Luna salió del parque" });
    mockDestination = undefined;
    mockClientOptions.onWebSocketClose();
    mockClientOptions.onConnect();
  });
  expect(mockDestination).toBe("/topic/alerts/42");
  expect(screen.getByText("Luna salió del parque")).toBeInTheDocument();
  expect(sessionStorage.getItem(`firuapp-alerts:${sub}`)).toBeNull();
});

test("does not subscribe to an email or use an old profile after a session change", async () => {
  let resolve: (value: unknown) => void;
  (axios.get as jest.Mock).mockReturnValue(new Promise(done => { resolve = done; }));
  localStorage.setItem("token", tokenFor({ sub: "old@example.test" }));
  render(<AlertProbe />);
  act(() => {
    localStorage.setItem("token", tokenFor({ id: 7 }));
    window.dispatchEvent(new Event("storage"));
  });
  await act(async () => { resolve({ data: { id: 42 } }); });
  expect(mockDestination).toBe("/topic/alerts/7");
  const previous = mockSubscriptionCallback;
  act(() => {
    localStorage.removeItem("token");
    window.dispatchEvent(new Event("storage"));
  });
  expect(mockDeactivate).toHaveBeenCalledTimes(1);
  act(() => previous?.({ body: "stale" }));
  expect(screen.getByTestId("messages")).toBeEmptyDOMElement();
  expect(sessionStorage.getItem("firuapp-alerts:7")).toBe("[]");
});

test.each([401, 403])("does not retry or subscribe if the profile returns %i", async status => {
  jest.useFakeTimers();
  try {
    localStorage.setItem("token", tokenFor({ sub: "demo" }));
    (axios.get as jest.Mock).mockRejectedValue({ response: { status } });
    render(<AlertProbe />);
    await act(async () => Promise.resolve());
    await act(async () => { jest.advanceTimersByTime(10000); });
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(mockClientOptions).toBeUndefined();
  } finally {
    jest.useRealTimers();
  }
});

test("retries a transient profile error without subscribing to a username", async () => {
  jest.useFakeTimers();
  try {
    localStorage.setItem("token", tokenFor({ sub: "demo" }));
    (axios.get as jest.Mock)
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockResolvedValueOnce({ data: { id: 42 } });
    render(<AlertProbe />);
    await act(async () => Promise.resolve());
    expect(mockClientOptions).toBeUndefined();
    await act(async () => { jest.advanceTimersByTime(10000); });
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(mockDestination).toBe("/topic/alerts/42");
  } finally {
    jest.useRealTimers();
  }
});

test.each([0, -1, 1.5, "demo"])("rejects an invalid profile ID %s", async id => {
  localStorage.setItem("token", tokenFor({ sub: "demo" }));
  (axios.get as jest.Mock).mockResolvedValue({ data: { id } });
  render(<AlertProbe />);
  await act(async () => Promise.resolve());
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(mockClientOptions).toBeUndefined();
});

test.each([null, "invalid", tokenFor({ sub: " " })])("does not load or subscribe without an identity (%#)", async token => {
  if (token) localStorage.setItem("token", token);
  render(<AlertProbe />);
  await act(async () => Promise.resolve());

  expect(axios.get).not.toHaveBeenCalled();
  expect(mockClientOptions).toBeUndefined();
  expect(screen.getByTestId("messages")).toBeEmptyDOMElement();
});

test("retains alert map coordinates, the reported zone and recovery state without assuming a missing fix", () => {
  const exit = normalizeLiveAlert({
    type: "GEOFENCE_EXIT", petId: 17, petName: "Rocky", message: "Rocky salió de casa",
    location: { lat: 6.24, lng: -75.58 },
    geofence: { center: { latitude: 6.23, longitude: -75.58 }, radiusMeters: 300 },
  });
  expect(exit).toMatchObject({
    title: "Rocky salió de casa", petId: "17", resolved: false,
    position: [6.24, -75.58], zone: { center: [6.23, -75.58], radiusMeters: 300 },
  });
  expect(normalizeLiveAlert({ type: "GPS_RECONNECTED", latitude: null, longitude: null })).toMatchObject({
    resolved: true, position: undefined,
  });
  expect(normalizeLiveAlert({ status: "RESOLVED", batteryPercent: 0 })).toMatchObject({ resolved: true, batteryPercent: 0 });
});
