import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("Nuxt app shell", () => {
  it("renders routed pages", async () => {
    const shell = await readFile(new URL("../app/app.vue", import.meta.url), "utf8");

    expect(shell).toContain("<NuxtPage />");
  });
});
