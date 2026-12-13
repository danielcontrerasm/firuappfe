import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import PetWalkAction from "./PetWalkAction.tsx";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  Link: ({ to, children }: any) => <a href={to}>{children}</a>,
}), { virtual: true });
jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn() }));
const get = axios.get as jest.Mock;
const post = axios.post as jest.Mock;
const idle = { walkId: null, startedAt: null, canFinish: false };
const active = { walkId: 19, startedAt: "2026-12-13T15:20:00Z", canFinish: true };

beforeEach(() => {
  mockNavigate.mockReset();
  localStorage.setItem("token", "walk-test");
  get.mockReset();
  post.mockReset();
});
afterEach(() => { localStorage.removeItem("token"); });

test("starts once, restores the active walk after reopening, and finishes that same walk", async () => {
  let status = idle as { walkId: number | null; startedAt: string | null; canFinish: boolean };
  get.mockImplementation(async () => ({ data: status }));
  let confirmStart: () => void;
  post.mockImplementationOnce(() => new Promise(resolve => {
    confirmStart = () => { status = active; resolve({ data: active }); };
  }));
  const { unmount } = render(<PetWalkAction petId="4" petName="Luna" />);
  const start = await screen.findByRole("button", { name: "Comenzar paseo" });
  fireEvent.click(start);
  fireEvent.click(start);
  expect(start).toBeDisabled();
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/pets\/4\/walks\/start$/), null,
    expect.objectContaining({ headers: { Authorization: "Bearer walk-test" } }));
  await act(async () => confirmStart());
  expect(mockNavigate).toHaveBeenCalledWith("/owner-dashboard?pet=db-4&walk=19");
  expect(screen.getByRole("link", { name: "Ver paseo en vivo" })).toHaveAttribute("href", "/owner-dashboard?pet=db-4&walk=19");
  expect(screen.getByRole("button", { name: "Finalizar paseo" })).toBeEnabled();
  unmount();
  post.mockResolvedValueOnce({ data: idle });
  render(<PetWalkAction petId="4" petName="Luna" />);
  fireEvent.click(await screen.findByRole("button", { name: "Finalizar paseo" }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/routes/recent?petId=4&tab=walks", { state: { completedPetWalk: 19 } }));
  expect(post).toHaveBeenLastCalledWith(expect.stringMatching(/\/pets\/4\/walks\/19\/finish$/), null, expect.anything());
});

test("an expired invitation cannot start or finish a walk", async () => {
  get.mockResolvedValueOnce({ data: idle });
  post.mockRejectedValueOnce({ response: { status: 403 } });
  const { unmount } = render(<PetWalkAction petId="8" petName="Rocky" />);
  fireEvent.click(await screen.findByRole("button", { name: "Comenzar paseo" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Tu acceso");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  unmount();
  get.mockRejectedValueOnce({ response: { status: 403 } });
  render(<PetWalkAction petId="8" petName="Rocky" showUnavailable />);
  expect(await screen.findByText(/acceso temporal vigente/)).toBeVisible();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("switching pets ignores a late response and respects a walk managed by someone else", async () => {
  let reply: (payload: object) => void;
  get.mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }))
    .mockResolvedValueOnce({ data: { ...active, canFinish: false } });
  const { rerender } = render(<PetWalkAction petId="1" petName="Peluche" />);
  rerender(<PetWalkAction petId="9" petName="Luna" />);
  await screen.findByRole("status");
  await act(async () => reply({ data: idle }));
  expect(screen.getByRole("status")).toHaveTextContent("Paseo en curso");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

test("a missing walk service shows a retry instead of silently hiding the action", async () => {
  get.mockRejectedValueOnce({ response: { status: 404 } }).mockResolvedValueOnce({ data: idle });
  render(<PetWalkAction petId="4" petName="Luna" />);
  expect(screen.getByRole("button", { name: "Consultando paseo…" })).toBeDisabled();
  fireEvent.click(await screen.findByRole("button", { name: "Volver a consultar" }));
  expect(await screen.findByRole("button", { name: "Comenzar paseo" })).toBeEnabled();
});

test("keeps a marketplace booking in its own tracking flow", async () => {
  get.mockResolvedValueOnce({ data: idle });
  post.mockResolvedValueOnce({ data: { ...active, canFinish: false, directWalk: false } });
  render(<PetWalkAction petId="4" petName="Luna" />);
  fireEvent.click(await screen.findByRole("button", { name: "Comenzar paseo" }));
  expect(await screen.findByText(/Paseo en curso/)).toBeVisible();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(screen.queryByRole("link", { name: "Ver paseo en vivo" })).not.toBeInTheDocument();
});

test("recovers a walk committed by the server after a lost start response", async () => {
  get.mockResolvedValueOnce({ data: idle }).mockResolvedValueOnce({ data: active });
  post.mockRejectedValueOnce(new Error("connection lost"));
  render(<PetWalkAction petId="4" petName="Luna" />);
  fireEvent.click(await screen.findByRole("button", { name: "Comenzar paseo" }));
  fireEvent.click(await screen.findByRole("button", { name: "Volver a consultar" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Finalizar paseo" })).toBeEnabled());
  expect(post).toHaveBeenCalledTimes(1);
});
