<script setup lang="ts">
import { computed } from "vue";
import type { Route } from "~/types/domain";

type ComparedRoute = Route & { mode: "fewest_hops" | "safest" };
const props = defineProps<{
  routes: ComparedRoute[];
  activeIndex: number;
  nodes: Record<string, { title: string }>;
}>();
const emit = defineEmits<{ select: [index: number]; focus: [id: string] }>();

const active = computed(() => props.routes[props.activeIndex]);
const routeLabel = (route: ComparedRoute, index: number) =>
  `${route.mode === "fewest_hops" ? "最短" : "安全"} ${String(index + 1).padStart(2, "0")}`;
</script>

<template>
  <section v-if="routes.length" class="route-comparison" aria-labelledby="route-heading">
    <header class="section-heading">
      <div>
        <p class="eyebrow">ROUTE COMPARISON / 02</p>
        <h2 id="route-heading">候选切行路径</h2>
      </div>
      <p>{{ routes.length }} 条非循环路径</p>
    </header>

    <div class="route-tabs" aria-label="候选路线">
      <button
        v-for="(route, index) in routes"
        :key="route.nodes.join('|')"
        type="button"
        :aria-pressed="activeIndex === index"
        @click="emit('select', index)"
      >
        <span>{{ routeLabel(route, index) }}</span>
        <strong>{{ route.hop_count }} 跃迁</strong>
      </button>
    </div>

    <div v-if="active" class="route-sheet">
      <dl class="route-metrics">
        <div>
          <dt>总风险</dt>
          <dd>{{ active.total_cost.toFixed(1) }}</dd>
        </div>
        <div>
          <dt>最高难度</dt>
          <dd>{{ active.worst_survival_difficulty || "未知" }}</dd>
        </div>
        <div>
          <dt>低可信</dt>
          <dd>{{ active.low_confidence_steps }}</dd>
        </div>
        <div>
          <dt>单向</dt>
          <dd>{{ active.one_way_steps }}</dd>
        </div>
      </dl>

      <ol class="route-steps">
        <li v-for="(step, index) in active.steps" :key="`${step.source}-${step.target}-${index}`">
          <button type="button" @click="emit('focus', step.target)">
            <span class="step-number">{{ String(index + 1).padStart(2, "0") }}</span>
            <span class="step-copy">
              <span class="step-path"
                ><b>{{ nodes[step.source]?.title || step.source }}</b
                ><span aria-hidden="true">→</span
                ><b>{{ nodes[step.target]?.title || step.target }}</b></span
              >
              <span>{{ step.descriptions[0]?.text || "档案未记录穿越方法。" }}</span>
            </span>
            <span class="confidence" :data-level="step.confidence">{{
              step.confidence === "low"
                ? "低可信"
                : step.edge.edge_type === "bidirectional"
                  ? "双向"
                  : "单向"
            }}</span>
          </button>
        </li>
      </ol>
    </div>
  </section>
</template>
