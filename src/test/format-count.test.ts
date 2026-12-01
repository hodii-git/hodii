import { describe, expect, it } from "vitest";
import { compactCount } from "@/lib/format-count";

describe("compactCount", () => {
  it("keeps small numbers whole", () => { expect(compactCount(0)).toBe("0"); expect(compactCount(7)).toBe("7"); expect(compactCount(999)).toBe("999"); });
  it("reads thousands as K with one decimal", () => {
    expect(compactCount(1000)).toBe("1K"); expect(compactCount(1234)).toBe("1.2K"); expect(compactCount(3500)).toBe("3.5K");
    expect(compactCount(12300)).toBe("12.3K"); expect(compactCount(99999)).toBe("99.9K");
  });
  it("drops the decimal from 100K up and moves on to M", () => {
    expect(compactCount(120000)).toBe("120K"); expect(compactCount(999999)).toBe("1M"); expect(compactCount(1250000)).toBe("1.2M");
  });
  it("rounds down, never up, so a count is never overstated", () => { expect(compactCount(1999)).toBe("1.9K"); });
});
