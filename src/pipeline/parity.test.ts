import { describe, expect, it } from "vitest";
import type { EdgeData, GraphData } from "../domain/models";
import type { ParityAllowlistEntry } from "./parity-allowlist";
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
const edge: EdgeData = {
  source: "a",
  target: "a",
  edge_type: "bidirectional",
  evidence_exit: true,
  evidence_entrance: true,
  evidence_text_only: false,
  exit_methods: ["door"],
  entrance_methods: ["door"],
};
const unused: ParityAllowlistEntry = {
  kind: "node",
  direction: "python-only",
  source_page: "level-unused",
  target: "level-unused",
  classification: "python_unicode_boundary_false_positive",
  rationale: "Reviewed false positive that should have matched.",
};

const compare = (expected: GraphData, actual: GraphData, allowlist: ParityAllowlistEntry[] = []) =>
  compareGraphs(expected, actual, allowlist);

describe("graph parity", () => {
  it("reports semantic stat changes", () => {
    expect(compare(graph, structuredClone(graph)).equal).toBe(true);
    const changed = structuredClone(graph);
    changed.stats.strongly_connected_components = 2;
    expect(compare(graph, changed)).toMatchObject({
      equal: false,
      stats: { strongly_connected_components: { expected: 1, actual: 2 } },
    });
  });

  it("rejects duplicate directed edges", () => {
    const expected = structuredClone(graph);
    expected.edges = [edge];
    expected.stats = {
      node_count: 1,
      edge_count: 1,
      strongly_connected_components: 1,
      bidirectional_edges_count: 1,
      bidirectional_edges_ratio: 1,
      one_way_edges_count: 0,
    };
    const actual = structuredClone(expected);
    actual.edges.push(structuredClone(edge));
    expect(compare(expected, actual)).toMatchObject({ equal: false, edges: { changed: ["a\0a"] } });
  });

  it("compares edge payloads without global CDATA canonicalization", () => {
    const expected = structuredClone(graph);
    expected.edges = [edge];
    expected.stats.edge_count = 1;
    expected.stats.bidirectional_edges_count = 1;
    expected.stats.bidirectional_edges_ratio = 1;
    const actual = structuredClone(expected);
    actual.edges[0].exit_methods = ["door //<![CDATA[payload drift"];
    expect(compare(expected, actual)).toMatchObject({ equal: false, edges: { changed: ["a\0a"] } });
  });

  it("rejects stale and malformed allowlist entries", () => {
    expect(compare(graph, structuredClone(graph), [unused])).toMatchObject({
      equal: false,
      applied_allowlist: [],
      allowlist_errors: [expect.stringContaining("Unused allowlist entry")],
    });
    const malformed = { ...unused, source_page: "", rationale: "bad" };
    expect(compare(graph, structuredClone(graph), [malformed]).allowlist_errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Invalid source_page"),
        expect.stringContaining("Invalid rationale"),
      ]),
    );
  });

  it("reports only allowlist entries that matched an exact difference", () => {
    const expected = structuredClone(graph);
    expected.nodes["level-unused"] = structuredClone(expected.nodes.a);
    expected.stats.node_count = 2;
    expected.stats.strongly_connected_components = 2;
    expect(compare(expected, graph, [unused])).toMatchObject({
      equal: true,
      applied_allowlist: [unused],
      allowlist_errors: [],
    });
  });
});
