import type { EdgeData, GraphData, GraphNode, GraphStats, LevelParsedData } from "./models";

function nodeType(id: string): GraphNode["type"] {
  if (id.startsWith("level-")) return "standard";
  if (id.startsWith("sub-layer-")) return "sublayer";
  return "other";
}

export function computeGraphStats(
  nodeIds: string[],
  edges: readonly EdgeData[],
): GraphStats {
  const bidirectionalCount = edges.filter((edge) => edge.edge_type === "bidirectional").length;
  return {
    node_count: nodeIds.length,
    edge_count: edges.length,
    strongly_connected_components: countStronglyConnectedComponents(nodeIds, edges),
    bidirectional_edges_count: bidirectionalCount,
    bidirectional_edges_ratio: edges.length === 0 ? 0 : bidirectionalCount / edges.length,
    one_way_edges_count: edges.length - bidirectionalCount,
  };
}

export function buildGraph(
  levels: readonly LevelParsedData[],
  options: { crawled_only?: boolean } = {},
): GraphData {
  const levelMap = new Map(levels.map((level) => [level.id, level]));
  const nodes: Record<string, GraphNode> = {};
  for (const level of levels) {
    nodes[level.id] = {
      title: level.title,
      url: level.url,
      type: nodeType(level.id),
      survival_difficulty: level.survival_difficulty,
      entity_count: level.entity_count,
    };
  }

  type Evidence = {
    exit_link: boolean;
    entrance_link: boolean;
    text_only: boolean;
    exit_methods: string[];
    entrance_methods: string[];
  };
  const evidence = new Map<string, Evidence>();
  const ensure = (source: string, target: string): Evidence => {
    const key = `${source}\0${target}`;
    let item = evidence.get(key);
    if (!item) {
      item = {
        exit_link: false,
        entrance_link: false,
        text_only: true,
        exit_methods: [],
        entrance_methods: [],
      };
      evidence.set(key, item);
    }
    return item;
  };

  for (const level of levels) {
    for (const connection of level.exits) {
      const item = ensure(level.id, connection.target);
      item.exit_link = true;
      item.text_only &&= connection.is_text_only;
      item.exit_methods.push(connection.method);
    }
    for (const connection of level.entrances) {
      const item = ensure(connection.target, level.id);
      item.entrance_link = true;
      item.text_only &&= connection.is_text_only;
      item.entrance_methods.push(connection.method);
    }
  }

  const confirmed = new Set<string>();
  for (const key of evidence.keys()) {
    const [source, target] = key.split("\0") as [string, string];
    if (options.crawled_only && (!levelMap.has(source) || !levelMap.has(target))) continue;
    confirmed.add(key);
    for (const id of [source, target]) {
      if (!nodes[id]) {
        nodes[id] = {
          title: `(未爬取) ${id}`,
          url: "",
          type: "external",
          survival_difficulty: null,
          entity_count: "unknown",
        };
      }
    }
  }

  const edges: EdgeData[] = [];
  for (const [key, item] of evidence) {
    if (!confirmed.has(key)) continue;
    const [source, target] = key.split("\0") as [string, string];
    const reverse = `${target}\0${source}`;
    edges.push({
      source,
      target,
      edge_type: confirmed.has(reverse)
        ? "bidirectional"
        : item.exit_link
          ? "exit_only"
          : "entrance_only",
      evidence_exit: item.exit_link,
      evidence_entrance: item.entrance_link,
      evidence_text_only: item.text_only,
      exit_methods: [...new Set(item.exit_methods)],
      entrance_methods: [...new Set(item.entrance_methods)],
    });
  }

  const stats = computeGraphStats(Object.keys(nodes), edges);

  return { nodes, edges, stats };
}

function countStronglyConnectedComponents(nodeIds: string[], edges: readonly EdgeData[]): number {
  const outgoing = new Map(nodeIds.map((id) => [id, [] as string[]]));
  for (const edge of edges) outgoing.get(edge.source)?.push(edge.target);

  let index = 0;
  let count = 0;
  const indices = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();

  const visit = (node: string): void => {
    indices.set(node, index);
    lowLinks.set(node, index++);
    stack.push(node);
    onStack.add(node);

    for (const next of outgoing.get(node) ?? []) {
      if (!indices.has(next)) {
        visit(next);
        lowLinks.set(node, Math.min(lowLinks.get(node)!, lowLinks.get(next)!));
      } else if (onStack.has(next)) {
        lowLinks.set(node, Math.min(lowLinks.get(node)!, indices.get(next)!));
      }
    }

    if (lowLinks.get(node) !== indices.get(node)) return;
    while (stack.length > 0) {
      const popped = stack.pop()!;
      onStack.delete(popped);
      if (popped === node) break;
    }
    count++;
  };

  for (const node of nodeIds) if (!indices.has(node)) visit(node);
  return count;
}
