import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";
import DogWalksPage from "./DogWalksPage.tsx";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  Link: ({ to, children }: any) => <a href={to}>{children}</a>,
}), { virtual: true });
jest.mock("axios", () => Object.assign(jest.fn(), { get: jest.fn(), post: jest.fn() }));
jest.mock("react-leaflet", () => ({}));

test("a basic account can select its temporarily accessible pet and start the walk", async () => {
  const token = `header.${window.btoa(JSON.stringify({ id: 42 }))}.signature`;
  localStorage.setItem("token", token);
  (axios as unknown as jest.Mock).mockImplementation(async ({ url }) => {
    if (url.endsWith("/api/me")) return { data: { id: 42, role: "USER", plan: "BASIC" } };
    if (url.endsWith("/api/pets")) return { data: [{ id: 1, name: "Luna" }, { id: 8, name: "Rocky", ownerId: 7 }] };
    return { data: [] };
  });
  (axios.get as jest.Mock).mockResolvedValue({ data: { walkId: null, startedAt: null, canFinish: false } });
  (axios.post as jest.Mock).mockResolvedValue({ data: { walkId: 100, startedAt: new Date().toISOString(), canFinish: true } });

  try {
    render(<DogWalksPage />);
    const picker = await screen.findByRole("combobox", { name: "Mascota del paseo" });
    fireEvent.mouseDown(picker);
    fireEvent.click(await screen.findByRole("option", { name: "Rocky" }));
    fireEvent.click(await screen.findByRole("button", { name: "Comenzar paseo" }));

    expect(await screen.findByRole("button", { name: "Finalizar paseo" })).toBeInTheDocument();
    expect(mockNavigate).toHaveBeenCalledWith("/owner-dashboard?pet=db-8&walk=100");
    expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/api\/pets\/8\/walks\/start$/), null,
      expect.objectContaining({ headers: { Authorization: `Bearer ${token}` } }));
    expect(screen.queryByText("Paseadores disponibles")).not.toBeInTheDocument();
  } finally {
    localStorage.removeItem("token");
  }
});
