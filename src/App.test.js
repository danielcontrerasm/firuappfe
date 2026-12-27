import React from "react";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import App from "./App";

jest.mock("react-router-dom", () => {
  global.TextEncoder = require("util").TextEncoder;
  return jest.requireActual("react-router");
}, { virtual: true });
jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("sockjs-client", () => jest.fn());
jest.mock("@stomp/stompjs", () => ({
  Client: class {
    activate() {}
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
  expect(requests).toHaveLength(context === "dashboard" ? 1 : 0);
  if (context === "dashboard") {
    expect(requests[0][0]).toMatch(/\/api\/geofences\/dashboard$/);
    const summary = within(screen.getByRole("group", { name: "Safe zones" }));
    expect(await summary.findByText("1")).toBeInTheDocument();
  }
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
