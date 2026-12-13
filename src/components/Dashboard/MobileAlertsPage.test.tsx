import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import MobileAlertsPage from "./MobileAlertsPage.tsx";
import { normalizeLiveAlert } from "../../services/useLiveAlerts.ts";

jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("react-router-dom", () => ({
  Link: ({ to, children, ...props }: any) => <a href={to} {...props}>{children}</a>,
}), { virtual: true });
jest.mock("./AlertLocationPreview.tsx", () => () => <div role="img" aria-label="Ubicación de la alerta" />);
jest.mock("../../services/usePetImage.ts", () => ({ usePetImage: () => undefined }));
jest.mock("sockjs-client", () => jest.fn());
jest.mock("@stomp/stompjs", () => ({ Client: jest.fn() }));

test("groups received alerts by state, links to the right pet and keeps dismissal separate from resolution", () => {
  const dismissAlert = jest.fn();
  const alerts = [
    normalizeLiveAlert({ id: 1, petId: 4, type: "GEOFENCE_EXIT", message: "Rocky salió de casa", latitude: 6.2, longitude: -75.5 }),
    normalizeLiveAlert({ id: 2, petId: 9, type: "BATTERY_LOW", message: "Batería baja de Luna", batteryPercent: 15 }),
    normalizeLiveAlert({ id: 3, petId: 7, type: "GPS_RECONNECTED", message: "Peluche volvió a conectarse" }),
  ];
  render(<MobileAlertsPage alerts={alerts} dismissAlert={dismissAlert} />);
  const active = within(screen.getByRole("region", { name: "Activas" }));
  expect(active.getAllByRole("article")).toHaveLength(2);
  expect(active.getByRole("img", { name: "Ubicación de la alerta" })).toBeInTheDocument();
  expect(active.getByRole("link", { name: "Ver en el mapa" })).toHaveAttribute("href", "/owner-dashboard?pet=db-4");
  expect(active.getByRole("link", { name: "Ver collar" })).toHaveAttribute("href", "/owner-dashboard?pet=db-9");
  expect(active.getByText(/15 % restante/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Resueltas" }));
  expect(screen.queryByText("Rocky salió de casa")).toBeNull();
  expect(screen.getByText("Peluche volvió a conectarse")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Opciones de alertas" }));
  fireEvent.click(screen.getByRole("button", { name: "Descartar alerta Peluche volvió a conectarse" }));
  expect(dismissAlert).toHaveBeenCalledWith("3");
});
