import { describe, expect, it } from "vitest";
import type { LevelParsedData } from "../domain/models";
import { buildGraph, corpusFingerprint } from "./graph-builder";
import { shortestPath } from "./path";

const level = (
  id: string,
  entrances: LevelParsedData["entrances"] = [],
  exits: LevelParsedData["exits"] = [],
): LevelParsedData => ({
  id,
  url: `https://example.test/${id}`,
  title: id,
  survival_difficulty: "class-0",
  entity_count: "none",
  entrances_text: "",
  exits_text: "",
  entrances,
  exits,
});

describe("pipeline graph", () => {
  it("cross-validates directed transitions and sorts output", () => {
    const graph = buildGraph([
      level("level-b", [{ target: "level-a", method: "from a", is_text_only: false }]),
      level(
        "level-a",
        [],
        [
          { target: "level-b", method: "to b", is_text_only: false },
          { target: "level-c", method: "to c", is_text_only: true },
        ],
      ),
    ]);
    expect(Object.keys(graph.nodes)).toEqual(["level-a", "level-b", "level-c"]);
    expect(graph.edges.map(({ source, target, edge_type }) => [source, target, edge_type])).toEqual(
      [
        ["level-a", "level-b", "exit_only"],
        ["level-a", "level-c", "exit_only"],
      ],
    );
    expect(graph.edges[0]).toMatchObject({
      evidence_exit: true,
      evidence_entrance: true,
      evidence_text_only: false,
    });
  });
  it("produces a stable corpus fingerprint and paths", () => {
    const a = level("level-a", [], [{ target: "level-b", method: "x", is_text_only: false }]);
    const b = level("level-b", [], [{ target: "level-c", method: "y", is_text_only: false }]);
    const c = level("level-c");
    expect(corpusFingerprint([a, b, c])).toBe(corpusFingerprint([c, a, b]));
    expect(shortestPath(buildGraph([a, b, c]), "level-a", "level-c")?.path).toEqual([
      "level-a",
      "level-b",
      "level-c",
    ]);
  });
});
