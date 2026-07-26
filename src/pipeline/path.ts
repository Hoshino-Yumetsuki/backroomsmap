import type { EdgeData, GraphData } from "../domain/models";

const sdCost: Record<string, number> = {
  "class-0": 0,
  "class-1": 0.5,
  "class-2": 1.5,
  "class-3": 3,
  "class-4": 5,
  "class-5": 8,
  habitable: 0,
  deadzone: 10,
  pending: 2,
  unknown: 2,
};
const entityCost: Record<string, number> = {
  none: 0,
  few: 0.5,
  some: 1,
  many: 2.5,
  massive: 5,
  unknown: 1,
};
const edgeCost: Record<string, number> = { bidirectional: 1, exit_only: 1.5, entrance_only: 1.5 };

export function resolveNode(query: string, graph: GraphData): string | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  if (graph.nodes[q]) return q;
  const normalized = q.replace(/\s+/g, "-");
  if (graph.nodes[normalized]) return normalized;
  const match = q.match(/^(?:level|层级)\s*[-\s]?\s*(.+)$/i);
  if (match)
    for (const candidate of [`level-${match[1]}`, `level-c-${match[1]}`])
      if (graph.nodes[candidate]) return candidate;
  const candidates = Object.keys(graph.nodes).filter(
    (id) => id.includes(q) || graph.nodes[id].title.toLowerCase().includes(q),
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}
function weight(edge: EdgeData, graph: GraphData): number {
  const target = graph.nodes[edge.target];
  return (
    (edgeCost[edge.edge_type] ?? 2) +
    (sdCost[target?.survival_difficulty ?? "unknown"] ?? 2) +
    (entityCost[target?.entity_count ?? "unknown"] ?? 1)
  );
}
export function shortestPath(
  graph: GraphData,
  source: string,
  target: string,
  safest = false,
): { path: string[]; cost: number } | undefined {
  const distance = new Map<string, number>([[source, 0]]);
  const previous = new Map<string, string>();
  const pending = new Set(Object.keys(graph.nodes));
  const outgoing = new Map<string, EdgeData[]>();
  for (const edge of graph.edges)
    outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), edge]);
  while (pending.size) {
    let current: string | undefined;
    let best = Number.POSITIVE_INFINITY;
    for (const id of pending) {
      const value = distance.get(id) ?? Number.POSITIVE_INFINITY;
      if (value < best) {
        best = value;
        current = id;
      }
    }
    if (!current || current === target) break;
    pending.delete(current);
    for (const edge of outgoing.get(current) ?? []) {
      const candidate = best + (safest ? weight(edge, graph) : 1);
      if (candidate < (distance.get(edge.target) ?? Number.POSITIVE_INFINITY)) {
        distance.set(edge.target, candidate);
        previous.set(edge.target, current);
      }
    }
  }
  const cost = distance.get(target);
  if (cost === undefined) return undefined;
  const result = [target];
  while (result[0] !== source) {
    const item = previous.get(result[0]);
    if (!item) return undefined;
    result.unshift(item);
  }
  return { path: result, cost };
}
