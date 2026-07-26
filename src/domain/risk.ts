import type { CostBreakdown, EdgeData, GraphNode, RouteConfidence } from "./models";

export const COST_MODEL_VERSION = 1;

export const SD_COST: Readonly<Record<string, number>> = {
  "class-0": 0,
  "class-1": 0.5,
  "class-2": 1.5,
  "class-3": 3,
  "class-4": 5,
  "class-5": 8,
  habitable: 0,
  deadzone: 10,
  pending: 2,
  unknown: 2,
};

export const ENTITY_COST: Readonly<Record<string, number>> = {
  none: 0,
  few: 0.5,
  some: 1,
  many: 2.5,
  massive: 5,
  unknown: 1,
};

export const EDGE_TYPE_COST: Readonly<Record<string, number>> = {
  bidirectional: 1,
  exit_only: 1.5,
  entrance_only: 1.5,
};

export function calculateEdgeCost(edge: EdgeData, target: GraphNode): CostBreakdown {
  const travel_cost = EDGE_TYPE_COST[edge.edge_type] ?? 2;
  const survival_cost = target.survival_difficulty
    ? (SD_COST[target.survival_difficulty] ?? 2)
    : 2;
  const entity_cost = ENTITY_COST[target.entity_count] ?? 1;
  return {
    travel_cost,
    survival_cost,
    entity_cost,
    total_cost: travel_cost + survival_cost + entity_cost,
  };
}

export function edgeConfidence(edge: EdgeData): RouteConfidence {
  if (edge.evidence_exit && edge.evidence_entrance) return "high";
  if (edge.evidence_text_only) return "low";
  return "medium";
}
