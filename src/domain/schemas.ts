import { z } from "zod";

export const rawPageDataSchema = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  raw_html: z.string(),
  timestamp: z.string(),
});

export const connectionDetailSchema = z.object({
  target: z.string(),
  method: z.string(),
  is_text_only: z.boolean().default(false),
});

export const levelParsedDataSchema = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  survival_difficulty: z.string().nullable().default(null),
  entity_count: z.string().default("unknown"),
  entrances_text: z.string().default(""),
  exits_text: z.string().default(""),
  entrances: z.array(connectionDetailSchema).default([]),
  exits: z.array(connectionDetailSchema).default([]),
});

export const graphNodeSchema = z
  .object({
    title: z.string(),
    url: z.string(),
    type: z.enum(["standard", "sublayer", "other", "external"]),
    survival_difficulty: z.string().nullable(),
    entity_count: z.string(),
    position: z.object({ x: z.number(), y: z.number() }).strict().optional(),
  })
  .strict();

export const edgeDataSchema = z
  .object({
    source: z.string(),
    target: z.string(),
    edge_type: z.enum(["bidirectional", "exit_only", "entrance_only"]),
    evidence_exit: z.boolean().default(false),
    evidence_entrance: z.boolean().default(false),
    evidence_text_only: z.boolean().default(false),
    exit_methods: z.array(z.string()).default([]),
    entrance_methods: z.array(z.string()).default([]),
  })
  .strict();

export const graphStatsSchema = z
  .object({
    node_count: z.number(),
    edge_count: z.number(),
    strongly_connected_components: z.number(),
    bidirectional_edges_count: z.number(),
    bidirectional_edges_ratio: z.number(),
    one_way_edges_count: z.number(),
  })
  .strict();

export const graphDataSchema = z
  .object({
    nodes: z.record(z.string(), graphNodeSchema),
    edges: z.array(edgeDataSchema),
    stats: graphStatsSchema,
    schema_version: z.number().optional(),
    generator_version: z.string().optional(),
    corpus_fingerprint: z.string().optional(),
    cost_model_version: z.number().optional(),
  })
  .strict();

export const routeConstraintsSchema = z.object({
  avoid_nodes: z.array(z.string()).default([]),
  avoid_deadzone: z.boolean().default(false),
  avoid_high_risk: z.boolean().default(false),
  avoid_unknown: z.boolean().default(false),
  avoid_low_confidence: z.boolean().default(false),
  avoid_one_way: z.boolean().default(false),
});

export const routeRequestSchema = z.object({
  source: z.string().min(1),
  target: z.string().min(1),
  mode: z.enum(["fewest_hops", "safest"]),
  constraints: routeConstraintsSchema.default({
    avoid_nodes: [],
    avoid_deadzone: false,
    avoid_high_risk: false,
    avoid_unknown: false,
    avoid_low_confidence: false,
    avoid_one_way: false,
  }),
  max_routes: z.number().int().min(1).max(5).default(3),
});
