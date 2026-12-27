import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import axios from "axios";
import FiruappSidebar from "./FiruappSidebar.tsx";
import { buildApiUrl } from "../../../config/runtime";
import { readDashboardPets, readDashboardPoints, readDashboardZones } from "../../../services/dashboardStartup.ts";

jest.mock("react-router-dom", () => {
  global.TextEncoder = require("util").TextEncoder;
  return jest.requireActual("react-router");
}, { virtual: true });
jest.mock("../../../context/PlanContext.tsx", () => ({ usePlan: () => ({ isAdmin: false }) }));
jest.mock("axios", () => ({ get: jest.fn() }));

const get = axios.get as jest.Mock;
const previousMedia = window.matchMedia;

beforeEach(() => {
  window.matchMedia = jest.fn().mockReturnValue({ matches: true });
  window.history.replaceState({}, "", "/pets");
  localStorage.setItem("token", "session");
  get.mockReset().mockResolvedValue({ data: [] });
});

afterEach(() => {
  window.matchMedia = previousMedia;
  window.history.replaceState({}, "", "/");
  localStorage.removeItem("token");
});

test("only an ordinary return click starts reads before RouterLink leaves the directory", async () => {
  const paths: string[] = [];
  get.mockImplementation(async () => {
    paths.push(window.location.pathname);
    return { data: [] };
  });
  render(<BrowserRouter><FiruappSidebar current="all" /></BrowserRouter>);
  const link = screen.getByRole("link", { name: "Dashboard" });
  fireEvent.mouseOver(link);
  // Prevent jsdom's default new-tab navigation after the router handles the event.
  document.addEventListener("click", event => event.preventDefault(), { once: true });
  fireEvent.click(link, { metaKey: true });
  expect(get).not.toHaveBeenCalled();
  fireEvent.click(link);
  expect(paths).toEqual(["/pets", "/pets", "/pets"]);
  expect(window.location.pathname).toBe("/owner-dashboard");
  const { signal } = new AbortController();
  await Promise.all([readDashboardPets(signal), readDashboardPoints(buildApiUrl("/api/pets/locations"), signal), readDashboardZones(signal)]);
  fireEvent.click(link);
  expect(get).toHaveBeenCalledTimes(3);
});

test("history returns skip routes and discard unconsumed reads if navigation changes again", () => {
  render(<BrowserRouter><FiruappSidebar current="all" /></BrowserRouter>);
  function visit(path: string) {
    window.history.replaceState({}, "", path);
    fireEvent(window, new PopStateEvent("popstate"));
  }
  visit("/owner-dashboard?view=route");
  visit("/alerts");
  expect(get).not.toHaveBeenCalled();
  visit("/owner-dashboard?pet=db-1");
  expect(get).toHaveBeenCalledTimes(3);
  visit("/owner-dashboard?pet=db-2");
  expect(get).toHaveBeenCalledTimes(3);
  visit("/walks");
  get.mock.calls.forEach(([, options]) => expect(options.signal.aborted).toBe(true));
  visit("/owner-dashboard");
  expect(get).toHaveBeenCalledTimes(6);
  visit("/pets");
});
