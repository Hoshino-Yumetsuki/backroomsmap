<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { MultiDirectedGraph } from "graphology";
import Sigma from "sigma";
import type { EdgeData, GraphData } from "~/types/domain";

const props = defineProps<{
  data: GraphData;
  selectedNodeId: string;
  selectedEdgeIndex: number | null;
  routeNodeIds: Set<string>;
  routeEdgeKeys: Set<string>;
  focusNodeId: string;
  cameraCommand: number;
}>();
const emit = defineEmits<{
  node: [id: string];
  edge: [index: number];
  error: [message: string];
  status: [message: string];
}>();

const container = ref<HTMLElement>();
let renderer: Sigma | undefined;
let graph: MultiDirectedGraph | undefined;
const edgeIndexByKey = new Map<string, number>();

const hashCoordinate = (id: string, salt: number) => {
  let hash = salt;
  for (let index = 0; index < id.length; index++)
    hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  return ((hash >>> 0) / 4294967295) * 200 - 100;
};
const riskColor = (difficulty: string | null) => {
  const value = difficulty?.toLowerCase() || "unknown";
  if (value === "deadzone" || /class-[45]/.test(value)) return "#d03b3b";
  if (/class-[23]/.test(value) || value === "pending") return "#fab219";
  if (/class-[01]/.test(value) || value === "habitable") return "#0ca30c";
  return "#788689";
};

onMounted(() => {
  if (!container.value) return;
  try {
    graph = new MultiDirectedGraph({ allowSelfLoops: true });
    Object.entries(props.data.nodes).forEach(([id, node]) => {
      graph!.addNode(id, {
        x: Number.isFinite(node.position?.x) ? node.position!.x : hashCoordinate(id, 2166136261),
        y: Number.isFinite(node.position?.y) ? node.position!.y : hashCoordinate(id, 374761393),
        label: node.title,
        color: riskColor(node.survival_difficulty),
        size: node.type === "external" ? 2 : 3.2,
        forceLabel: false,
      });
    });
    props.data.edges.forEach((edge, index) => {
      if (!graph!.hasNode(edge.source) || !graph!.hasNode(edge.target)) return;
      const key = graph!.addDirectedEdge(edge.source, edge.target, {
        color: edge.evidence_text_only ? "#4d5c5d" : "#334749",
        size: edge.evidence_text_only ? 0.35 : 0.7,
        type: "arrow",
        index,
      });
      edgeIndexByKey.set(key, index);
    });
    renderer = new Sigma(graph, container.value, {
      allowInvalidContainer: false,
      renderEdgeLabels: false,
      defaultEdgeType: "arrow",
      labelFont: "Azeret Mono Variable, monospace",
      labelColor: { color: "#d8d1bd" },
      labelSize: 11,
      labelDensity: 0.05,
      labelGridCellSize: 130,
      minCameraRatio: 0.04,
      maxCameraRatio: 12,
      nodeReducer: (id, data) => {
        const selected = id === props.selectedNodeId;
        const routed = props.routeNodeIds.has(id);
        return {
          ...data,
          color: selected ? "#f0d88c" : routed ? "#9dcfbe" : data.color,
          size: selected ? 8 : routed ? 5.5 : data.size,
          forceLabel: selected || routed,
          zIndex: selected ? 3 : routed ? 2 : 1,
        };
      },
      edgeReducer: (key, data) => {
        const index = edgeIndexByKey.get(key);
        const edge = index === undefined ? undefined : props.data.edges[index];
        const routed = edge ? props.routeEdgeKeys.has(`${edge.source}→${edge.target}`) : false;
        const selected = index === props.selectedEdgeIndex;
        return {
          ...data,
          color: selected ? "#f0d88c" : routed ? "#85c8b1" : data.color,
          size: selected ? 3 : routed ? 2.2 : data.size,
          zIndex: selected ? 3 : routed ? 2 : 1,
        };
      },
      zIndex: true,
    });
    renderer.on("clickNode", ({ node }) => emit("node", node));
    renderer.on("clickEdge", ({ edge }) => {
      const index = edgeIndexByKey.get(edge);
      if (index !== undefined) emit("edge", index);
    });
    renderer.on("enterNode", () => {
      if (container.value) container.value.style.cursor = "pointer";
    });
    renderer.on("leaveNode", () => {
      if (container.value) container.value.style.cursor = "grab";
    });
    emit("status", "WebGL 星图已就绪。拖动平移，滚轮或双指缩放。");
  } catch (cause) {
    emit("error", `WebGL 星图不可用：${cause instanceof Error ? cause.message : "初始化失败"}`);
  }
});

watch(
  () => [props.selectedNodeId, props.selectedEdgeIndex, props.routeNodeIds, props.routeEdgeKeys],
  () => renderer?.refresh(),
  { deep: true },
);
watch(
  () => props.cameraCommand,
  () => {
    if (!renderer) return;
    if (props.focusNodeId && graph?.hasNode(props.focusNodeId)) {
      const position = renderer.getNodeDisplayData(props.focusNodeId);
      if (position)
        renderer
          .getCamera()
          .animate({ x: position.x, y: position.y, ratio: 0.22 }, { duration: 420 });
    } else renderer.getCamera().animatedReset({ duration: 420 });
  },
);

const zoom = (factor: number) => renderer?.getCamera().animatedZoom({ factor, duration: 240 });
const reset = () => renderer?.getCamera().animatedReset({ duration: 360 });

onBeforeUnmount(() => renderer?.kill());
</script>

<template>
  <div class="star-chart-shell">
    <div
      ref="container"
      class="star-chart"
      role="img"
      aria-label="Backrooms 层级连接 WebGL 星图。使用旁侧搜索和文本路线访问全部信息。"
    />
    <div class="chart-controls" aria-label="星图缩放控制">
      <button type="button" aria-label="放大星图" @click="zoom(1.5)">＋</button>
      <button type="button" aria-label="缩小星图" @click="zoom(0.67)">−</button>
      <button type="button" aria-label="重置星图视角" @click="reset">◎</button>
    </div>
    <div class="coordinate-readout" aria-hidden="true">
      <span>AZ 043.7</span><span>EL −12.4</span>
    </div>
  </div>
</template>
