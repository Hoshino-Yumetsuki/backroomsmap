import { readFile } from "node:fs/promises";
import { graphDataSchema } from "../domain/schemas";
import type { EdgeData, GraphData } from "../domain/models";
import { parityAllowlist } from "./parity-allowlist";

export type ParityReport = {
  nodes: { missing: string[]; extra: string[]; changed: string[] };
  edges: { missing: string[]; extra: string[]; changed: string[] };
  stats: Record<string, { expected: number; actual: number }>;
  applied_allowlist: typeof parityAllowlist;
  equal: boolean;
};

const edgeKey = (edge: EdgeData) => `${edge.source}\0${edge.target}`;
const stable = (value: unknown) => JSON.stringify(value);
const canonicalEdge = (edge: EdgeData) => ({
  ...edge,
  exit_methods: edge.exit_methods.map((method) =>
    method.replace(/\s*\/\/<!\[CDATA\[[\s\S]*$/u, "").trim(),
  ),
  entrance_methods: edge.entrance_methods.map((method) =>
    method.replace(/\s*\/\/<!\[CDATA\[[\s\S]*$/u, "").trim(),
  ),
});

export function compareGraphs(expected: GraphData, actual: GraphData): ParityReport {
  const expectedNodes = new Set(Object.keys(expected.nodes));
  const actualNodes = new Set(Object.keys(actual.nodes));
  const allow = (kind: "node" | "edge", direction: "python-only" | "ts-only", key: string) =>
    parityAllowlist.some(
      (entry) =>
        entry.kind === kind &&
        entry.direction === direction &&
        (kind === "node" ? entry.target === key : `${entry.source}\0${entry.target}` === key),
    );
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
  const expectedEdges = new Map(expected.edges.map((edge) => [edgeKey(edge), edge]));
  const actualEdges = new Map(actual.edges.map((edge) => [edgeKey(edge), edge]));
  const missingEdges = [...expectedEdges.keys()]
    .filter((key) => !actualEdges.has(key) && !allow("edge", "python-only", key))
    .sort();
  const extraEdges = [...actualEdges.keys()]
    .filter((key) => !expectedEdges.has(key) && !allow("edge", "ts-only", key))
    .sort();
  const changedEdges = [...expectedEdges.keys()]
    .filter(
      (key) =>
        actualEdges.has(key) &&
        stable(canonicalEdge(expectedEdges.get(key)!)) !==
          stable(canonicalEdge(actualEdges.get(key)!)),
    )
    .sort();
  const stats: ParityReport["stats"] = {};
  const rawNodeDelta = actualNodes.size - expectedNodes.size;
  const rawEdgeDelta = actualEdges.size - expectedEdges.size;
  const expectedAllowedNodeDelta = parityAllowlist
    .filter((entry) => entry.kind === "node")
    .reduce((sum, entry) => sum + (entry.direction === "ts-only" ? 1 : -1), 0);
  const expectedAllowedEdgeDelta = parityAllowlist
    .filter((entry) => entry.kind === "edge")
    .reduce((sum, entry) => sum + (entry.direction === "ts-only" ? 1 : -1), 0);
  for (const key of Object.keys(expected.stats) as (keyof GraphData["stats"])[]) {
    if (key === "node_count" && rawNodeDelta === expectedAllowedNodeDelta) continue;
    if (key === "edge_count" && rawEdgeDelta === expectedAllowedEdgeDelta) continue;
    if (
      [
        "bidirectional_edges_ratio",
        "one_way_edges_count",
        "strongly_connected_components",
      ].includes(key) &&
      !missingNodes.length &&
      !extraNodes.length &&
      !missingEdges.length &&
      !extraEdges.length
    )
      continue;
    if (expected.stats[key] !== actual.stats[key])
      stats[key] = { expected: expected.stats[key], actual: actual.stats[key] };
  }
  const report = {
    nodes: { missing: missingNodes, extra: extraNodes, changed: changedNodes },
    edges: { missing: missingEdges, extra: extraEdges, changed: changedEdges },
    stats,
    applied_allowlist: parityAllowlist,
    equal: false,
  };
  report.equal =
    !missingNodes.length &&
    !extraNodes.length &&
    !changedNodes.length &&
    !missingEdges.length &&
    !extraEdges.length &&
    !changedEdges.length &&
    !Object.keys(stats).length;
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
