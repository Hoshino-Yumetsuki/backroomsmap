import { computed, onMounted, reactive, ref, shallowRef } from "vue";
import { computeGraphStats } from "../../src/domain/graph-builder";
import { createGraphIndex } from "../../src/domain/graph-index";
import { searchNodes } from "../../src/domain/node-search";
import { planRoutes } from "../../src/domain/path-planner";
import type {
  GraphData,
  Route,
  RouteConstraints,
  RouteMode,
  RouteResult,
  SearchCandidate,
} from "~/types/domain";

export const useGraphExplorer = () => {
  const graph = shallowRef<GraphData | null>(null);
  const graphIndex = shallowRef<ReturnType<typeof createGraphIndex> | null>(null);
  const loading = ref(true);
  const error = ref("");
  const source = ref("");
  const target = ref("");
  const sourceQuery = ref("");
  const targetQuery = ref("");
  const mode = ref<RouteMode>("fewest_hops");
  const constraints = reactive<RouteConstraints>({
    avoid_nodes: [],
    avoid_deadzone: false,
    avoid_high_risk: false,
    avoid_unknown: false,
    avoid_low_confidence: false,
    avoid_one_way: false,
  });
  const selectedNodeId = ref("");
  const selectedEdgeIndex = ref<number | null>(null);
  const routeResult = ref<RouteResult | null>(null);
  const comparedRoutes = ref<Array<Route & { mode: RouteMode }>>([]);
  const activeRouteIndex = ref(0);
  const focusNodeId = ref("");
  const cameraCommand = ref(0);
  const mapStatus = ref("正在读取档案图谱…");

  const nodes = computed(() => graph.value?.nodes ?? {});
  const edges = computed(() => graph.value?.edges ?? []);
  const selectedNode = computed(() =>
    selectedNodeId.value ? nodes.value[selectedNodeId.value] : undefined,
  );
  const selectedEdge = computed(() =>
    selectedEdgeIndex.value === null ? undefined : edges.value[selectedEdgeIndex.value],
  );
  const activeRoute = computed(() => comparedRoutes.value[activeRouteIndex.value]);
  const routeNodeIds = computed(() => new Set(activeRoute.value?.nodes ?? []));
  const routeEdgeKeys = computed(
    () => new Set(activeRoute.value?.steps.map((step) => `${step.source}→${step.target}`) ?? []),
  );

  function search(query: string): SearchCandidate[] {
    return searchNodes(query, nodes.value, 8);
  }

  function setEndpoint(kind: "source" | "target", id: string) {
    if (kind === "source") {
      source.value = id;
      sourceQuery.value = nodes.value[id]?.title || id;
    } else {
      target.value = id;
      targetQuery.value = nodes.value[id]?.title || id;
    }
    selectedNodeId.value = id;
    focus(id);
  }

  function swapEndpoints() {
    [source.value, target.value] = [target.value, source.value];
    [sourceQuery.value, targetQuery.value] = [targetQuery.value, sourceQuery.value];
  }
  function focus(id: string) {
    focusNodeId.value = id;
    cameraCommand.value += 1;
  }
  function resetCamera() {
    focusNodeId.value = "";
    cameraCommand.value += 1;
  }

  function plan() {
    if (!source.value || !target.value || !graphIndex.value) {
      routeResult.value = { status: "invalid_request", reason: "请先选择起点与目标层级。" };
      comparedRoutes.value = [];
      return;
    }
    const request = {
      source: source.value,
      target: target.value,
      constraints: { ...constraints, avoid_nodes: [...constraints.avoid_nodes] },
      max_routes: 3,
    };
    const shortest = planRoutes(graphIndex.value, { ...request, mode: "fewest_hops" });
    const safest = planRoutes(graphIndex.value, { ...request, mode: "safest" });
    if (shortest.status !== "ok" && safest.status !== "ok") {
      routeResult.value = mode.value === "fewest_hops" ? shortest : safest;
      comparedRoutes.value = [];
      return;
    }
    const merged = [
      ...(shortest.status === "ok"
        ? shortest.routes.map((route) => ({ ...route, mode: "fewest_hops" as const }))
        : []),
      ...(safest.status === "ok"
        ? safest.routes.map((route) => ({ ...route, mode: "safest" as const }))
        : []),
    ]
      .filter(
        (route, index, all) =>
          all.findIndex((candidate) => candidate.nodes.join("|") === route.nodes.join("|")) ===
          index,
      )
      .slice(0, 5);
    comparedRoutes.value = merged;
    activeRouteIndex.value = Math.max(
      0,
      merged.findIndex((route) => route.mode === mode.value),
    );
    routeResult.value = { status: "ok", routes: merged };
    mapStatus.value = `已标绘 ${merged.length} 条候选路线。`;
  }

  function selectNode(id: string) {
    selectedNodeId.value = id;
    selectedEdgeIndex.value = null;
    mapStatus.value = `已选择 ${nodes.value[id]?.title || id}`;
  }
  function selectEdge(index: number) {
    selectedEdgeIndex.value = index;
    selectedNodeId.value = "";
  }

  async function load() {
    loading.value = true;
    error.value = "";
    const graphUrl = `${import.meta.env.BASE_URL}data/graph.json`;
    try {
      const response = await fetch(graphUrl, {
        headers: { Accept: "application/json" },
      });
      const contentType = response.headers?.get?.("content-type") ?? "";
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (contentType && !contentType.includes("application/json"))
        throw new Error(
          `服务器返回了 ${contentType || "未知内容类型"}，请确认访问的是 Vite 开发端口`,
        );
      const payload = (await response.json()) as GraphData;
      if (!payload?.nodes || !Array.isArray(payload.edges)) throw new Error("图谱契约无效");
      // Graph builder guarantees one directed edge per source/target pair; route highlights rely on it.
      const directedPairs = new Set<string>();
      for (const edge of payload.edges) {
        const key = `${edge.source}→${edge.target}`;
        if (directedPairs.has(key)) throw new Error(`图谱包含重复有向连接：${key}`);
        directedPairs.add(key);
      }
      const visibleNodes = Object.fromEntries(
        Object.entries(payload.nodes).filter(([, node]) => node.type !== "external"),
      );
      const visibleNodeIds = new Set(Object.keys(visibleNodes));
      const visibleEdges = payload.edges.filter(
        (edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target),
      );
      const visibleGraph: GraphData = {
        ...payload,
        nodes: visibleNodes,
        edges: visibleEdges,
        stats: computeGraphStats([...visibleNodeIds], visibleEdges),
      };
      graph.value = visibleGraph;
      graphIndex.value = createGraphIndex(visibleGraph);
      mapStatus.value = `档案就绪：${visibleNodeIds.size.toLocaleString()} 个层级，${visibleEdges.length.toLocaleString()} 条连接。`;
    } catch (cause) {
      error.value = `无法读取 ${graphUrl}（${cause instanceof Error ? cause.message : "未知错误"}）。请确认已运行 yarn data:sync，并使用 yarn dev 输出的 Vite 地址。`;
      mapStatus.value = "图谱载入失败。";
    } finally {
      loading.value = false;
    }
  }

  onMounted(load);
  return {
    graph,
    nodes,
    edges,
    loading,
    error,
    source,
    target,
    sourceQuery,
    targetQuery,
    mode,
    constraints,
    selectedNodeId,
    selectedNode,
    selectedEdgeIndex,
    selectedEdge,
    routeResult,
    comparedRoutes,
    activeRouteIndex,
    activeRoute,
    routeNodeIds,
    routeEdgeKeys,
    focusNodeId,
    cameraCommand,
    mapStatus,
    search,
    setEndpoint,
    swapEndpoints,
    plan,
    focus,
    resetCamera,
    selectNode,
    selectEdge,
    load,
  };
};
