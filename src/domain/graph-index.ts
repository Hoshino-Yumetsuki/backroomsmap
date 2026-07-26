import type { EdgeData, GraphData, GraphNode } from "./models";

export interface GraphIndex {
  graph: GraphData;
  outgoing: ReadonlyMap<string, readonly EdgeData[]>;
  incoming: ReadonlyMap<string, readonly EdgeData[]>;
  edge_lookup: ReadonlyMap<string, EdgeData>;
  scc_by_node: ReadonlyMap<string, number>;
  getEdge(source: string, target: string): EdgeData | undefined;
}

export function edgeKey(source: string, target: string): string {
  return `${source}\0${target}`;
}

export function createGraphIndex(graph: GraphData): GraphIndex {
  const outgoing = new Map<string, EdgeData[]>();
  const incoming = new Map<string, EdgeData[]>();
  const edgeLookup = new Map<string, EdgeData>();
  for (const id of Object.keys(graph.nodes)) {
    outgoing.set(id, []);
    incoming.set(id, []);
  }
  for (const edge of graph.edges) {
    outgoing.get(edge.source)?.push(edge);
    incoming.get(edge.target)?.push(edge);
    edgeLookup.set(edgeKey(edge.source, edge.target), edge);
  }
  for (const edges of [...outgoing.values(), ...incoming.values()]) {
    edges.sort(
      (left, right) =>
        left.source.localeCompare(right.source) || left.target.localeCompare(right.target),
    );
  }

  const sccByNode = calculateScc(graph.nodes, outgoing);
  return {
    graph,
    outgoing,
    incoming,
    edge_lookup: edgeLookup,
    scc_by_node: sccByNode,
    getEdge: (source, target) => edgeLookup.get(edgeKey(source, target)),
  };
}

function calculateScc(
  nodes: Record<string, GraphNode>,
  outgoing: ReadonlyMap<string, readonly EdgeData[]>,
): Map<string, number> {
  let nextIndex = 0;
  let component = 0;
  const indices = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const result = new Map<string, number>();

  const visit = (node: string): void => {
    indices.set(node, nextIndex);
    lowLinks.set(node, nextIndex++);
    stack.push(node);
    onStack.add(node);

    for (const edge of outgoing.get(node) ?? []) {
      const target = edge.target;
      if (!indices.has(target)) {
        visit(target);
        lowLinks.set(node, Math.min(lowLinks.get(node)!, lowLinks.get(target)!));
      } else if (onStack.has(target)) {
        lowLinks.set(node, Math.min(lowLinks.get(node)!, indices.get(target)!));
      }
    }

    if (lowLinks.get(node) !== indices.get(node)) return;
    while (stack.length > 0) {
      const popped = stack.pop()!;
      onStack.delete(popped);
      result.set(popped, component);
      if (popped === node) break;
    }
    component++;
  };

  for (const node of Object.keys(nodes).sort()) if (!indices.has(node)) visit(node);
  return result;
}
