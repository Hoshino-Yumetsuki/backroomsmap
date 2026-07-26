<script setup lang="ts">
import { ref } from "vue";
import DetailPanel from "~/components/DetailPanel.vue";
import MapLegend from "~/components/MapLegend.vue";
import NavigationPanel from "~/components/NavigationPanel.vue";
import RouteComparison from "~/components/RouteComparison.vue";
import StarChart from "~/components/StarChart.client.vue";
import { useGraphExplorer } from "~/composables/useGraphExplorer";

const explorer = useGraphExplorer();
const mobilePanel = ref<"navigation" | "detail" | null>(null);
const mapError = ref("");
</script>

<template>
  <main class="archive-app">
    <header class="topbar">
      <div class="brand-lockup">
        <span class="brand-mark" aria-hidden="true"><i /><i /><i /></span>
        <div>
          <p>异境交通档案局 / UNAUTHORIZED COPY</p>
          <h1>BACKROOMS <span>STAR CHART</span></h1>
        </div>
      </div>
      <div class="archive-meta">
        <span><b>ARCHIVE</b> BR-CN/TRANSIT</span>
        <span><b>SCHEMA</b> {{ explorer.graph.value?.schema_version || "LEGACY" }}</span>
        <span class="online"
          ><i />{{
            explorer.loading.value ? "SYNCING" : explorer.error.value ? "OFFLINE" : "LOCAL / READY"
          }}</span
        >
      </div>
    </header>

    <div class="mobile-nav" aria-label="移动面板控制">
      <button
        type="button"
        :aria-expanded="mobilePanel === 'navigation'"
        @click="mobilePanel = mobilePanel === 'navigation' ? null : 'navigation'"
      >
        航路检索
      </button>
      <button
        type="button"
        :aria-expanded="mobilePanel === 'detail'"
        @click="mobilePanel = mobilePanel === 'detail' ? null : 'detail'"
      >
        档案详情
      </button>
    </div>

    <div class="workspace">
      <aside class="left-rail" :class="{ 'mobile-open': mobilePanel === 'navigation' }">
        <NavigationPanel
          :nodes="explorer.nodes.value"
          :source="explorer.source.value"
          :target="explorer.target.value"
          :source-query="explorer.sourceQuery.value"
          :target-query="explorer.targetQuery.value"
          :mode="explorer.mode.value"
          :constraints="explorer.constraints"
          :disabled="explorer.loading.value || !!explorer.error.value"
          :search="explorer.search"
          @update:source-query="explorer.sourceQuery.value = $event"
          @update:target-query="explorer.targetQuery.value = $event"
          @update:mode="explorer.mode.value = $event"
          @endpoint="explorer.setEndpoint"
          @swap="explorer.swapEndpoints"
          @plan="
            explorer.plan();
            mobilePanel = null;
          "
        />
      </aside>

      <section class="map-column" aria-labelledby="map-heading">
        <div class="map-heading">
          <div>
            <p class="eyebrow">NETWORK PLATE / LIVE INDEX</p>
            <h2 id="map-heading">已知空间跃迁星图</h2>
          </div>
          <p>
            {{ Object.keys(explorer.nodes.value).length.toLocaleString() }} NODES /
            {{ explorer.edges.value.length.toLocaleString() }} EDGES
          </p>
        </div>

        <div class="map-frame">
          <div v-if="explorer.loading.value" class="map-fallback loading-state" role="status">
            <span class="loader" />
            <p>正在校准档案坐标…</p>
          </div>
          <div v-else-if="explorer.error.value" class="map-fallback error-state" role="alert">
            <strong>MAP DATA UNAVAILABLE</strong>
            <p>{{ explorer.error.value }}</p>
            <button type="button" @click="explorer.load">重新读取</button>
          </div>
          <template v-else-if="explorer.graph.value">
            <StarChart
              :data="explorer.graph.value"
              :selected-node-id="explorer.selectedNodeId.value"
              :selected-edge-index="explorer.selectedEdgeIndex.value"
              :route-node-ids="explorer.routeNodeIds.value"
              :route-edge-keys="explorer.routeEdgeKeys.value"
              :focus-node-id="explorer.focusNodeId.value"
              :camera-command="explorer.cameraCommand.value"
              @node="explorer.selectNode"
              @edge="explorer.selectEdge"
              @error="mapError = $event"
              @status="explorer.mapStatus.value = $event"
            />
            <div v-if="mapError" class="webgl-warning" role="alert">
              {{ mapError }}。请使用搜索、详情与文本路线继续操作。
            </div>
          </template>
          <MapLegend />
        </div>

        <div class="status-line" role="status" aria-live="polite">
          <span>STATUS</span>
          <p>{{ explorer.mapStatus.value }}</p>
          <button
            v-if="explorer.selectedNodeId.value"
            type="button"
            @click="explorer.focus(explorer.selectedNodeId.value)"
          >
            聚焦所选</button
          ><button type="button" @click="explorer.resetCamera">重置视角</button>
        </div>

        <div
          v-if="explorer.routeResult.value?.status && explorer.routeResult.value.status !== 'ok'"
          class="route-error"
          role="alert"
        >
          <strong>{{
            explorer.routeResult.value.status === "invalid_request"
              ? "查询不完整"
              : "未发现可行路线"
          }}</strong>
          <p v-if="explorer.routeResult.value.status === 'invalid_request'">
            {{ explorer.routeResult.value.reason }}
          </p>
          <p v-else>
            {{
              explorer.routeResult.value.reason === "filtered_disconnection"
                ? "当前避让条件切断了所有已知路线，请逐项放宽。"
                : "起点与目标在现有档案图中不可达。"
            }}
          </p>
        </div>

        <RouteComparison
          :routes="explorer.comparedRoutes.value"
          :active-index="explorer.activeRouteIndex.value"
          :nodes="explorer.nodes.value"
          @select="explorer.activeRouteIndex.value = $event"
          @focus="
            explorer.selectNode($event);
            explorer.focus($event);
          "
        />
      </section>

      <aside class="right-rail" :class="{ 'mobile-open': mobilePanel === 'detail' }">
        <DetailPanel
          :node-id="explorer.selectedNodeId.value"
          :node="explorer.selectedNode.value"
          :edge="explorer.selectedEdge.value"
          :nodes="explorer.nodes.value"
          :edges="explorer.edges.value"
          @focus="
            explorer.selectNode($event);
            explorer.focus($event);
          "
          @source="explorer.setEndpoint('source', $event)"
          @target="explorer.setEndpoint('target', $event)"
        />
      </aside>
    </div>

    <footer class="footer-strip">
      <span>DATA: WIKIDOT ARCHIVE / LOCAL SNAPSHOT</span
      ><span>ALL ROUTES ARE UNVERIFIED FIELD INTELLIGENCE</span
      ><span>BUILD {{ explorer.graph.value?.corpus_fingerprint?.slice(0, 8) || "NO-DATA" }}</span>
    </footer>
  </main>
</template>
