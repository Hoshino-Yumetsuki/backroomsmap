import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import RouteComparison from "~/components/RouteComparison.vue";

const edge = {
  source: "level-0",
  target: "level-1",
  edge_type: "exit_only" as const,
  evidence_exit: true,
  evidence_entrance: false,
  evidence_text_only: true,
  exit_methods: ["沿北侧走廊切出。"],
  entrance_methods: [],
};

const route = {
  mode: "safest" as const,
  nodes: ["level-0", "level-1"],
  steps: [
    {
      source: "level-0",
      target: "level-1",
      edge,
      confidence: "low" as const,
      cost: { travel_cost: 1, survival_cost: 2, entity_cost: 2, total_cost: 5 },
      descriptions: [{ label: "出口记录", text: "沿北侧走廊切出。" }],
    },
  ],
  hop_count: 1,
  total_cost: 5,
  worst_survival_difficulty: "class-2",
  low_confidence_steps: 1,
  one_way_steps: 1,
};

describe("RouteComparison", () => {
  it("renders route metrics and exposes textual focus controls", async () => {
    const wrapper = mount(RouteComparison, {
      props: {
        routes: [route],
        activeIndex: 0,
        nodes: { "level-0": { title: "Level 0" }, "level-1": { title: "Level 1" } },
      },
    });
    expect(wrapper.text()).toContain("总风险");
    expect(wrapper.text()).toContain("沿北侧走廊切出。");
    expect(wrapper.text()).toContain("低可信");
    expect(wrapper.get(".route-tabs button").attributes("aria-pressed")).toBe("true");
    await wrapper.get(".route-tabs button").trigger("click");
    expect(wrapper.emitted("select")?.[0]).toEqual([0]);
    await wrapper.get(".route-steps button").trigger("click");
    expect(wrapper.emitted("focus")?.[0]).toEqual(["level-1"]);
  });
});
