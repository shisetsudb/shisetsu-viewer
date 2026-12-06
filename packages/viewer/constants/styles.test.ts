import { describe, it, expect } from "vitest";

import { BREAKPOINTS, WIDTHS } from "./styles";

describe("styles constants", () => {
  it("BREAKPOINTSが正しい値を持つ", () => {
    expect(BREAKPOINTS.xs).toBe(0);
    expect(BREAKPOINTS.sm).toBe(680);
    expect(BREAKPOINTS.md).toBe(960);
    expect(BREAKPOINTS.lg).toBe(1280);
    expect(BREAKPOINTS.xl).toBe(1920);
  });

  it("WIDTHSが正しいサイズを持つ", () => {
    expect(WIDTHS.small).toBe(128);
    expect(WIDTHS.medium).toBe(256);
    expect(WIDTHS.large).toBe(512);
  });
});
