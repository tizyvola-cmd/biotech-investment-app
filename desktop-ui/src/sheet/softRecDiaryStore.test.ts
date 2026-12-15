import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  __clearSoftRecDiaryForTests,
  getSoftRecDiaryNote,
  setSoftRecDiaryNote,
} from "./softRecDiaryStore";

describe("softRecDiaryStore", () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    });
    __clearSoftRecDiaryForTests();
  });

  it("persists diary text per ticker", () => {
    setSoftRecDiaryNote("BIIB", "Entrato Soft BUY G1 · €800");
    expect(getSoftRecDiaryNote("biib").text).toBe("Entrato Soft BUY G1 · €800");
  });

  it("clears empty notes", () => {
    setSoftRecDiaryNote("CRDL", "temp");
    setSoftRecDiaryNote("CRDL", "   ");
    expect(getSoftRecDiaryNote("CRDL").text).toBe("");
  });

  it("overwrites prior note for same ticker", () => {
    setSoftRecDiaryNote("HAE", "first");
    setSoftRecDiaryNote("HAE", "second");
    expect(getSoftRecDiaryNote("HAE").text).toBe("second");
  });
});
