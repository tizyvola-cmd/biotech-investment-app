import {
  annotateClinicalOutcomeText,
  type OutcomePolarity,
} from "../sheet/clinicalOutcomeHighlight";

function polarityClass(polarity: OutcomePolarity): string {
  if (polarity === "negative") return "font-semibold text-[#F87171]";
  if (polarity === "positive") return "font-semibold text-[#34D399]";
  return "";
}

/** Paper digest body — key efficacy outcome sentences in red (fail) or green (success). */
export function ClinicalOutcomeText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const spans = annotateClinicalOutcomeText(text);
  return (
    <p className={className}>
      {spans.map((span, i) => (
        <span key={`${i}-${span.text.slice(0, 24)}`} className={polarityClass(span.polarity) || undefined}>
          {span.text}
          {i < spans.length - 1 ? " " : ""}
        </span>
      ))}
    </p>
  );
}
