import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import axios from "axios";
import App from "./App";

jest.mock("react-router-dom", () => {
  global.TextEncoder = require("util").TextEncoder;
  return jest.requireActual("react-router");
}, { virtual: true });
jest.mock("axios", () => Object.assign(jest.fn(), { get: jest.fn() }));
jest.mock("sockjs-client", () => jest.fn());
jest.mock("@stomp/stompjs", () => ({
  Client: class {
    constructor(options) { this.options = options; }
    activate() { this.options.onConnect(); }
    subscribe() {}
    deactivate() {}
  },
}));
jest.mock("react-leaflet", () => ({
  MapContainer: () => null, useMap: () => ({}),
}));

afterEach(() => localStorage.removeItem("token"));

test.each([
  ["/owner-dashboard", "dashboard"],
  ["/pets", "directory"],
])("%s loads the compact list and shares one profile request", async (path, context) => {
  const user = { email: "owner@example.test", role: "USER", plan: "PREMIUM" };
  localStorage.setItem("token", `test.${btoa(JSON.stringify({ sub: user.email }))}.test`);
  const pet = { id: 7, name: "Peluche", imageUrl: null, canManage: true };
  const circle = { id: 10, petId: 7, type: "CIRCLE", centerLat: 6.24, centerLng: -75.58, radiusMeters: 120 };
  axios.get.mockImplementation(async url => ({
    data: url.endsWith("/api/me") ? user : url.endsWith("/api/pets") ? [pet]
      : url.endsWith("/api/geofences/dashboard") ? [circle] : [],
  }));

  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
  expect((await screen.findAllByText("Peluche")).length).toBeGreaterThan(0);
  const calls = suffix => axios.get.mock.calls.filter(([url]) => url.endsWith(suffix));
  const requests = axios.get.mock.calls.filter(([url]) => url.includes("/api/geofences/"));
  const zones = context === "dashboard";
  expect(requests).toHaveLength(zones ? 1 : 0);
  expect(calls("/api/geofences/dashboard")).toHaveLength(zones ? 1 : 0);
  const summary = screen.queryByRole("group", { name: "Safe zones" });
  const count = summary && await within(summary).findByText("1");
  expect(Boolean(count)).toBe(zones);
  expect(calls("/api/me")).toHaveLength(1);
  expect(calls("/api/pets")).toHaveLength(1);
  expect(calls("/api/pets")[0][1].params).toEqual({ view: "compact", context });
  expect(calls("/api/pets/locations")).toHaveLength(context === "dashboard" ? 1 : 0);
});

test("a direct visit loads the registration route without a profile request", async () => {
  axios.get.mockClear();
  render(<MemoryRouter initialEntries={["/register"]}><App /></MemoryRouter>);
  expect(await screen.findByText("Crea tu cuenta")).toBeInTheDocument();
  expect(axios.get).not.toHaveBeenCalled();
});

jest.mock("./components/Users/VolunteerGroupsPage.tsx", () => {
  throw new Error("Loading chunk failed");
});

test("a missing deployment chunk offers a manual reload instead of a blank page", async () => {
  render(<MemoryRouter initialEntries={["/volunteers"]}><App /></MemoryRouter>);
  const notice = await screen.findByRole("alert");
  expect(within(notice).getByRole("button", { name: "Recargar página" })).toBeEnabled();
});

test("uses the settled profile across alerts, walks and map, then refreshes the plan on demand", async () => {
  const token = id => `test.${btoa(JSON.stringify({ sub: "owner" + id }))}.test`;
  localStorage.setItem("token", token(1));
  let plan = "BASIC";
  const profiles = () => axios.get.mock.calls.filter(([url]) => url.endsWith("/api/me"));
  axios.get.mockImplementation(async url => ({
    data: url.endsWith("/api/me") ? { id: 42, role: "USER", plan }
      : url.endsWith("/api/pets") ? [{ id: 1, name: "Luna", canManage: true, imageUrl: null }] : [],
  }));
  axios.mockResolvedValue({ data: [] });
  let navigate;
  function Navigation() {
    navigate = useNavigate();
    return null;
  }
  render(<MemoryRouter initialEntries={["/pets"]}><Navigation /><App /></MemoryRouter>);
  await screen.findAllByText("Luna");
  expect(profiles()).toHaveLength(1);

  await act(async () => { navigate("/alerts"); });
  expect(await screen.findByText(/Tus alertas se actualizarán/)).toBeInTheDocument();
  await act(async () => { navigate("/walks"); });
  const reload = await screen.findByRole("button", { name: "Actualizar" });
  await waitFor(() => expect(reload).toBeEnabled());
  expect(screen.queryByText("Paseadores disponibles")).toBeNull();
  expect(profiles()).toHaveLength(1);

  plan = "PREMIUM";
  fireEvent.click(reload);
  expect(await screen.findByText("Paseadores disponibles")).toBeInTheDocument();
  expect(profiles()).toHaveLength(2);
  await act(async () => { navigate("/owner-dashboard"); });
  await screen.findAllByText("Luna");
  expect(profiles()).toHaveLength(2);

  act(() => {
    localStorage.setItem("token", token(2));
    window.dispatchEvent(new Event("storage"));
  });
  await waitFor(() => expect(profiles()).toHaveLength(3));
  expect(profiles()[2][1].headers.Authorization).toBe("Bearer " + token(2));
});
