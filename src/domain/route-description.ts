import type { EdgeData, GraphNode } from "./models";
import { cleanTitle } from "./node-search";

export interface EdgeDescription {
  label: string;
  text: string;
}

const LEVEL_NAME_ONLY =
  /^(?:level\s*[-\s]?\s*[a-z0-9.-]+|层级\s*[a-z0-9.-]+|Level\s+[A-Za-z0-9.-]+)$/i;
const DESTINATION_BEFORE =
  /(?:到达|抵达|来到|进入|切入|前往|通往|通向|送到|带到|掉入|坠入|去往|回到|可到)\s*$/;

export function extractRelevantMethod(
  methodText: string,
  sourceId: string,
  targetId: string,
  _isExit: boolean,
): string | null {
  if (!methodText?.trim() || LEVEL_NAME_ONLY.test(methodText.trim())) return null;
  const source = levelPattern(sourceId);
  const target = levelPattern(targetId);
  const sourceAsDestination = levelAsDestination(methodText, source);
  const targetAsDestination = levelAsDestination(methodText, target);
  const targetMentioned = target.test(methodText);
  target.lastIndex = 0;
  if (sourceAsDestination && !targetAsDestination && !targetMentioned) return null;

  const sentences = methodText.split(/(?<=[。！？])\s*|(?<=\.)\s+|\s*\|\s*/);
  const targetSentences = sentences.filter((sentence) => sentence.trim() && test(target, sentence));
  if (targetSentences.length > 0) {
    const good = targetSentences.filter((sentence) => !levelAsDestination(sentence, source));
    return (good.length > 0 ? good : targetSentences).map((value) => value.trim()).join(" ");
  }

  const sourceSentences = sentences.filter((sentence) => sentence.trim() && test(source, sentence));
  const good = sourceSentences.filter((sentence) => !levelAsDestination(sentence, source));
  if (good.length > 0) return good.map((value) => value.trim()).join(" ");
  return methodText.length < 100 ? methodText.trim() : `${methodText.slice(0, 120)}...`;
}

export function getEdgeDescriptions(
  edge: EdgeData,
  source: string,
  target: string,
  nodes: Readonly<Record<string, GraphNode>>,
): EdgeDescription[] {
  const descriptions: EdgeDescription[] = [];
  for (const method of edge.exit_methods) {
    const text = extractRelevantMethod(method, source, target, true);
    if (text) descriptions.push({ label: "出口方法", text });
  }
  for (const method of edge.entrance_methods) {
    const text = extractRelevantMethod(method, source, target, false);
    if (text) descriptions.push({ label: "入口方法", text });
  }
  if (descriptions.length === 0) {
    for (const method of [...edge.exit_methods, ...edge.entrance_methods]) {
      const text = extractRelevantMethod(method, source, target, true);
      if (text) {
        descriptions.push({ label: "方法", text });
        break;
      }
    }
  }
  if (descriptions.length === 0) {
    descriptions.push({
      label: "路径",
      text: `通过 ${cleanTitle(nodes[source]?.title ?? source)} 可到达 ${cleanTitle(nodes[target]?.title ?? target)}（列表式连接）`,
    });
  }
  return descriptions;
}

export const getEdgeDescription = getEdgeDescriptions;

function levelPattern(id: string): RegExp {
  const patterns = [escapeRegExp(id)];
  let match = /^level-(\d+)/.exec(id);
  if (match) patterns.push(`Level\\s+${match[1]}\\b`, `层级\\s*${match[1]}\\b`);
  match = /^level-c-(\d+)/.exec(id);
  if (match) patterns.push(`Level\\s+C-${match[1]}\\b`, `层级\\s*C-${match[1]}\\b`);
  return new RegExp(patterns.join("|"), "gi");
}

function levelAsDestination(text: string, pattern: RegExp): boolean {
  for (const match of text.matchAll(pattern)) {
    const prefix = text.slice(Math.max(0, (match.index ?? 0) - 12), match.index);
    if (DESTINATION_BEFORE.test(prefix)) return true;
  }
  return false;
}

function test(pattern: RegExp, text: string): boolean {
  pattern.lastIndex = 0;
  return pattern.test(text);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
