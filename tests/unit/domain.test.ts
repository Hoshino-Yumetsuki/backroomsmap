import { describe, expect, it } from "vitest";
import { buildGraph } from "../../src/domain/graph-builder";
import { createGraphIndex } from "../../src/domain/graph-index";
import type {
  EdgeData,
  GraphData,
  GraphNode,
  LevelParsedData,
  RouteConstraints,
} from "../../src/domain/models";
import { normalizeLevelId } from "../../src/domain/normalize";
import { searchNodes } from "../../src/domain/node-search";
import { planRoutes } from "../../src/domain/path-planner";
import { calculateEdgeCost, edgeConfidence } from "../../src/domain/risk";
import { extractRelevantMethod, getEdgeDescriptions } from "../../src/domain/route-description";
import {
  graphDataSchema,
  levelParsedDataSchema,
  routeRequestSchema,
} from "../../src/domain/schemas";

const noConstraints: RouteConstraints = {
  avoid_nodes: [],
  avoid_deadzone: false,
  avoid_high_risk: false,
  avoid_unknown: false,
  avoid_low_confidence: false,
  avoid_one_way: false,
};

function level(id: string, overrides: Partial<LevelParsedData> = {}): LevelParsedData {
  return {
    id,
    url: `/${id}`,
    title: id,
    survival_difficulty: "class-1",
    entity_count: "none",
    entrances_text: "",
    exits_text: "",
    entrances: [],
    exits: [],
    ...overrides,
  };
}

function node(overrides: Partial<GraphNode> = {}): GraphNode {
  return {
    title: "node",
    url: "",
    type: "standard",
    survival_difficulty: "class-1",
    entity_count: "none",
    ...overrides,
  };
}

function edge(source: string, target: string, overrides: Partial<EdgeData> = {}): EdgeData {
  return {
    source,
    target,
    edge_type: "bidirectional",
    evidence_exit: true,
    evidence_entrance: true,
    evidence_text_only: false,
    exit_methods: [],
    entrance_methods: [],
    ...overrides,
  };
}

function graph(nodes: Record<string, GraphNode>, edges: EdgeData[]): GraphData {
  return {
    nodes,
    edges,
    stats: {
      node_count: Object.keys(nodes).length,
      edge_count: edges.length,
      strongly_connected_components: 0,
      bidirectional_edges_count: 0,
      bidirectional_edges_ratio: 0,
      one_way_edges_count: 0,
    },
  };
}

function routes(
  data: GraphData,
  source: string,
  target: string,
  mode: "fewest_hops" | "safest" = "fewest_hops",
  constraints = noConstraints,
  max_routes = 3,
) {
  return planRoutes(createGraphIndex(data), { source, target, mode, constraints, max_routes });
}

describe("schemas", () => {
  it("applies parsed-level and route defaults", () => {
    expect(levelParsedDataSchema.parse({ id: "a", url: "/a", title: "A" })).toMatchObject({
      survival_difficulty: null,
      entity_count: "unknown",
      entrances_text: "",
      exits_text: "",
      entrances: [],
      exits: [],
    });
    expect(routeRequestSchema.parse({ source: "a", target: "b", mode: "safest" })).toEqual({
      source: "a",
      target: "b",
      mode: "safest",
      constraints: noConstraints,
      max_routes: 3,
    });
  });

  it("rejects unexpected graph keys", () => {
    const valid = graph({ a: node() }, [edge("a", "a")]);
    expect(graphDataSchema.safeParse({ ...valid, unexpected: true }).success).toBe(false);
    expect(
      graphDataSchema.safeParse({ ...valid, nodes: { a: { ...node(), unexpected: true } } })
        .success,
    ).toBe(false);
    expect(
      graphDataSchema.safeParse({ ...valid, edges: [{ ...edge("a", "a"), unexpected: true }] })
        .success,
    ).toBe(false);
    expect(
      graphDataSchema.safeParse({
        ...valid,
        stats: { ...valid.stats, unexpected: true },
      }).success,
    ).toBe(false);
  });

  it("rejects malformed graph and route inputs", () => {
    const valid = graph({ a: node() }, []);
    expect(
      graphDataSchema.safeParse({
        ...valid,
        edges: [{ source: "a", target: "b", edge_type: "sideways" }],
      }).success,
    ).toBe(false);
    expect(
      graphDataSchema.safeParse({
        ...valid,
        nodes: { a: { ...node(), position: { x: "bad", y: 0 } } },
      }).success,
    ).toBe(false);
    expect(routeRequestSchema.safeParse({ source: "", target: "b", mode: "safest" }).success).toBe(
      false,
    );
    expect(
      routeRequestSchema.safeParse({ source: "a", target: "b", mode: "fastest" }).success,
    ).toBe(false);
    expect(
      routeRequestSchema.safeParse({ source: "a", target: "b", mode: "safest", max_routes: 6 })
        .success,
    ).toBe(false);
    expect(
      routeRequestSchema.safeParse({
        source: "a",
        target: "b",
        mode: "safest",
        constraints: { avoid_unknown: "yes" },
      }).success,
    ).toBe(false);
  });
});

describe("normalizer", () => {
  it("ports canonical aliases, URL and rejection behavior", () => {
    expect(normalizeLevelId("Level 0")).toBe("level-0");
    expect(normalizeLevelId("level-0.1")).toBe("level-0-1");
    expect(normalizeLevelId("http://x/old:old:level-61")).toBe("level-61");
    expect(normalizeLevelId("Unnumbered Level - Remords")).toBe("unnumbered-remords");
    expect(normalizeLevelId("the-lobby")).toBe("level-0");
    expect(normalizeLevelId("fragment:level-5-1")).toBeNull();
    expect(normalizeLevelId("theme%20dark")).toBeNull();
  });
});

describe("graph builder and index", () => {
  it("preserves direction, evidence, external nodes and SCC", () => {
    const data = buildGraph([
      level("a", {
        exits: [
          { target: "b", method: "first", is_text_only: false },
          { target: "b", method: "first", is_text_only: false },
        ],
      }),
      level("b", {
        exits: [
          { target: "a", method: "back", is_text_only: true },
          { target: "external", method: "out", is_text_only: true },
        ],
      }),
    ]);
    expect(data.nodes.external?.type).toBe("external");
    expect(data.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "a",
          target: "b",
          edge_type: "bidirectional",
          exit_methods: ["first"],
        }),
        expect.objectContaining({ source: "b", target: "a", edge_type: "bidirectional" }),
        expect.objectContaining({
          source: "b",
          target: "external",
          edge_type: "exit_only",
          evidence_text_only: true,
        }),
      ]),
    );
    expect(data.stats.strongly_connected_components).toBe(2);
    const index = createGraphIndex(data);
    expect(index.outgoing.get("external")).toEqual([]);
    expect(index.incoming.get("external")?.map((item) => item.source)).toEqual(["b"]);
    expect(index.scc_by_node.get("a")).toBe(index.scc_by_node.get("b"));
    expect(index.scc_by_node.get("external")).not.toBe(index.scc_by_node.get("a"));
  });

  it("drops external transitions in crawled-only mode", () => {
    const data = buildGraph(
      [level("a", { exits: [{ target: "external", method: "", is_text_only: false }] })],
      { crawled_only: true },
    );
    expect(data.edges).toEqual([]);
    expect(data.nodes.external).toBeUndefined();
  });
});

describe("risk, search and descriptions", () => {
  it("returns exact cost components without confidence penalties", () => {
    const textOnly = edge("a", "b", {
      edge_type: "exit_only",
      evidence_exit: true,
      evidence_entrance: false,
      evidence_text_only: true,
    });
    const cost = calculateEdgeCost(
      textOnly,
      node({ survival_difficulty: "class-4", entity_count: "many" }),
    );
    expect(cost).toEqual({ travel_cost: 1.5, survival_cost: 5, entity_cost: 2.5, total_cost: 9 });
    expect(edgeConfidence(textOnly)).toBe("low");
    expect(
      calculateEdgeCost(
        { ...textOnly, evidence_text_only: false },
        node({ survival_difficulty: "class-4", entity_count: "many" }),
      ),
    ).toEqual(cost);
  });

  it("returns stable ambiguous search candidates", () => {
    const nodes = {
      "level-1": node({ title: "The Hub - Backrooms Wiki CN" }),
      "level-2": node({ title: "Hub Annex" }),
    };
    expect(searchNodes("Level 1", nodes).map((item) => item.id)).toEqual(["level-1"]);
    expect(searchNodes("hub", nodes).map((item) => item.id)).toEqual(["level-1", "level-2"]);
  });

  it("extracts relevant route text and falls back to titles", () => {
    expect(
      extractRelevantMethod("从 Level 1 的门可到达 Level 2。其他。", "level-1", "level-2", true),
    ).toContain("Level 2");
    expect(extractRelevantMethod("Level 2", "level-1", "level-2", true)).toBeNull();
    expect(
      getEdgeDescriptions(edge("a", "b"), "a", "b", {
        a: node({ title: "A" }),
        b: node({ title: "B" }),
      }),
    ).toEqual([{ label: "路径", text: "通过 A 可到达 B（列表式连接）" }]);
  });
});

describe("path planner", () => {
  it("uses directed BFS and stable lexicographic ties", () => {
    const data = graph({ a: node(), b: node(), c: node(), d: node() }, [
      edge("a", "c"),
      edge("c", "d"),
      edge("a", "b"),
      edge("b", "d"),
    ]);
    const result = routes(data, "a", "d");
    expect(result.status).toBe("ok");
    if (result.status === "ok")
      expect(result.routes.map((route) => route.nodes)).toEqual([
        ["a", "b", "d"],
        ["a", "c", "d"],
      ]);
    expect(routes(data, "d", "a")).toEqual({ status: "unreachable", reason: "graph_disconnected" });
  });

  it("chooses a longer safer route and excludes source risk", () => {
    const data = graph(
      {
        a: node({ survival_difficulty: "deadzone" }),
        b: node({ survival_difficulty: "class-5" }),
        c: node({ survival_difficulty: "class-0" }),
        d: node({ survival_difficulty: "class-0" }),
      },
      [edge("a", "b"), edge("b", "d"), edge("a", "c"), edge("c", "d")],
    );
    const safest = routes(data, "a", "d", "safest");
    expect(safest.status).toBe("ok");
    if (safest.status === "ok") {
      expect(safest.routes[0]?.nodes).toEqual(["a", "c", "d"]);
      expect(safest.routes[0]?.total_cost).toBe(2);
      expect(
        safest.routes[0]?.steps.every(
          (step) =>
            step.cost.travel_cost + step.cost.survival_cost + step.cost.entity_cost ===
            step.cost.total_cost,
        ),
      ).toBe(true);
    }
  });

  it("applies every hard filter and rejects filtered endpoints", () => {
    const endpointCases: Array<[Partial<RouteConstraints>, GraphNode]> = [
      [{ avoid_nodes: ["b"] }, node()],
      [{ avoid_deadzone: true }, node({ survival_difficulty: "deadzone" })],
      [{ avoid_high_risk: true }, node({ survival_difficulty: "class-5" })],
      [{ avoid_unknown: true }, node({ survival_difficulty: null, type: "external" })],
    ];
    for (const [constraint, destination] of endpointCases) {
      const data = graph({ a: node(), b: destination }, [edge("a", "b")]);
      expect(
        routes(data, "a", "b", "fewest_hops", { ...noConstraints, ...constraint }).status,
      ).toBe("invalid_request");
    }

    const edgeCases: Array<[Partial<RouteConstraints>, Partial<EdgeData>]> = [
      [{ avoid_low_confidence: true }, { evidence_text_only: true, evidence_entrance: false }],
      [{ avoid_one_way: true }, { edge_type: "exit_only" }],
    ];
    for (const [constraint, edgeOverride] of edgeCases) {
      const data = graph({ a: node(), b: node() }, [edge("a", "b", edgeOverride)]);
      expect(routes(data, "a", "b", "fewest_hops", { ...noConstraints, ...constraint })).toEqual({
        status: "unreachable",
        reason: "filtered_disconnection",
      });
    }
  });

  it("distinguishes endpoint errors, source identity and unreachable causes", () => {
    const connected = graph({ a: node(), b: node({ survival_difficulty: "class-5" }), c: node() }, [
      edge("a", "b"),
      edge("b", "c"),
    ]);
    expect(routes(connected, "missing", "c")).toEqual({
      status: "invalid_request",
      reason: "unknown_endpoint",
    });
    const same = routes(connected, "a", "a");
    expect(same.status).toBe("ok");
    if (same.status === "ok")
      expect(same.routes[0]).toMatchObject({ nodes: ["a"], hop_count: 0, total_cost: 0 });
    const filtered = routes(connected, "a", "c", "fewest_hops", {
      ...noConstraints,
      avoid_high_risk: true,
    });
    expect(filtered).toEqual({ status: "unreachable", reason: "filtered_disconnection" });
    const disconnected = graph({ a: node(), b: node() }, []);
    expect(routes(disconnected, "a", "b")).toEqual({
      status: "unreachable",
      reason: "graph_disconnected",
    });
  });

  it("returns unique loopless bounded Yen alternatives", () => {
    const nodes: Record<string, GraphNode> = { a: node(), z: node() };
    const edges: EdgeData[] = [];
    for (let i = 0; i < 8; i++) {
      const mid = `m${i}`;
      nodes[mid] = node();
      edges.push(edge("a", mid), edge(mid, "z"));
    }
    const result = routes(graph(nodes, edges), "a", "z", "fewest_hops", noConstraints, 99);
    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.routes).toHaveLength(5);
      expect(new Set(result.routes.map((route) => route.nodes.join("/"))).size).toBe(5);
      expect(result.routes.every((route) => new Set(route.nodes).size === route.nodes.length)).toBe(
        true,
      );
      expect(result.routes.map((route) => route.nodes[1])).toEqual(["m0", "m1", "m2", "m3", "m4"]);
    }
  });

  it("rejects alternatives beyond primary hop and cost bounds", () => {
    const data = graph(
      {
        a: node(),
        b: node(),
        z: node(),
        c: node(),
        d: node(),
        e: node({ survival_difficulty: "deadzone" }),
      },
      [
        edge("a", "b"),
        edge("b", "z"),
        edge("a", "c"),
        edge("c", "d"),
        edge("d", "z"),
        edge("a", "e"),
        edge("e", "z"),
      ],
    );
    const safest = routes(data, "a", "z", "safest", noConstraints, 5);
    expect(safest.status).toBe("ok");
    if (safest.status === "ok")
      expect(safest.routes.map((route) => route.nodes)).toEqual([
        ["a", "b", "z"],
        ["a", "c", "d", "z"],
      ]);
  });
});
