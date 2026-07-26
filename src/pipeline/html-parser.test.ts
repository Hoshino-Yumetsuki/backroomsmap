import { describe, expect, it } from "vitest";
import { WikidotHtmlParser } from "./html-parser";
import { normalizeLevelId } from "./normalizer";

const raw = (id: string, html: string) => ({
  id,
  url: `https://example.test/${id}`,
  title: id,
  raw_html: html,
  timestamp: "2026-01-01T00:00:00Z",
});

describe("normalizeLevelId", () => {
  it.each([
    ["Level 0", "level-0"],
    ["level-0.1", "level-0-1"],
    ["trimmed:old:level-4-2", "level-4-2"],
    ["the-lobby", "level-0"],
    ["entity-1", undefined],
    ["theme%20dark", undefined],
  ])("normalizes %s", (input, expected) => expect(normalizeLevelId(input)).toBe(expected));
});

describe("WikidotHtmlParser", () => {
  it("ports combined entrance/exit parsing and metadata extraction", () => {
    const parsed = new WikidotHtmlParser().parse(
      raw(
        "level-a",
        `<div class="sd-container"><div class="top-box class-2"></div></div><h2>实体：</h2><p>仅有少量实体。</p><h2>入口和出口：</h2><h3>入口</h3><p>从 <a href="/level-b">Level B</a> 切入。</p><h3>出口</h3><ul><li>离开会通往 <a href="/level-3">Level 3</a></li></ul><div class="footnotes-footer"><a href="/level-999">Level 999</a></div>`,
      ),
    );
    expect(parsed.survival_difficulty).toBe("class-2");
    expect(parsed.entity_count).toBe("few");
    expect(parsed.entrances.map((item) => item.target)).toEqual(["level-b"]);
    expect(parsed.exits.map((item) => item.target)).toEqual(["level-3"]);
  });
  it("extracts text-only mentions and ignores author/footer content", () => {
    const parsed = new WikidotHtmlParser().parse(
      raw(
        "level-a",
        `<h2>Entrances</h2><p>通过 Level 7 可以进入。</p><div class="author-box"><p>Author: <a href="/level-8">Level 8</a></p></div><h2>Exits</h2><p>离开后到达层级 9。</p>`,
      ),
    );
    expect(parsed.entrances).toMatchObject([{ target: "level-7", is_text_only: true }]);
    expect(parsed.exits).toMatchObject([{ target: "level-9", is_text_only: true }]);
  });
});
