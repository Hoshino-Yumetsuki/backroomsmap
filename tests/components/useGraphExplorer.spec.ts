import { afterEach, describe, expect, it, vi } from "vitest";
import { useGraphExplorer } from "~/composables/useGraphExplorer";

const payload = {
  nodes: {
    a: {
      title: "A",
      url: "",
      type: "standard" as const,
      survival_difficulty: "class-0",
      entity_count: "none",
    },
    b: {
      title: "B",
      url: "",
      type: "standard" as const,
      survival_difficulty: "class-1",
      entity_count: "few",
    },
  },
  edges: [
    {
      source: "a",
      target: "b",
      edge_type: "exit_only" as const,
      evidence_exit: true,
      evidence_entrance: false,
      evidence_text_only: false,
      exit_methods: ["walk"],
      entrance_methods: [],
    },
  ],
  stats: {
    node_count: 2,
    edge_count: 1,
    strongly_connected_components: 2,
    bidirectional_edges_count: 0,
    bidirectional_edges_ratio: 0,
    one_way_edges_count: 1,
  },
};

afterEach(() => vi.unstubAllGlobals());

describe("useGraphExplorer", () => {
  it("loads, plans, and projects route node/edge highlights", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => payload }));
    const explorer = useGraphExplorer();
    await explorer.load();
    explorer.setEndpoint("source", "a");
    explorer.setEndpoint("target", "b");
    explorer.plan();
    expect(explorer.routeResult.value?.status).toBe("ok");
    expect(explorer.routeNodeIds.value).toEqual(new Set(["a", "b"]));
    expect(explorer.routeEdgeKeys.value).toEqual(new Set(["a→b"]));
  });

  it("reports fetch errors, HTML fallbacks, and rejects ambiguous parallel directed edges", async () => {
    const explorer = useGraphExplorer();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    await explorer.load();
    expect(explorer.error.value).toContain("HTTP 404");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        headers: new Headers({ "content-type": "text/html" }),
        json: async () => {
          throw new Error("should not parse HTML as JSON");
        },
      }),
    );
    await explorer.load();
    expect(explorer.error.value).toContain("Vite 开发端口");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ...payload, edges: [payload.edges[0], payload.edges[0]] }),
      }),
    );
    await explorer.load();
    expect(explorer.error.value).toContain("重复有向连接");
  });

  it("returns an invalid request before endpoints are selected", () => {
    const explorer = useGraphExplorer();
    explorer.plan();
    expect(explorer.routeResult.value).toEqual({
      status: "invalid_request",
      reason: "请先选择起点与目标层级。",
    });
  });
});
