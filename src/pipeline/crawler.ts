import { access, mkdir } from "node:fs/promises";
import path from "node:path";
import { load } from "cheerio";
import { rawPageDataSchema } from "../domain/schemas";
import type { RawPageData } from "../domain/models";
import { config } from "./config";
import { writeJsonAtomic } from "./io";

const excluded = [
  "random:",
  "system:",
  "forum:",
  "local--",
  "fragment:",
  "component:",
  "theme:",
  "css:",
  "normal-levels",
  "sub-layers",
  "enigmatic-levels",
  "licensing",
  "how-many",
  "top-rated",
  "top-page",
  "author:",
  "user:",
  "tag/",
  "tag:",
  "search:",
  "new-page",
  "edit/",
  "history/",
  "nav:",
  "credit",
  "_default",
  "_template",
  "entity-list",
  "entities-list",
  "phenomenon-",
  "phenomena-",
  "object-list",
  "objects-list",
  "group-list",
  "groups-list",
  "tale-",
  "tales-",
  "guide-list",
  "guides-",
  "main-page",
  "wiki:",
  "admin:",
  "contest",
  "sandbox",
];
const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

class SharedLimiter {
  private next = 0;
  private chain = Promise.resolve();
  constructor(private readonly interval: number) {}
  wait(): Promise<void> {
    const pending = this.chain.then(async () => {
      const delay = Math.max(0, this.next - Date.now());
      if (delay) await sleep(delay);
      this.next = Date.now() + this.interval;
    });
    this.chain = pending.catch(() => undefined);
    return pending;
  }
}

export class WikidotCrawler {
  private readonly limiter: SharedLimiter;
  constructor(
    private readonly force = false,
    private readonly concurrency = 8,
  ) {
    this.limiter = new SharedLimiter(concurrency > 1 ? 200 : 1000);
  }
  private async fetchText(url: string): Promise<string | undefined> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.limiter.wait();
        const response = await fetch(url, {
          headers: config.headers,
          signal: AbortSignal.timeout(30_000),
        });
        if (response.status === 404) return undefined;
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.text();
      } catch (error) {
        if (attempt === 2) {
          console.error(`Failed ${url}:`, error);
          return undefined;
        }
        await sleep(2 ** (attempt + 1) * 1000);
      }
    }
  }
  async discover(): Promise<string[]> {
    const urls = new Set<string>();
    for (const hub of config.hubUrls) {
      const html = await this.fetchText(hub);
      if (!html) continue;
      const $ = load(html);
      const content = $(config.contentSelector);
      const anchors = content.length ? content.find("a[href]") : $("a[href]");
      anchors.each((_index, node) => {
        const href = $(node).attr("href") ?? "";
        if (href.startsWith("#") || href.startsWith("javascript:")) return;
        let slug = href.startsWith("/")
          ? href.slice(1)
          : href.startsWith(`${config.baseUrl}/`)
            ? href.slice(config.baseUrl.length + 1)
            : "";
        slug = slug.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
        if (slug.length >= 2 && !excluded.some((part) => slug.toLowerCase().includes(part)))
          urls.add(`${config.baseUrl}/${slug}`);
      });
    }
    return [...urls].sort();
  }
  async crawl(urls: string[]): Promise<{ cached: number; failed: string[] }> {
    await mkdir(config.rawDir, { recursive: true });
    let cursor = 0;
    let cached = 0;
    const failed: string[] = [];
    const worker = async () => {
      while (cursor < urls.length) {
        const url = urls[cursor++];
        const slug = url.split("/").at(-1)!;
        const file = path.join(config.rawDir, `${slug}.json`);
        if (!this.force) {
          try {
            await access(file);
            cached++;
            continue;
          } catch {}
        }
        const html = await this.fetchText(url);
        if (!html) {
          failed.push(url);
          continue;
        }
        const $ = load(html);
        const data: RawPageData = rawPageDataSchema.parse({
          id: slug,
          url,
          title: $("title").text().trim() || slug,
          raw_html: $(config.contentSelector).length ? $.html($(config.contentSelector)) : html,
          timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
        });
        await writeJsonAtomic(file, data);
        cached++;
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, this.concurrency) }, worker));
    return { cached, failed: failed.sort() };
  }
}
