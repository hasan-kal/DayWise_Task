
import { describe, it, expect } from "vitest";

import {
  calculateErrorRate,
  calculateAverageLatency,
  evaluateAlerts,
} from "../src/metrics.js";

describe("API monitoring metrics", () => {
  it("calculates the API error rate", () => {
    expect(calculateErrorRate(100, 5)).toBe(5);
  });

  it("calculates average API latency", () => {
    expect(calculateAverageLatency([100, 200, 300])).toBe(200);
  });

  it("returns no alerts when metrics are within thresholds", () => {
    const alerts = evaluateAlerts(
      { averageLatency: 100, errorRate: 1 },
      { maxLatency: 300, maxErrorRate: 5 }
    );

    expect(alerts).toEqual([]);
  });

  it("triggers alerts when thresholds are exceeded", () => {
    const alerts = evaluateAlerts(
      { averageLatency: 450, errorRate: 8 },
      { maxLatency: 300, maxErrorRate: 5 }
    );

    expect(alerts).toContain("HIGH_LATENCY");
    expect(alerts).toContain("HIGH_ERROR_RATE");
  });
});
