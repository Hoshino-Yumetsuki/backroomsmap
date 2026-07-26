import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "~/app.vue";

vi.mock("~/components/StarChart.client.vue", () => ({
  default: { template: '<div class="star-chart-stub" />' },
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Vue app shell", () => {
  it("loads graph data and renders the explorer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ schema_version: "1", nodes: {}, edges: [] }),
      }),
    );

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.get("h1").text()).toContain("BACKROOMS MAP");
    expect(wrapper.text()).toContain("切行路径来自社区档案，不保证 100% 准确");
    expect(wrapper.find(".star-chart-stub").exists()).toBe(true);
    expect(wrapper.text()).toContain("LOCAL / READY");
  });
});
