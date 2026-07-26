export type ParityAllowlistEntry = {
  kind: "node" | "edge";
  direction: "python-only" | "ts-only";
  source_page: string;
  source?: string;
  target: string;
  classification: "python_unicode_boundary_false_positive";
  rationale: string;
};

export const parityAllowlist: ParityAllowlistEntry[] = [
  {
    kind: "node",
    direction: "python-only",
    source_page: "level-352",
    target: "level-bhzsmzuy",
    classification: "python_unicode_boundary_false_positive",
    rationale: "Narrative mixed-case label is not a canonical level transition.",
  },
  {
    kind: "edge",
    direction: "python-only",
    source_page: "level-352",
    source: "level-bhzsmzuy",
    target: "level-352",
    classification: "python_unicode_boundary_false_positive",
    rationale: "Narrative mixed-case label is not a canonical source level.",
  },
  {
    kind: "node",
    direction: "ts-only",
    source_page: "level-c-1272",
    target: "level-entity",
    classification: "python_unicode_boundary_false_positive",
    rationale: "Inline prose contains 'Level Entity'; it is not a level slug.",
  },
  {
    kind: "edge",
    direction: "ts-only",
    source_page: "level-c-1272",
    source: "level-entity",
    target: "level-c-1272",
    classification: "python_unicode_boundary_false_positive",
    rationale: "Inline prose contains 'Level Entity'; it is not a transition.",
  },
  {
    kind: "edge",
    direction: "ts-only",
    source_page: "level-c-166",
    source: "level-c-166",
    target: "level-level",
    classification: "python_unicode_boundary_false_positive",
    rationale: "The phrase 'Level level' is narrative text, not a destination.",
  },
  {
    kind: "edge",
    direction: "ts-only",
    source_page: "level-c-438",
    source: "level-c-438",
    target: "level-level",
    classification: "python_unicode_boundary_false_positive",
    rationale: "The phrase 'Level level' is narrative text, not a destination.",
  },
] as const;
