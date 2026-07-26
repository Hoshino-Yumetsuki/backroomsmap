export type SurvivalDifficulty =
  | "class-0"
  | "class-1"
  | "class-2"
  | "class-3"
  | "class-4"
  | "class-5"
  | "habitable"
  | "deadzone"
  | "pending"
  | "unknown"
  | string;

export type EntityCount = "none" | "few" | "some" | "many" | "massive" | "unknown" | string;
export type EdgeType = "bidirectional" | "exit_only" | "entrance_only";
export type NodeType = "standard" | "sublayer" | "other" | "external";

export interface RawPageData {
  id: string;
  url: string;
  title: string;
  raw_html: string;
  timestamp: string;
}

export interface ConnectionDetail {
  target: string;
  method: string;
  is_text_only: boolean;
}

export interface LevelParsedData {
  id: string;
  url: string;
  title: string;
  survival_difficulty: SurvivalDifficulty | null;
  entity_count: EntityCount;
  entrances_text: string;
  exits_text: string;
  entrances: ConnectionDetail[];
  exits: ConnectionDetail[];
}

export interface GraphNode {
  title: string;
  url: string;
  type: NodeType;
  survival_difficulty: SurvivalDifficulty | null;
  entity_count: EntityCount;
  position?: { x: number; y: number };
}

export interface EdgeData {
  source: string;
  target: string;
  edge_type: EdgeType;
  evidence_exit: boolean;
  evidence_entrance: boolean;
  evidence_text_only: boolean;
  exit_methods: string[];
  entrance_methods: string[];
}

export interface GraphStats {
  node_count: number;
  edge_count: number;
  strongly_connected_components: number;
  bidirectional_edges_count: number;
  bidirectional_edges_ratio: number;
  one_way_edges_count: number;
}

export interface GraphData {
  nodes: Record<string, GraphNode>;
  edges: EdgeData[];
  stats: GraphStats;
  schema_version?: number;
  generator_version?: string;
  corpus_fingerprint?: string;
  cost_model_version?: number;
}

export type RouteMode = "fewest_hops" | "safest";

export interface RouteConstraints {
  avoid_nodes: string[];
  avoid_deadzone: boolean;
  avoid_high_risk: boolean;
  avoid_unknown: boolean;
  avoid_low_confidence: boolean;
  avoid_one_way: boolean;
}

export interface RouteRequest {
  source: string;
  target: string;
  mode: RouteMode;
  constraints: RouteConstraints;
  max_routes?: number;
}

export type RouteConfidence = "high" | "medium" | "low";

export interface CostBreakdown {
  travel_cost: number;
  survival_cost: number;
  entity_cost: number;
  total_cost: number;
}

export interface RouteStep {
  source: string;
  target: string;
  edge: EdgeData;
  confidence: RouteConfidence;
  cost: CostBreakdown;
  descriptions: Array<{ label: string; text: string }>;
}

export interface Route {
  nodes: string[];
  steps: RouteStep[];
  hop_count: number;
  total_cost: number;
  worst_survival_difficulty: SurvivalDifficulty | null;
  low_confidence_steps: number;
  one_way_steps: number;
}

export type RouteResult =
  | { status: "ok"; routes: Route[] }
  | { status: "invalid_request"; reason: string }
  | {
      status: "unreachable";
      reason: "graph_disconnected" | "filtered_disconnection";
    };
