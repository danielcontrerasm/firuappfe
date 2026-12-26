import axios from "axios";
import { buildApiUrl } from "../config/runtime";
import {
  readDashboardPets, readDashboardPoints, readDashboardZones, startDesktopDashboard,
} from "./dashboardStartup.ts";

jest.mock("axios", () => ({ get: jest.fn() }));
const get = axios.get as jest.Mock;
const previousMedia = window.matchMedia;
const locations = buildApiUrl("/api/pets/locations");

beforeEach(() => {
  jest.useFakeTimers();
  window.history.replaceState({}, "", "/owner-dashboard");
  window.matchMedia = jest.fn().mockReturnValue({ matches: true });
  localStorage.setItem("token", "first");
  get.mockReset().mockResolvedValue({ data: [] });
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  window.history.replaceState({}, "", "/");
  window.matchMedia = previousMedia;
  localStorage.removeItem("token");
});

test("desktop requests start together, are consumed once and never replace later polls", async () => {
  startDesktopDashboard();
  expect(get).toHaveBeenCalledTimes(3);
  const { signal } = new AbortController();
  const read = () => Promise.all([readDashboardPets(signal), readDashboardPoints(locations, signal), readDashboardZones(signal)]);
  await read();
  expect(get).toHaveBeenCalledTimes(3);
  await read();
  expect(get).toHaveBeenCalledTimes(6);
});

test("changing session discards even an already resolved dashboard response", async () => {
  get.mockResolvedValueOnce({ data: [{ id: 2, name: "private", canManage: true }] });
  startDesktopDashboard();
  await Promise.resolve();
  localStorage.setItem("token", "second");
  const { signal } = new AbortController();
  expect(await readDashboardPets(signal)).toEqual([]);
  await readDashboardZones(signal);
  await readDashboardPoints(locations, signal);
  expect(get).toHaveBeenCalledTimes(6);
  get.mock.calls.slice(3).forEach(([, options]) => expect(options.headers.Authorization).toBe("Bearer second"));
});

test("unused requests expire and a mounted map can cancel its own request", async () => {
  startDesktopDashboard();
  const controller = new AbortController();
  const zones = readDashboardZones(controller.signal);
  controller.abort();
  expect(get.mock.calls[2][1].signal.aborted).toBe(true);
  await zones;
  jest.advanceTimersByTime(5000);
  expect(get.mock.calls[0][1].signal.aborted).toBe(true);
  await readDashboardPets(new AbortController().signal);
  expect(get).toHaveBeenCalledTimes(4);
});

test("an early failure reaches the reader and the next request can retry", async () => {
  get.mockRejectedValueOnce(new Error("offline"));
  startDesktopDashboard();
  const { signal } = new AbortController();
  await expect(readDashboardPets(signal)).rejects.toThrow("offline");
  expect(await readDashboardPets(signal)).toEqual([]);
});

test("skips unrelated pages, walks, mobile viewports, and anonymous sessions", () => {
  for (const url of ["/pets", "/owner-dashboard?walk=1", "/owner-dashboard?view=route"]) {
    window.history.replaceState({}, "", url);
    startDesktopDashboard();
  }
  window.history.replaceState({}, "", "/owner-dashboard");
  (window.matchMedia as jest.Mock).mockReturnValueOnce({ matches: false });
  startDesktopDashboard();
  localStorage.removeItem("token");
  startDesktopDashboard();
  expect(get).not.toHaveBeenCalled();
});
