import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { rawPageDataSchema } from "../domain/schemas";
import type { RawPageData } from "../domain/models";

export async function readRawPage(file: string): Promise<RawPageData> {
  return rawPageDataSchema.parse(JSON.parse(await readFile(file, "utf8")));
}

export async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporary, file);
}

export async function copyJsonAtomic(source: string, target: string): Promise<void> {
  const parsed: unknown = JSON.parse(await readFile(source, "utf8"));
  await writeJsonAtomic(target, parsed);
}
