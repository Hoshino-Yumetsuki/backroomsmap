import type { GraphNode } from "./models";

const TITLE_SUFFIXES = [" - The Backrooms中文维基", " - Backrooms Wiki CN"];

export function cleanTitle(title: string): string {
  return TITLE_SUFFIXES.reduce((value, suffix) => value.replaceAll(suffix, ""), title);
}

export interface NodeSearchCandidate {
  id: string;
  title: string;
}

export function searchNodes(
  query: string,
  nodes: Readonly<Record<string, GraphNode>>,
  limit = 10,
): NodeSearchCandidate[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const direct = directNodeId(q, nodes);
  if (direct) return [candidate(direct, nodes)];

  const matches: NodeSearchCandidate[] = [];
  for (const [id, info] of Object.entries(nodes)) {
    const title = cleanTitle(info.title).toLowerCase();
    if (q === title || q === id) return [candidate(id, nodes)];
    if (q.includes(id) || id.includes(q) || title.includes(q)) matches.push(candidate(id, nodes));
  }
  return matches.sort((left, right) => left.id.localeCompare(right.id)).slice(0, limit);
}

export function resolveNodeCandidates(
  query: string,
  nodes: Readonly<Record<string, GraphNode>>,
  limit = 10,
): NodeSearchCandidate[] {
  return searchNodes(query, nodes, limit);
}

function directNodeId(query: string, nodes: Readonly<Record<string, GraphNode>>): string | null {
  if (nodes[query]) return query;
  const normalized = query.replace(/\s+/g, "-");
  if (nodes[normalized]) return normalized;
  const match = /^(?:level|层级)\s*[-\s]?\s*(.+)$/i.exec(query);
  if (!match) return null;
  const suffix = match[1]!.trim().toLowerCase();
  for (const id of [`level-${suffix}`, `level-c-${suffix}`]) if (nodes[id]) return id;
  return null;
}

function candidate(id: string, nodes: Readonly<Record<string, GraphNode>>): NodeSearchCandidate {
  return { id, title: cleanTitle(nodes[id]?.title ?? id) };
}
