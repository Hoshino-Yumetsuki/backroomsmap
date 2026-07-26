import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { buildGraph } from "../domain/graph-builder";
import { graphDataSchema, levelParsedDataSchema } from "../domain/schemas";
import type { GraphData, LevelParsedData } from "../domain/models";
import { config } from "./config";
import { corpusFingerprint } from "./graph-builder";
import { WikidotHtmlParser } from "./html-parser";
import { copyJsonAtomic, readRawPage, writeJsonAtomic } from "./io";

export type BuildReport = {
  generated_at: string;
  corpus_fingerprint: string;
  raw_files: number;
  parsed_pages: number;
  parse_failures: { file: string; error: string }[];
  node_count: number;
  edge_count: number;
  layout_seed: string;
};

function precomputeLayout(graph: GraphData, seed: string): GraphData {
  const ids = Object.keys(graph.nodes).sort();
  const positions = new Map<string, { x: number; y: number }>();
  ids.forEach((id, index) => {
    const digest = createHash("sha256").update(`${seed}:${id}`).digest();
    const angle = (index / Math.max(ids.length, 1)) * Math.PI * 2;
    const radius = 150 + digest.readUInt16BE(0) / 256;
    positions.set(id, {
      x: Math.round(Math.cos(angle) * radius * 1000) / 1000,
      y: Math.round(Math.sin(angle) * radius * 1000) / 1000,
    });
  });
  return {
    ...graph,
    nodes: Object.fromEntries(
      ids.map((id) => [id, { ...graph.nodes[id], position: positions.get(id)! }]),
    ),
  };
}

export async function buildData(crawledOnly = false): Promise<BuildReport> {
  const files = (await readdir(config.rawDir)).filter((file) => file.endsWith(".json")).sort();
  const parser = new WikidotHtmlParser();
  const parsed: LevelParsedData[] = [];
  const failures: BuildReport["parse_failures"] = [];
  for (const file of files)
    try {
      parsed.push(
        levelParsedDataSchema.parse(
          parser.parse(await readRawPage(path.join(config.rawDir, file))),
        ),
      );
    } catch (error) {
      failures.push({ file, error: error instanceof Error ? error.message : String(error) });
    }
  const fingerprint = corpusFingerprint(parsed);
  const graph = graphDataSchema.parse(
    precomputeLayout(buildGraph(parsed, { crawled_only: crawledOnly }), fingerprint),
  );
  await writeJsonAtomic(path.join(config.outputDir, "graph.json"), graph);
  const report: BuildReport = {
    generated_at: new Date().toISOString(),
    corpus_fingerprint: fingerprint,
    raw_files: files.length,
    parsed_pages: parsed.length,
    parse_failures: failures,
    node_count: graph.stats.node_count,
    edge_count: graph.stats.edge_count,
    layout_seed: fingerprint,
  };
  await writeJsonAtomic(path.join(config.outputDir, "build-report.json"), report);
  return report;
}

export async function syncData(): Promise<void> {
  const source = path.join(config.outputDir, "graph.json");
  graphDataSchema.parse(JSON.parse(await readFile(source, "utf8")));
  await copyJsonAtomic(source, path.join(config.publicDataDir, "graph.json"));
}
