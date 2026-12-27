import axios from "axios";
import { createProfileReader } from "./currentUser.ts";

jest.mock("axios", () => ({ get: jest.fn() }));
const get = axios.get as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.setItem("token", "first");
  get.mockReset().mockResolvedValue({ data: { id: 42, role: "USER" } });
});

afterEach(() => {
  localStorage.removeItem("token");
  jest.useRealTimers();
});

test("shares pending and completed reads, without extending the expiry on each visit", async () => {
  const read = createProfileReader(30000);
  get.mockResolvedValueOnce({ data: { user: { userId: 42, photoUrl: "avatar", walkerProfileId: "4" }, authority: "ROLE_WALKER" } });
  const first = read();
  expect(read()).toBe(first);
  const user = await first;
  expect(user).toMatchObject({ id: 42, role: "WALKER", avatarUrl: "avatar", walkerProfileId: 4 });
  jest.advanceTimersByTime(29999);
  expect(await read()).toBe(user);
  expect(get).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(1);
  expect((await read()).role).toBe("USER");
  expect(get).toHaveBeenCalledTimes(2);
});

test.each([0, 30000])("a backwards clock invalidates a %i ms entry", async age => {
  const read = createProfileReader(age);
  await read();
  jest.setSystemTime(Date.now() - 10000);
  await read();
  expect(get).toHaveBeenCalledTimes(2);
});

test("a failed forced refresh drops the old profile and invalid IDs are not reused", async () => {
  const read = createProfileReader(30000);
  await read();
  get.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: { id: 0 } });
  await expect(read(true)).rejects.toThrow("offline");
  expect((await read()).id).toBe(0);
  expect((await read()).id).toBe(42);
  expect(get).toHaveBeenCalledTimes(4);
});

test("session changes discard late responses and logout removes even a completed profile", async () => {
  const read = createProfileReader(30000);
  let release!: () => void;
  get.mockReturnValueOnce(new Promise(resolve => { release = () => resolve({ data: { id: 7 } }); }));
  const first = read();
  localStorage.setItem("token", "second");
  expect((await read()).id).toBe(42);
  release();
  await expect(first).rejects.toThrow("Session changed");
  expect((await read()).id).toBe(42);
  localStorage.removeItem("token");
  await expect(read()).rejects.toThrow("Missing session");
  localStorage.setItem("token", "second");
  await read();
  expect(get).toHaveBeenCalledTimes(3);
});
