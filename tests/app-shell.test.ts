import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Nuxt app shell", () => {
  it("renders routed pages", async () => {
    const shell = await readFile(resolve("app/app.vue"), "utf8");

    expect(shell).toContain("<NuxtPage />");
  });
});
