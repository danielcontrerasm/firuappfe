import axios from "axios";
import { buildApiUrl } from "../config/runtime";
import { fetchMapPoints, fetchPetList } from "./petLists.ts";

jest.mock("axios", () => ({ get: jest.fn() }));
const get = axios.get as jest.Mock;
const signal = new AbortController().signal;
const locations = buildApiUrl("/api/pets/locations");

beforeEach(() => {
  localStorage.setItem("token", "current-user");
  get.mockReset();
});
afterEach(() => localStorage.removeItem("token"));

test.each(["dashboard", "directory"] as const)("loads the %s projection without a second list request", async context => {
  const pets = [{ id: 1, name: "Sol", canManage: false, imageUrl: null }];
  get.mockResolvedValue({ data: { content: pets } });
  expect(await fetchPetList(context, signal)).toEqual(pets);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith(buildApiUrl("/api/pets"), expect.objectContaining({
    signal, params: { view: "compact", context }, headers: { Authorization: "Bearer current-user" },
  }));
});

test("retries only the legacy card and excludes records that still lack ownership", async () => {
  const card = { id: 1, name: "Sol", statusLabel: "Live" };
  const full = { ...card, age: 5, ownerId: 7 };
  get.mockResolvedValueOnce({ data: [card] }).mockResolvedValueOnce({ data: [full, { id: 2, ownerId: null }] });
  expect(await fetchPetList("directory", signal)).toEqual([full]);
  expect(get).toHaveBeenCalledTimes(2);
  expect(get.mock.calls[1][1].params).toBeUndefined();
});

test("an empty or denied list never triggers a full list request", async () => {
  get.mockResolvedValueOnce({ data: [] }).mockRejectedValueOnce({ response: { status: 403 } });
  expect(await fetchPetList("dashboard", signal)).toEqual([]);
  await expect(fetchPetList("dashboard", signal)).rejects.toMatchObject({ response: { status: 403 } });
  expect(get).toHaveBeenCalledTimes(2);
});

test("preserves addresses on older servers and accepts explicit nulls in the new map", async () => {
  const point = { petId: 2, batteryVoltage: null, batteryPercent: 0 };
  const labeled = { ...point, address: "Carrera 9" };
  const unlabeled = { ...point, address: null };
  get.mockResolvedValueOnce({ data: [point] }).mockResolvedValueOnce({ data: [labeled] })
    .mockResolvedValueOnce({ data: [unlabeled] });
  expect(await fetchMapPoints(locations, signal)).toEqual([labeled]);
  expect(get.mock.calls[0][1].params).toEqual({ view: "compact", context: "dashboard" });
  expect(get.mock.calls[1][1].params).toBeUndefined();
  expect(await fetchMapPoints(locations, signal)).toEqual([unlabeled]);
  expect(get).toHaveBeenCalledTimes(3);
});

test("custom location URLs keep their original parameters", async () => {
  get.mockResolvedValue({ data: [{ petId: 1, batteryVoltage: 4 }] });
  await fetchMapPoints("/custom?example=1", signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[0][1].params).toBeUndefined();
});
