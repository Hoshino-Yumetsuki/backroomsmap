import type {
  EdgeData,
  GraphNode,
  Route,
  RouteConstraints,
  RouteMode,
  RouteRequest,
  RouteResult,
  RouteStep,
  SurvivalDifficulty,
} from "./models";
import type { GraphIndex } from "./graph-index";
import { edgeKey } from "./graph-index";
import { calculateEdgeCost, edgeConfidence } from "./risk";
import { getEdgeDescriptions } from "./route-description";

const MAX_ROUTES = 5;
const MAX_SPUR_SEARCHES = 200;
const MAX_CANDIDATES = 500;

interface Path {
  nodes: string[];
  objective: number;
}

export function planRoutes(index: GraphIndex, request: RouteRequest): RouteResult {
  if (!index.graph.nodes[request.source] || !index.graph.nodes[request.target]) {
    return { status: "invalid_request", reason: "unknown_endpoint" };
  }
  const violation =
    endpointViolation(index, request.source, request.constraints) ??
    endpointViolation(index, request.target, request.constraints);
  if (violation) return { status: "invalid_request", reason: violation };

  const maxRoutes = Math.min(MAX_ROUTES, Math.max(1, request.max_routes ?? 3));
  if (request.source === request.target)
    return { status: "ok", routes: [createRoute(index, [request.source])] };

  const primary = shortestPath(
    index,
    request.source,
    request.target,
    request.mode,
    request.constraints,
  );
  if (!primary) {
    const unfiltered = shortestPath(
      index,
      request.source,
      request.target,
      request.mode,
      emptyConstraints(),
    );
    return {
      status: "unreachable",
      reason: unfiltered ? "filtered_disconnection" : "graph_disconnected",
    };
  }

  return {
    status: "ok",
    routes: yenPaths(index, primary, request.mode, request.constraints, maxRoutes).map((path) =>
      createRoute(index, path.nodes),
    ),
  };
}

export function compareRoutes(left: Route, right: Route, mode: RouteMode): number {
  const leftObjective = mode === "fewest_hops" ? left.hop_count : left.total_cost;
  const rightObjective = mode === "fewest_hops" ? right.hop_count : right.total_cost;
  return leftObjective - rightObjective || pathKey(left.nodes).localeCompare(pathKey(right.nodes));
}

function yenPaths(
  index: GraphIndex,
  primary: Path,
  mode: RouteMode,
  constraints: RouteConstraints,
  limit: number,
): Path[] {
  const accepted = [primary];
  const acceptedKeys = new Set([pathKey(primary.nodes)]);
  const candidates = new MinHeap<Path>(comparePaths);
  const candidateKeys = new Set<string>();
  let spurSearches = 0;
  const maxHops = primary.nodes.length > 1 ? (primary.nodes.length - 1) * 2 : 0;
  const maxObjective = primary.objective * 2;

  while (accepted.length < limit && spurSearches < MAX_SPUR_SEARCHES) {
    const previous = accepted.at(-1)!;
    for (let spurIndex = 0; spurIndex < previous.nodes.length - 1; spurIndex++) {
      if (spurSearches++ >= MAX_SPUR_SEARCHES) break;
      const root = previous.nodes.slice(0, spurIndex + 1);
      const removedEdges = new Set<string>();
      for (const route of accepted) {
        if (samePrefix(route.nodes, root) && route.nodes[spurIndex + 1]) {
          removedEdges.add(edgeKey(route.nodes[spurIndex]!, route.nodes[spurIndex + 1]!));
        }
      }
      const removedNodes = new Set(root.slice(0, -1));
      const spur = shortestPath(
        index,
        root.at(-1)!,
        accepted[0]!.nodes.at(-1)!,
        mode,
        constraints,
        removedNodes,
        removedEdges,
      );
      if (!spur) continue;
      const nodes = [...root.slice(0, -1), ...spur.nodes];
      const key = pathKey(nodes);
      if (acceptedKeys.has(key) || candidateKeys.has(key) || new Set(nodes).size !== nodes.length)
        continue;
      const path = { nodes, objective: pathObjective(index, nodes, mode) };
      if (nodes.length - 1 > maxHops || path.objective > maxObjective) continue;
      if (candidates.size >= MAX_CANDIDATES) continue;
      candidates.push(path);
      candidateKeys.add(key);
    }

    const next = candidates.pop();
    if (!next) break;
    const key = pathKey(next.nodes);
    candidateKeys.delete(key);
    acceptedKeys.add(key);
    accepted.push(next);
  }
  return accepted;
}

function shortestPath(
  index: GraphIndex,
  source: string,
  target: string,
  mode: RouteMode,
  constraints: RouteConstraints,
  removedNodes: ReadonlySet<string> = new Set(),
  removedEdges: ReadonlySet<string> = new Set(),
): Path | null {
  if (removedNodes.has(source) || removedNodes.has(target)) return null;
  const heap = new MinHeap<Path>(comparePaths);
  heap.push({ nodes: [source], objective: 0 });
  const best = new Map<string, { objective: number; key: string }>();
  best.set(source, { objective: 0, key: source });

  while (heap.size > 0) {
    const current = heap.pop()!;
    const node = current.nodes.at(-1)!;
    const currentKey = pathKey(current.nodes);
    const known = best.get(node);
    if (
      known &&
      (current.objective > known.objective ||
        (current.objective === known.objective && currentKey > known.key))
    )
      continue;
    if (node === target) return current;

    for (const edge of index.outgoing.get(node) ?? []) {
      if (removedEdges.has(edgeKey(edge.source, edge.target)) || removedNodes.has(edge.target))
        continue;
      if (current.nodes.includes(edge.target) || !edgeAllowed(index, edge, constraints)) continue;
      const objective =
        current.objective +
        (mode === "fewest_hops"
          ? 1
          : calculateEdgeCost(edge, index.graph.nodes[edge.target]!).total_cost);
      const nodes = [...current.nodes, edge.target];
      const key = pathKey(nodes);
      const previous = best.get(edge.target);
      if (
        previous &&
        (objective > previous.objective ||
          (objective === previous.objective && key >= previous.key))
      )
        continue;
      best.set(edge.target, { objective, key });
      heap.push({ nodes, objective });
    }
  }
  return null;
}

function edgeAllowed(index: GraphIndex, edge: EdgeData, constraints: RouteConstraints): boolean {
  if (constraints.avoid_low_confidence && edge.evidence_text_only) return false;
  if (constraints.avoid_one_way && edge.edge_type !== "bidirectional") return false;
  return nodeAllowed(index.graph.nodes[edge.target]!, edge.target, constraints);
}

function nodeAllowed(node: GraphNode, id: string, constraints: RouteConstraints): boolean {
  if (constraints.avoid_nodes.includes(id)) return false;
  if (constraints.avoid_deadzone && node.survival_difficulty === "deadzone") return false;
  if (
    constraints.avoid_high_risk &&
    (node.survival_difficulty === "class-4" || node.survival_difficulty === "class-5")
  )
    return false;
  if (
    constraints.avoid_unknown &&
    (node.type === "external" ||
      node.survival_difficulty === null ||
      node.survival_difficulty === "unknown" ||
      node.survival_difficulty === "pending")
  )
    return false;
  return true;
}

function endpointViolation(
  index: GraphIndex,
  id: string,
  constraints: RouteConstraints,
): string | null {
  return nodeAllowed(index.graph.nodes[id]!, id, constraints) ? null : `endpoint_filtered:${id}`;
}

function createRoute(index: GraphIndex, nodes: string[]): Route {
  const steps: RouteStep[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const source = nodes[i]!;
    const target = nodes[i + 1]!;
    const edge = index.getEdge(source, target)!;
    steps.push({
      source,
      target,
      edge,
      confidence: edgeConfidence(edge),
      cost: calculateEdgeCost(edge, index.graph.nodes[target]!),
      descriptions: getEdgeDescriptions(edge, source, target, index.graph.nodes),
    });
  }
  return {
    nodes,
    steps,
    hop_count: steps.length,
    total_cost: steps.reduce((total, step) => total + step.cost.total_cost, 0),
    worst_survival_difficulty: worstDifficulty(
      nodes.slice(1).map((id) => index.graph.nodes[id]!.survival_difficulty),
    ),
    low_confidence_steps: steps.filter((step) => step.confidence === "low").length,
    one_way_steps: steps.filter((step) => step.edge.edge_type !== "bidirectional").length,
  };
}

function worstDifficulty(values: Array<SurvivalDifficulty | null>): SurvivalDifficulty | null {
  const rank: Record<string, number> = {
    habitable: 0,
    "class-0": 0,
    "class-1": 1,
    "class-2": 2,
    unknown: 2,
    pending: 2,
    "class-3": 3,
    "class-4": 4,
    "class-5": 5,
    deadzone: 6,
  };
  let worst: SurvivalDifficulty | null = null;
  let worstRank = -1;
  for (const value of values) {
    const valueRank = value === null ? 2 : (rank[value] ?? 2);
    if (valueRank > worstRank) {
      worst = value;
      worstRank = valueRank;
    }
  }
  return worst;
}

function pathObjective(index: GraphIndex, nodes: string[], mode: RouteMode): number {
  if (mode === "fewest_hops") return nodes.length - 1;
  let total = 0;
  for (let i = 0; i < nodes.length - 1; i++) {
    const edge = index.getEdge(nodes[i]!, nodes[i + 1]!)!;
    total += calculateEdgeCost(edge, index.graph.nodes[nodes[i + 1]!]!).total_cost;
  }
  return total;
}

function emptyConstraints(): RouteConstraints {
  return {
    avoid_nodes: [],
    avoid_deadzone: false,
    avoid_high_risk: false,
    avoid_unknown: false,
    avoid_low_confidence: false,
    avoid_one_way: false,
  };
}

function samePrefix(nodes: string[], prefix: string[]): boolean {
  return prefix.every((node, index) => nodes[index] === node);
}

function pathKey(nodes: string[]): string {
  return nodes.join("\0");
}

function comparePaths(left: Path, right: Path): number {
  return (
    left.objective - right.objective || pathKey(left.nodes).localeCompare(pathKey(right.nodes))
  );
}

class MinHeap<T> {
  private readonly values: T[] = [];
  constructor(private readonly compare: (left: T, right: T) => number) {}
  get size(): number {
    return this.values.length;
  }
  push(value: T): void {
    this.values.push(value);
    let index = this.values.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.compare(this.values[parent]!, value) <= 0) break;
      this.values[index] = this.values[parent]!;
      index = parent;
    }
    this.values[index] = value;
  }
  pop(): T | undefined {
    const first = this.values[0];
    const last = this.values.pop();
    if (this.values.length === 0 || last === undefined) return first;
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      if (left >= this.values.length) break;
      const right = left + 1;
      const child =
        right < this.values.length && this.compare(this.values[right]!, this.values[left]!) < 0
          ? right
          : left;
      if (this.compare(last, this.values[child]!) <= 0) break;
      this.values[index] = this.values[child]!;
      index = child;
    }
    this.values[index] = last;
    return first;
  }
}
