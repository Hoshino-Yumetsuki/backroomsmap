import { describe, expect, it } from "vitest";
import { WikidotHtmlParser } from "./html-parser";
import { normalizeLevelId } from "../domain/normalize";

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
    ["entity-1", null],
    ["theme%20dark", null],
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
  it("matches Python word boundaries around inline markup", () => {
    const parsed = new WikidotHtmlParser().parse(
      raw("level-a", `<h2>出口</h2><p>离开后到达<strong>Level 10</strong>之前。</p>`),
    );
    expect(parsed.exits).toMatchObject([{ target: "level-10", is_text_only: true }]);
  });
  it("does not extract same-level combined subheadings", () => {
    const parsed = new WikidotHtmlParser().parse(
      raw(
        "level-a",
        `<h1>入口与出口</h1><h1>入口</h1><p>从 <a href="/level-b">Level B</a> 进入。</p><h1>出口</h1><p>通往 <a href="/level-c">Level C</a>。</p>`,
      ),
    );
    expect(parsed.entrances).toEqual([]);
    expect(parsed.exits).toEqual([]);
  });
  it("preserves content before a nested author collapsible", () => {
    const parsed = new WikidotHtmlParser().parse(
      raw(
        "level-a",
        `<h2>入口与出口</h2><h3>入口</h3><p>从 <a href="/level-b">Level B</a> 进入。</p><div class="collapsible-block"><div class="collapsible-block-folded">日志</div><div class="collapsible-block-content"><p>正文</p><div class="collapsible-block"><div class="collapsible-block-folded">作者信息</div></div></div></div><h3>出口</h3><p>通往 <a href="/level-c">Level C</a>。</p>`,
      ),
    );
    expect(parsed.entrances.map((item) => item.target)).toEqual(["level-b"]);
  });
  it("excludes Wikidot CDATA scripts from connection methods", () => {
    const parsed = new WikidotHtmlParser().parse(
      raw(
        "level-a",
        `<h2>出口</h2><p>沿走廊离开会通往 <a href="/level-48">Level 48</a>。</p><script type="text/javascript">//<![CDATA[ OZONE.dom.onDomReady(function(){}); //]]></script>`,
      ),
    );
    expect(parsed.exits).toMatchObject([
      { target: "level-48", method: "沿走廊离开会通往 Level 48。" },
    ]);
    expect(parsed.exits_text).toBe("沿走廊离开会通往 Level 48。");
  });
  it("matches malformed survival component handling", () => {
    const parsed = new WikidotHtmlParser().parse(
      raw(
        "level-a",
        `<div class="sd-container syntax error class-5"><div class="top-box class-5"></div></div>`,
      ),
    );
    expect(parsed.survival_difficulty).toBeNull();
  });
});
