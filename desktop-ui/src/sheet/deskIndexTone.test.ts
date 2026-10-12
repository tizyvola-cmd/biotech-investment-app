import { describe, expect, it } from "vitest";
import {
  deskLiveOrStaleTone,
  deskSignedLiveTone,
  recToDeskIndexTone,
  toDeskIndexTone,
} from "./deskIndexTone";

describe("toDeskIndexTone", () => {
  it("maps up/down/flat to green/red/yellow", () => {
    expect(toDeskIndexTone("up")).toBe("pos");
    expect(toDeskIndexTone("down")).toBe("neg");
    expect(toDeskIndexTone("flat")).toBe("neu");
    expect(toDeskIndexTone("warn")).toBe("neu");
    expect(toDeskIndexTone("none")).toBe("empty");
    expect(toDeskIndexTone("stale")).toBe("empty");
  });
});

describe("deskSignedLiveTone", () => {
  it("always red or green for signed % — carry/stale does not gray out", () => {
    expect(deskSignedLiveTone(1.2)).toBe("pos");
    expect(deskSignedLiveTone(-0.01)).toBe("neg");
    expect(deskSignedLiveTone(0)).toBe("pos");
    expect(deskSignedLiveTone(1.2, { stale: true })).toBe("pos");
    expect(deskSignedLiveTone(-3, { stale: true })).toBe("neg");
    expect(deskSignedLiveTone(null)).toBe("empty");
  });
});

describe("deskLiveOrStaleTone", () => {
  it("keeps red/green for last open-market prints (no gray on stale)", () => {
    expect(deskLiveOrStaleTone("up", { stale: true })).toBe("pos");
    expect(deskLiveOrStaleTone("down", { stale: true })).toBe("neg");
    expect(deskLiveOrStaleTone("flat", { signedPct: -0.2 })).toBe("neg");
    expect(deskLiveOrStaleTone("warn")).toBe("neu");
  });
});

describe("recToDeskIndexTone", () => {
  it("maps BUY/SELL/HOLD to the same three colors", () => {
    expect(recToDeskIndexTone("buy")).toBe("pos");
    expect(recToDeskIndexTone("sell")).toBe("neg");
    expect(recToDeskIndexTone("hold")).toBe("neu");
    expect(recToDeskIndexTone("none")).toBe("empty");
  });
});
