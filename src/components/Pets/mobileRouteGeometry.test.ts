import { summarizeRoute } from "./mobileRouteGeometry.ts";

const fix = (minutes: number, longitude = -75.586) => ({
  latitude: 6.244, longitude, timestamp: new Date(Date.UTC(2026, 11, 13, 8, minutes)).toISOString(),
});

test("sums distance and elapsed time and identifies sustained GPS stops at the beginning and end", () => {
  const points = [fix(0), fix(1, -75.58599), fix(2), fix(3, -75.584), fix(5, -75.584), fix(6, -75.584)];
  const summary = summarizeRoute(points);
  expect(summary.distanceMeters).toBeGreaterThan(215);
  expect(summary.distanceMeters).toBeLessThan(230);
  expect(summary.durationMs).toBe(6 * 60_000);
  expect(summary.stops).toEqual([
    { startIndex: 0, endIndex: 2, durationMs: 120_000, minutes: 2 },
    { startIndex: 3, endIndex: 5, durationMs: 180_000, minutes: 3 },
  ]);
});

test("a break in GPS reporting or two sparse fixes do not count as a stop", () => {
  expect(summarizeRoute([fix(0), fix(1), fix(30), fix(31)]).stops).toEqual([]);
  expect(summarizeRoute([fix(0), fix(2)]).stops).toEqual([]);
});

test("short or empty histories do not imply any movement or stops", () => {
  for (const points of [[], [fix(0)]]) {
    expect(summarizeRoute(points)).toEqual({ stops: [], distanceMeters: 0, durationMs: 0 });
  }
});
