import { load, type CheerioAPI } from "cheerio";
import type { AnyNode, Element } from "domhandler";
import type { ConnectionDetail, LevelParsedData, RawPageData } from "../domain/models";
import { normalizeLevelId } from "../domain/normalize";
import {
  combinedHeaderPatterns,
  config,
  entranceHeaderPatterns,
  exitHeaderPatterns,
} from "./config";

const headers = "h1,h2,h3,h4,h5,h6";
const ignoredClasses = new Set([
  "credit",
  "license",
  "author",
  "author-box",
  "license-box",
  "footnotes-footer",
  "footnote-footer",
  "footnote",
  "scp-image-block",
  "scp-image-caption",
  "footer-wikiwalk-nav",
  "prw54353",
  "comments",
  "thread-container",
  "post-container",
  "page-options-container",
  "wd-layout-custom-outer",
  "owrap-y-scroll",
  "printuser",
  "user-card",
  "info-container",
  "page-rate-widget-box",
]);
const ignoredIds = ["credit", "author", "license", "footnote", "comment", "thread", "signature"];
const authorBlock =
  /作者信息|隐藏作者|收起作者|作者（|作者\(|我写的其|更多该作者|作者与译者|作者和译者|Author\s*Info|Hide\s*Author|写的.*页面/i;
const authorContent =
  /作者[为是]|译者[：:]|版式作者|页面的作者|作者页|我写的其它页面|我写的其他页面|更多该作者的作品|Written\s+by|Translated\s+by|Author:\s/i;
const stopContent =
  /‡\s*(授权|引用|隐藏)|著作信息|请按如下方式引用|来自后室.*维基|creativecommons\.org|C\.L\.I\.P\.P\.\s*协议|^Footnotes?\s*$/i;
const footerNav = /[«»].*\|.*[«»]|«.*Level.*»|«.*层级.*»/;
const entityHeader = /^实体[:：]?$|^Entit/i;
const linkTransitions = [
  "通往",
  "进入",
  "到达",
  "离开",
  "前往",
  "切入",
  "切出",
  "来到",
  "送到",
  "带到",
  "掉入",
  "坠入",
  "回到",
  "返回",
  "出口",
  "入口",
  "通向",
  "传送",
  "抵达",
  "穿过",
  "跌入",
  "降落",
  "滑入",
  "跳入",
  "走入",
  "走进",
  "落入",
  "noclip",
  "no-clip",
];
const textTransitions = linkTransitions.filter(
  (keyword) => !["出口", "入口", "通向", "传送"].includes(keyword),
);
const bareLevel = /^(?:level\s*[-\s]?\s*[a-z0-9.-]+|层级\s*[a-z0-9.-]+)$/i;

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
function stripDecoration(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && config.headerDecoration.includes(text[start])) start++;
  while (end > start && config.headerDecoration.includes(text[end - 1])) end--;
  return text.slice(start, end);
}
function matches(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(stripDecoration(text.trim())));
}
function headerLevel(node: AnyNode): number {
  return node.type === "tag" && /^h[1-6]$/.test(node.name) ? Number(node.name[1]) : 99;
}
function isIgnored($: CheerioAPI, node: AnyNode): boolean {
  if (node.type !== "tag") return false;
  const element = $(node);
  return (
    (element.attr("class") ?? "").split(/\s+/).some((c) => ignoredClasses.has(c.toLowerCase())) ||
    ignoredIds.some((part) => (element.attr("id") ?? "").toLowerCase().includes(part))
  );
}
function isStop(text: string): boolean {
  return stopContent.test(text.trim()) || authorContent.test(text);
}

export class WikidotHtmlParser {
  parse(raw: RawPageData): LevelParsedData {
    const $ = load(raw.raw_html);
    $("script").remove();
    const survivalDifficulty = this.extractSurvivalDifficulty($);
    const entityCount = this.extractEntityCount($);
    $("*")
      .toArray()
      .forEach((node) => {
        if (isIgnored($, node)) $(node).remove();
      });
    $("div.collapsible-block")
      .toArray()
      .forEach((node) => {
        const block = $(node);
        const folded = block.find(".collapsible-block-folded").first().text().trim();
        const unfolded = block.find(".collapsible-block-unfolded-link").first().text().trim();
        const content = block.find(".collapsible-block-content").first().text().slice(0, 200);
        if (authorBlock.test(folded) || authorBlock.test(unfolded) || authorContent.test(content))
          block.remove();
      });

    const allHeaders = $(headers).toArray();
    let combined = -1;
    let entrance = -1;
    let exit = -1;
    allHeaders.forEach((node, index) => {
      const text = $(node).text().trim();
      if (text.length > 60) return;
      if (combined < 0 && matches(text, combinedHeaderPatterns)) combined = index;
      if (entrance < 0 && matches(text, entranceHeaderPatterns)) entrance = index;
      if (exit < 0 && matches(text, exitHeaderPatterns)) exit = index;
    });

    let entrancesText = "";
    let exitsText = "";
    let entrances: ConnectionDetail[] = [];
    let exits: ConnectionDetail[] = [];
    if (combined >= 0) {
      const parentLevel = headerLevel(allHeaders[combined]);
      let subEntrance = -1;
      let subExit = -1;
      let end = -1;
      for (let index = combined + 1; index < allHeaders.length; index++) {
        const text = $(allHeaders[index]).text().trim();
        if (headerLevel(allHeaders[index]) <= parentLevel || isStop(text)) {
          end = index;
          break;
        }
        if (text.length < 40 && subEntrance < 0 && matches(text, entranceHeaderPatterns))
          subEntrance = index;
        else if (text.length < 40 && subExit < 0 && matches(text, exitHeaderPatterns))
          subExit = index;
      }
      const endNode = end >= 0 ? allHeaders[end] : undefined;
      if (subEntrance >= 0 || subExit >= 0) {
        if (subEntrance >= 0)
          ({ text: entrancesText, connections: entrances } = this.extractConnections(
            $,
            this.collectBetween(
              $,
              allHeaders[subEntrance],
              subExit >= 0 ? allHeaders[subExit] : endNode,
            ),
          ));
        if (subExit >= 0)
          ({ text: exitsText, connections: exits } = this.extractConnections(
            $,
            this.collectBetween($, allHeaders[subExit], endNode),
          ));
      } else {
        const nodes = this.collectBetween($, allHeaders[combined], endNode);
        const split = this.splitInline($, nodes);
        if (split) {
          ({ text: entrancesText, connections: entrances } = this.extractConnections(
            $,
            split.entrances,
          ));
          ({ text: exitsText, connections: exits } = this.extractConnections($, split.exits));
        } else {
          const extracted = this.extractConnections($, nodes);
          entrancesText = exitsText = extracted.text;
          entrances = [...extracted.connections];
          exits = [...extracted.connections];
        }
      }
    } else if (entrance >= 0 || exit >= 0) {
      if (entrance >= 0)
        ({ text: entrancesText, connections: entrances } = this.extractConnections(
          $,
          this.collectBetween(
            $,
            allHeaders[entrance],
            exit > entrance ? allHeaders[exit] : this.nextStop($, allHeaders, entrance),
          ),
        ));
      if (exit >= 0)
        ({ text: exitsText, connections: exits } = this.extractConnections(
          $,
          this.collectBetween(
            $,
            allHeaders[exit],
            entrance > exit ? allHeaders[entrance] : this.nextStop($, allHeaders, exit),
          ),
        ));
    }
    const source = normalizeLevelId(raw.id);
    return {
      id: raw.id,
      url: raw.url,
      title: raw.title,
      survival_difficulty: survivalDifficulty,
      entity_count: entityCount,
      entrances_text: entrancesText,
      exits_text: exitsText,
      entrances: entrances.filter((c) => c.target !== source && c.target !== raw.id),
      exits: exits.filter((c) => c.target !== source && c.target !== raw.id),
    };
  }

  private extractSurvivalDifficulty($: CheerioAPI): string | null {
    const container = $("div.sd-container").first();
    if ((container.attr("class") ?? "").includes("syntax error")) return null;
    const classes = container.find("div.top-box").first().attr("class")?.split(/\s+/) ?? [];
    return (
      classes.find(
        (c) =>
          /^class-[0-5]$/.test(c) || ["habitable", "deadzone", "pending", "unknown"].includes(c),
      ) ?? null
    );
  }
  private extractEntityCount($: CheerioAPI): string {
    const heading = $(headers)
      .toArray()
      .find((node) => entityHeader.test($(node).text().trim()));
    if (!heading) return "unknown";
    const parts: string[] = [];
    let node = heading.nextSibling;
    while (node && !(node.type === "tag" && /^h[1-6]$/.test(node.name))) {
      parts.push($(node).text());
      node = node.nextSibling;
    }
    const text = cleanText(parts.join(" "));
    if (
      /无实体|没有实体|不存在实体|无已知实体|尚未发现实体|未发现任何实体|不会遭遇.*实体|无任何实体|不存在任何实体|实体.*不存在|no\s+entit|no\s+known\s+entit/i.test(
        text,
      )
    )
      return "none";
    if (
      /大量.*实体|充斥.*实体|极多.*实体|无数.*实体|密集.*实体|实体.*(大量|充斥|极多|密集|泛滥)|遍布.*实体|数不清.*实体/i.test(
        text,
      )
    )
      return "massive";
    if (
      /众多.*实体|各种.*实体|许多.*实体|大批.*实体|不少.*实体|实体.*(众多|许多|频繁)|常见.*实体|多种.*实体|各类.*实体|丰富.*实体/i.test(
        text,
      )
    )
      return "many";
    if (
      /少量.*实体|极少.*实体|稀少.*实体|偶尔.*实体|罕见.*实体|实体.*(少量|极少|稀少|罕见|偶尔)|仅存在.*实体|仅有.*实体|只有.*一.*实体|少见.*实体|少数.*实体/i.test(
        text,
      )
    )
      return "few";
    return text ? "some" : "unknown";
  }
  private collectBetween($: CheerioAPI, start: AnyNode, end?: AnyNode): AnyNode[] {
    const result: AnyNode[] = [];
    let node = start.nextSibling;
    const startLevel = headerLevel(start);
    while (node) {
      if (
        end &&
        (node === end ||
          (node.type === "tag" &&
            $(node)
              .find("*")
              .toArray()
              .includes(end as Element)))
      )
        break;
      if (node.type === "tag") {
        const text = $(node).text().trim();
        if (isStop(text)) break;
        if (/^h[1-6]$/.test(node.name)) {
          if (headerLevel(node) <= startLevel) break;
          node = node.nextSibling;
          continue;
        }
        if (
          !isIgnored($, node) &&
          text &&
          ["p", "ul", "ol", "div", "blockquote", "table", "dl"].includes(node.name)
        )
          result.push(node);
      }
      node = node.nextSibling;
    }
    return result;
  }
  private nextStop($: CheerioAPI, all: AnyNode[], index: number): AnyNode | undefined {
    const level = headerLevel(all[index]);
    return all
      .slice(index + 1)
      .find((node) => headerLevel(node) <= level || isStop($(node).text().trim()));
  }
  private splitInline(
    $: CheerioAPI,
    nodes: AnyNode[],
  ): { entrances: AnyNode[]; exits: AnyNode[] } | undefined {
    const entrances: AnyNode[] = [];
    const exits: AnyNode[] = [];
    let section: "entrance" | "exit" | "both" | undefined;
    for (const node of nodes) {
      const text = $(node).text().trim();
      if (matches(text, entranceHeaderPatterns)) {
        section = "entrance";
        continue;
      }
      if (matches(text, exitHeaderPatterns)) {
        section = "exit";
        continue;
      }
      if (node.type === "tag" && node.name === "p") {
        const hasEntrance = /入口|进入.*方[法式]|如何进入|怎[样么]进入/i.test(text);
        const hasExit = /出口|离开|如何离开|怎[样么]离开|通向|可通向/i.test(text);
        if (hasEntrance && hasExit) section = "both";
        else if (hasEntrance) section = "entrance";
        else if (hasExit) section = "exit";
      }
      if (section === "entrance" || section === "both") entrances.push(node);
      if (section === "exit" || section === "both") exits.push(node);
    }
    return entrances.length || exits.length ? { entrances, exits } : undefined;
  }
  private extractConnections(
    $: CheerioAPI,
    nodes: AnyNode[],
  ): { text: string; connections: ConnectionDetail[] } {
    const methods = new Map<string, string[]>();
    const linked = new Set<string>();
    let preceding = "";
    const raw: string[] = [];
    const add = (target: string, method: string, hasLink: boolean) => {
      const values = methods.get(target) ?? [];
      if (!values.includes(method)) values.push(method);
      methods.set(target, values);
      if (hasLink) linked.add(target);
    };
    for (const node of nodes) {
      if (isIgnored($, node)) continue;
      const nodeText = $(node).text();
      if (footerNav.test(nodeText) || authorContent.test(nodeText)) continue;
      raw.push(nodeText);
      const list = node.type === "tag" && ["ul", "ol"].includes(node.name);
      const elements = list
        ? $(node).children("li").toArray()
        : node.type === "tag" && node.name === "dl"
          ? $(node).children("dt,dd").toArray()
          : [node];
      if (!list) preceding = cleanText(nodeText);
      for (const element of elements) {
        const text = cleanText($(element).text());
        if (text.length < 2 || authorContent.test(text)) continue;
        let found = false;
        $(element)
          .find("a[href]")
          .addBack("a[href]")
          .toArray()
          .forEach((anchor) => {
            const href = $(anchor).attr("href")?.trim() ?? "";
            if (
              !href ||
              href.startsWith("javascript:") ||
              /creativecommons\.org|wikidot\.com\/(local--|user:|user-info)/.test(href)
            )
              return;
            if (!href.startsWith("/") && !href.includes("backrooms-wiki")) return;
            const slug = href
              .replace(/\/$/, "")
              .replace(/\/(offset\/\d+|noredirect\/true)$/i, "")
              .split("/")
              .at(-1)!
              .split(/[?#]/)[0];
            const target = normalizeLevelId(slug);
            if (
              target &&
              (linkTransitions.some((keyword) => text.toLowerCase().includes(keyword)) ||
                /level|层级/i.test(text))
            ) {
              found = true;
              add(target, list && bareLevel.test(text) && preceding ? preceding : text, true);
            }
          });
        if (
          !found &&
          (textTransitions.some((keyword) => text.toLowerCase().includes(keyword)) ||
            /level|层级/i.test(text))
        ) {
          const mentionText = cleanText(
            $(element)
              .find("*")
              .addBack()
              .contents()
              .toArray()
              .filter(
                (node) => node.type === "text" && (!node.parent || !isIgnored($, node.parent)),
              )
              .map((node) => (node.type === "text" ? node.data : ""))
              .join(" "),
          );
          const mentions = [
            ...mentionText.matchAll(
              /(?<![\p{L}\p{N}_])(?:level\s+[a-z0-9.-]+|sub-layer\s+[a-z0-9.-]+)(?![\p{L}\p{N}_])/giu,
            ),
          ].map((m) => m[0]);
          mentions.push(
            ...[...mentionText.matchAll(/(?:层级|副层级|第)\s*([a-z0-9.-]+)\s*(?:层)?/gi)].map(
              (m) => `level-${m[1]}`,
            ),
          );
          mentions.forEach((mention) => {
            const target = normalizeLevelId(mention);
            if (target) add(target, text, false);
          });
        }
      }
    }
    for (const target of methods.keys()) {
      for (const node of nodes) {
        const matchingLink = $(node)
          .find("a[href]")
          .addBack("a[href]")
          .toArray()
          .some((anchor) => {
            const href = ($(anchor).attr("href") ?? "")
              .trim()
              .replace(/\/$/, "")
              .replace(/\/(offset\/\d+|noredirect\/true)$/i, "");
            const slug = href.split("/").at(-1)?.split(/[?#]/)[0] ?? "";
            return normalizeLevelId(slug) === target;
          });
        if (matchingLink) {
          linked.add(target);
          break;
        }
      }
    }
    return {
      text: raw.join("\n").trim(),
      connections: [...methods].map(([target, values]) => ({
        target,
        method: values.join(" | "),
        is_text_only: !linked.has(target),
      })),
    };
  }
}
