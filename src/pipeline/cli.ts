#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { graphDataSchema } from "../domain/schemas";
import { buildData, syncData } from "./build";
import { config } from "./config";
import { WikidotCrawler } from "./crawler";
import { compareGraphFiles } from "./parity";
import { resolveNode, shortestPath } from "./path";

const args = process.argv.slice(2);
const command = args.shift();
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

async function crawl(): Promise<void> {
  const crawler = new WikidotCrawler(
    has("--force"),
    Number(value("--concurrency") ?? value("-c") ?? 8),
  );
  let urls = await crawler.discover();
  const limit = Number(value("--limit") ?? 0);
  if (limit > 0) urls = urls.slice(0, limit);
  const result = await crawler.crawl(urls);
  if (result.failed.length)
    await writeFile(
      path.join(config.dataDir, "failed_urls.txt"),
      `${result.failed.join("\n")}\n`,
      "utf8",
    );
  console.log(JSON.stringify({ discovered: urls.length, ...result }));
}
async function main(): Promise<void> {
  if (command === "crawl") await crawl();
  else if (command === "build")
    console.log(JSON.stringify(await buildData(has("--crawled-only")), null, 2));
  else if (command === "run") {
    await crawl();
    console.log(JSON.stringify(await buildData(has("--crawled-only")), null, 2));
    await syncData();
  } else if (command === "sync") await syncData();
  else if (command === "parity") {
    console.log(JSON.stringify(await buildData(has("--crawled-only")), null, 2));
    const report = await compareGraphFiles(
      path.join(config.root, "tests/baseline/graph.json"),
      path.join(config.outputDir, "graph.json"),
    );
    console.log(JSON.stringify(report, null, 2));
    if (!report.equal) process.exitCode = 1;
  } else if (command === "path") {
    const graph = graphDataSchema.parse(
      JSON.parse(await readFile(path.join(config.outputDir, "graph.json"), "utf8")),
    );
    const source = resolveNode(args[0] ?? "", graph);
    const target = resolveNode(args[1] ?? "", graph);
    if (!source || !target) throw new Error("Usage: path <source> <target> [--safest]");
    const result = shortestPath(graph, source, target, has("--safest"));
    if (!result) {
      process.exitCode = 2;
      console.log("No path found");
    } else console.log(JSON.stringify(result, null, 2));
  } else {
    console.error("Usage: cli.ts crawl|build|run|sync|path|parity [options]");
    process.exitCode = 1;
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
