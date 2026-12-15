import { describe, expect, it } from "vitest";
import {
  annotateClinicalOutcomeText,
  outcomePolarityOfSentence,
} from "./clinicalOutcomeHighlight";

describe("clinicalOutcomeHighlight", () => {
  it("marks a primary-endpoint miss as negative", () => {
    const s =
      "Compared with placebo, zibotentan at a dose of 10-mg daily for 12-weeks did not improve exercise duration or angina symptoms.";
    expect(outcomePolarityOfSentence(s)).toBe("negative");
  });

  it("marks a met primary endpoint as positive", () => {
    expect(
      outcomePolarityOfSentence(
        "The study met the primary endpoint with a statistically significant improvement in PFS.",
      ),
    ).toBe("positive");
  });

  it("keeps background sentences neutral and colors only the outcome", () => {
    const text =
      "Exercise treadmill testing measures functional capacity. Compared with placebo, zibotentan did not improve exercise duration. The trial used a cross-over design.";
    const spans = annotateClinicalOutcomeText(text);
    expect(spans.some((s) => s.polarity === "negative")).toBe(true);
    expect(spans.filter((s) => s.polarity === "neutral").length).toBeGreaterThanOrEqual(1);
  });
});
