import { describe, expect, it } from "vitest";
import type { GraphData } from "../domain/models";
import { compareGraphs } from "./parity";

const graph: GraphData = {
  nodes: {
    a: { title: "A", url: "", type: "other", survival_difficulty: null, entity_count: "unknown" },
  },
  edges: [],
  stats: {
    node_count: 1,
    edge_count: 0,
    strongly_connected_components: 1,
    bidirectional_edges_count: 0,
    bidirectional_edges_ratio: 0,
    one_way_edges_count: 0,
  },
};

describe("graph parity", () => {
  it("reports semantic node, edge and stat changes", () => {
    expect(compareGraphs(graph, structuredClone(graph)).equal).toBe(true);
    const changed = structuredClone(graph);
    changed.stats.edge_count = 1;
    expect(compareGraphs(graph, changed)).toMatchObject({
      equal: false,
      stats: { edge_count: { expected: 0, actual: 1 } },
    });
  });
});
