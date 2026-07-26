import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import type { GraphNode } from "~/types/domain";
import NavigationPanel from "~/components/NavigationPanel.vue";

const nodes: Record<string, GraphNode> = {
  "level-0": {
    title: "Level 0",
    url: "",
    type: "standard",
    survival_difficulty: "class-1",
    entity_count: "few",
  },
  "level-1": {
    title: "Level 1",
    url: "",
    type: "standard",
    survival_difficulty: "class-2",
    entity_count: "some",
  },
};

describe("NavigationPanel", () => {
  it("offers accessible endpoint search and emits a selected candidate", async () => {
    const wrapper = mount(NavigationPanel, {
      props: {
        nodes,
        source: "",
        target: "",
        sourceQuery: "level",
        targetQuery: "",
        mode: "fewest_hops",
        constraints: {
          avoid_nodes: [],
          avoid_deadzone: false,
          avoid_high_risk: false,
          avoid_unknown: false,
          avoid_low_confidence: false,
          avoid_one_way: false,
        },
        search: () => [{ id: "level-0", title: "Level 0" }],
      },
    });
    await wrapper.get("#source-search").trigger("focus");
    expect(wrapper.get("#source-results").attributes("aria-label")).toBe("起点搜索结果");
    await wrapper.get("#source-search").trigger("keydown", { key: "ArrowDown" });
    expect(wrapper.get("#source-results button").classes()).toContain("active");
    await wrapper.get("#source-search").trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("endpoint")?.[0]).toEqual(["source", "level-0"]);
  });

  it("keeps route submission disabled until endpoints are chosen", async () => {
    const wrapper = mount(NavigationPanel, {
      props: {
        nodes,
        source: "",
        target: "",
        sourceQuery: "",
        targetQuery: "",
        mode: "safest",
        constraints: {
          avoid_nodes: [],
          avoid_deadzone: false,
          avoid_high_risk: false,
          avoid_unknown: false,
          avoid_low_confidence: false,
          avoid_one_way: false,
        },
        search: () => [],
      },
    });
    expect(wrapper.get(".primary-action").attributes()).toHaveProperty("disabled");
  });
});
