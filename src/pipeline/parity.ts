import { readFile } from "node:fs/promises";
import { computeGraphStats } from "../domain/graph-builder";
import { graphDataSchema } from "../domain/schemas";
import type { EdgeData, GraphData } from "../domain/models";
import { parityAllowlist, type ParityAllowlistEntry } from "./parity-allowlist";

export type ParityReport = {
  nodes: { missing: string[]; extra: string[]; changed: string[] };
  edges: { missing: string[]; extra: string[]; changed: string[] };
  stats: Record<string, { expected: number; actual: number }>;
  applied_allowlist: ParityAllowlistEntry[];
  allowlist_errors: string[];
  equal: boolean;
};

const edgeKey = (edge: EdgeData) => `${edge.source}\0${edge.target}`;
const stable = (value: unknown) => JSON.stringify(value);
const allowlistKey = (entry: ParityAllowlistEntry) =>
  entry.kind === "node" ? entry.target : `${entry.source}\0${entry.target}`;

function indexEdges(edges: readonly EdgeData[]): {
  edges: Map<string, EdgeData>;
  duplicates: string[];
} {
  const indexed = new Map<string, EdgeData>();
  const duplicates = new Set<string>();
  for (const edge of edges) {
    const key = edgeKey(edge);
    if (indexed.has(key)) duplicates.add(key);
    else indexed.set(key, edge);
  }
  return { edges: indexed, duplicates: [...duplicates].sort() };
}

function validateAllowlist(entries: readonly ParityAllowlistEntry[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const key = `${entry.kind}\0${entry.direction}\0${allowlistKey(entry)}`;
    if (seen.has(key)) errors.push(`Duplicate allowlist entry: ${key}`);
    seen.add(key);
    if (!/^level-[a-z0-9-]+$/u.test(entry.source_page))
      errors.push(`Invalid source_page: ${entry.source_page}`);
    if (
      entry.kind === "edge" &&
      entry.source_page !== entry.source &&
      entry.source_page !== entry.target
    )
      errors.push(`source_page is not an edge endpoint: ${key}`);
    if (entry.classification !== "python_unicode_boundary_false_positive")
      errors.push(`Invalid classification: ${key}`);
    if (entry.rationale.trim().length < 10) errors.push(`Invalid rationale: ${key}`);
  }
  return errors;
}

export function compareGraphs(
  expected: GraphData,
  actual: GraphData,
  allowlist: readonly ParityAllowlistEntry[] = parityAllowlist,
): ParityReport {
  const expectedNodes = new Set(Object.keys(expected.nodes));
  const actualNodes = new Set(Object.keys(actual.nodes));
  const expectedIndex = indexEdges(expected.edges);
  const actualIndex = indexEdges(actual.edges);
  const expectedEdges = expectedIndex.edges;
  const actualEdges = actualIndex.edges;
  const applied: ParityAllowlistEntry[] = [];
  const allowlistErrors = validateAllowlist(allowlist);

  const allow = (kind: "node" | "edge", direction: "python-only" | "ts-only", key: string) => {
    const entry = allowlist.find(
      (candidate) =>
        candidate.kind === kind &&
        candidate.direction === direction &&
        allowlistKey(candidate) === key,
    );
    if (entry && !applied.includes(entry)) applied.push(entry);
    return Boolean(entry);
  };
  const missingNodes = [...expectedNodes]
    .filter((id) => !actualNodes.has(id) && !allow("node", "python-only", id))
    .sort();
  const extraNodes = [...actualNodes]
    .filter((id) => !expectedNodes.has(id) && !allow("node", "ts-only", id))
    .sort();
  const changedNodes = [...expectedNodes]
    .filter((id) => {
      if (!actualNodes.has(id)) return false;
      const { position: _expectedPosition, ...expectedNode } = expected.nodes[id];
      const { position: _actualPosition, ...actualNode } = actual.nodes[id];
      return stable(expectedNode) !== stable(actualNode);
    })
    .sort();
  const missingEdges = [...expectedEdges.keys()]
    .filter((key) => !actualEdges.has(key) && !allow("edge", "python-only", key))
    .sort();
  const extraEdges = [...actualEdges.keys()]
    .filter((key) => !expectedEdges.has(key) && !allow("edge", "ts-only", key))
    .sort();
  const changedEdges = [
    ...new Set([
      ...expectedIndex.duplicates,
      ...actualIndex.duplicates,
      ...[...expectedEdges.keys()].filter(
        (key) =>
          actualEdges.has(key) && stable(expectedEdges.get(key)) !== stable(actualEdges.get(key)),
      ),
    ]),
  ].sort();

  for (const entry of allowlist)
    if (!applied.includes(entry))
      allowlistErrors.push(
        `Unused allowlist entry: ${entry.kind}/${entry.direction}/${allowlistKey(entry)}`,
      );

  const adjustedNodes = { ...expected.nodes };
  const adjustedEdges = new Map(expectedEdges);
  for (const entry of applied) {
    const key = allowlistKey(entry);
    if (entry.kind === "node") {
      if (entry.direction === "python-only") delete adjustedNodes[entry.target];
      else adjustedNodes[entry.target] = actual.nodes[entry.target];
    } else if (entry.direction === "python-only") adjustedEdges.delete(key);
    else adjustedEdges.set(key, actualEdges.get(key)!);
  }
  const expectedStats = computeGraphStats(Object.keys(adjustedNodes), [...adjustedEdges.values()]);
  const stats: ParityReport["stats"] = {};
  for (const key of Object.keys(expectedStats) as (keyof GraphData["stats"])[])
    if (expectedStats[key] !== actual.stats[key])
      stats[key] = { expected: expectedStats[key], actual: actual.stats[key] };

  const report: ParityReport = {
    nodes: { missing: missingNodes, extra: extraNodes, changed: changedNodes },
    edges: { missing: missingEdges, extra: extraEdges, changed: changedEdges },
    stats,
    applied_allowlist: applied,
    allowlist_errors: allowlistErrors,
    equal: false,
  };
  report.equal =
    !missingNodes.length &&
    !extraNodes.length &&
    !changedNodes.length &&
    !missingEdges.length &&
    !extraEdges.length &&
    !changedEdges.length &&
    !Object.keys(stats).length &&
    !allowlistErrors.length;
  return report;
}

export async function compareGraphFiles(
  expectedFile: string,
  actualFile: string,
): Promise<ParityReport> {
  const [expected, actual] = await Promise.all(
    [expectedFile, actualFile].map(async (file) =>
      graphDataSchema.parse(JSON.parse(await readFile(file, "utf8"))),
    ),
  );
  return compareGraphs(expected, actual);
}
