import { createHash } from "node:crypto";
import type { EdgeData, GraphData, GraphNode, GraphStats, LevelParsedData } from "../domain/models";

function nodeType(id: string): GraphNode["type"] {
  return id.startsWith("level-") ? "standard" : id.startsWith("sub-layer-") ? "sublayer" : "other";
}

function stronglyConnectedComponents(nodes: string[], edges: EdgeData[]): number {
  const adjacency = new Map(nodes.map((id) => [id, [] as string[]]));
  const reverse = new Map(nodes.map((id) => [id, [] as string[]]));
  for (const edge of edges) {
    adjacency.get(edge.source)?.push(edge.target);
    reverse.get(edge.target)?.push(edge.source);
  }
  const visited = new Set<string>();
  const order: string[] = [];
  const visit = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    for (const next of adjacency.get(id) ?? []) visit(next);
    order.push(id);
  };
  nodes.forEach(visit);
  visited.clear();
  let count = 0;
  const mark = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    for (const next of reverse.get(id) ?? []) mark(next);
  };
  for (const id of order.reverse())
    if (!visited.has(id)) {
      count++;
      mark(id);
    }
  return count;
}

export function buildGraph(levels: LevelParsedData[], crawledOnly = false): GraphData {
  const levelMap = new Map(levels.map((level) => [level.id, level]));
  const nodes: Record<string, GraphNode> = {};
  for (const level of [...levels].sort((a, b) => a.id.localeCompare(b.id)))
    nodes[level.id] = {
      title: level.title,
      url: level.url,
      type: nodeType(level.id),
      survival_difficulty: level.survival_difficulty,
      entity_count: level.entity_count,
    };
  type Evidence = {
    exit: boolean;
    entrance: boolean;
    textOnly: boolean;
    exitMethods: string[];
    entranceMethods: string[];
  };
  const evidence = new Map<string, Evidence>();
  const ensure = (source: string, target: string) => {
    const key = `${source}\0${target}`;
    let value = evidence.get(key);
    if (!value) {
      value = {
        exit: false,
        entrance: false,
        textOnly: true,
        exitMethods: [],
        entranceMethods: [],
      };
      evidence.set(key, value);
    }
    return value;
  };
  for (const level of levels) {
    for (const connection of level.exits) {
      const item = ensure(level.id, connection.target);
      item.exit = true;
      item.textOnly &&= connection.is_text_only;
      if (!item.exitMethods.includes(connection.method)) item.exitMethods.push(connection.method);
    }
    for (const connection of level.entrances) {
      const item = ensure(connection.target, level.id);
      item.entrance = true;
      item.textOnly &&= connection.is_text_only;
      if (!item.entranceMethods.includes(connection.method))
        item.entranceMethods.push(connection.method);
    }
  }
  const directed = new Set(evidence.keys());
  const edges: EdgeData[] = [];
  for (const [key, value] of [...evidence].sort(([a], [b]) => a.localeCompare(b))) {
    const [source, target] = key.split("\0");
    if (crawledOnly && (!levelMap.has(source) || !levelMap.has(target))) continue;
    for (const id of [source, target])
      if (!nodes[id])
        nodes[id] = {
          title: `(未爬取) ${id}`,
          url: "",
          type: "external",
          survival_difficulty: null,
          entity_count: "unknown",
        };
    edges.push({
      source,
      target,
      edge_type: directed.has(`${target}\0${source}`)
        ? "bidirectional"
        : value.exit
          ? "exit_only"
          : "entrance_only",
      evidence_exit: value.exit,
      evidence_entrance: value.entrance,
      evidence_text_only: value.textOnly,
      exit_methods: value.exitMethods,
      entrance_methods: value.entranceMethods,
    });
  }
  const nodeIds = Object.keys(nodes).sort();
  const bidirectional = edges.filter((edge) => edge.edge_type === "bidirectional").length;
  const stats: GraphStats = {
    node_count: nodeIds.length,
    edge_count: edges.length,
    strongly_connected_components: stronglyConnectedComponents(nodeIds, edges),
    bidirectional_edges_count: bidirectional,
    bidirectional_edges_ratio: edges.length ? bidirectional / edges.length : 0,
    one_way_edges_count: edges.length - bidirectional,
  };
  return { nodes: Object.fromEntries(nodeIds.map((id) => [id, nodes[id]])), edges, stats };
}

export function corpusFingerprint(levels: LevelParsedData[]): string {
  const stable = [...levels]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((level) => ({
      ...level,
      entrances: [...level.entrances].sort((a, b) => a.target.localeCompare(b.target)),
      exits: [...level.exits].sort((a, b) => a.target.localeCompare(b.target)),
    }));
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex");
}
