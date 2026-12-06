import { describe, expect, it } from "vitest";

import { INSTITUTION_SIZE_HELP } from "./schemas.ts";

describe("INSTITUTION_SIZE_HELP", () => {
  it("施設サイズを viewer と同じ面積の区分で説明する", () => {
    expect(INSTITUTION_SIZE_HELP).toBe(
      "INSTITUTION_SIZE_LARGE (大（100㎡~）), INSTITUTION_SIZE_MEDIUM (中（50㎡~100㎡）), INSTITUTION_SIZE_SMALL (小（~50㎡）)"
    );
  });
});
