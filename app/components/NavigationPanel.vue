<script setup lang="ts">
import { computed, ref } from "vue";
import type { GraphNode, RouteConstraints, RouteMode, SearchCandidate } from "~/types/domain";

const props = defineProps<{
  nodes: Record<string, GraphNode>;
  source: string;
  target: string;
  sourceQuery: string;
  targetQuery: string;
  mode: RouteMode;
  constraints: RouteConstraints;
  disabled?: boolean;
  search: (query: string) => SearchCandidate[];
}>();
const emit = defineEmits<{
  "update:source-query": [value: string];
  "update:target-query": [value: string];
  "update:mode": [value: RouteMode];
  endpoint: [kind: "source" | "target", id: string];
  swap: [];
  plan: [];
}>();

const openField = ref<"source" | "target" | null>(null);
const activeIndex = ref(-1);
const sourceMatches = computed(() => props.search(props.sourceQuery));
const targetMatches = computed(() => props.search(props.targetQuery));

function matches(kind: "source" | "target") {
  return kind === "source" ? sourceMatches.value : targetMatches.value;
}
function open(kind: "source" | "target") {
  openField.value = kind;
  activeIndex.value = -1;
}
function onSearchKeydown(kind: "source" | "target", event: KeyboardEvent) {
  const candidates = matches(kind);
  if (event.key === "Escape") {
    openField.value = null;
    activeIndex.value = -1;
    return;
  }
  if (!candidates.length) return;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    openField.value = kind;
    activeIndex.value = (activeIndex.value + 1) % candidates.length;
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    openField.value = kind;
    activeIndex.value = activeIndex.value <= 0 ? candidates.length - 1 : activeIndex.value - 1;
  } else if (event.key === "Enter" && openField.value === kind && activeIndex.value >= 0) {
    event.preventDefault();
    choose(kind, candidates[activeIndex.value]!.id);
  }
}

function choose(kind: "source" | "target", id: string) {
  emit("endpoint", kind, id);
  openField.value = null;
  activeIndex.value = -1;
}
</script>

<template>
  <section class="panel navigation-panel" aria-labelledby="navigation-heading">
    <header class="panel-header">
      <p class="eyebrow">TRANSIT QUERY / 01</p>
      <h2 id="navigation-heading">航路检索</h2>
      <p>在已确认的层级连接中，对比最短与风险最低的穿越方案。</p>
    </header>

    <form class="navigation-form" @submit.prevent="emit('plan')">
      <div class="endpoint-field">
        <label for="source-search"
          ><span>起点</span><small>{{ source || "未锁定" }}</small></label
        >
        <input
          id="source-search"
          :value="sourceQuery"
          type="search"
          autocomplete="off"
          placeholder="层级编号或档案标题"
          aria-controls="source-results"
          :aria-expanded="openField === 'source'"
          @focus="open('source')"
          @input="
            emit('update:source-query', ($event.target as HTMLInputElement).value);
            open('source');
          "
          @keydown="onSearchKeydown('source', $event)"
        />
        <ul
          v-if="openField === 'source' && sourceMatches.length"
          id="source-results"
          class="search-results"
          aria-label="起点搜索结果"
        >
          <li v-for="(candidate, index) in sourceMatches" :key="candidate.id">
            <button
              type="button"
              :class="{ active: activeIndex === index }"
              @mouseenter="activeIndex = index"
              @click="choose('source', candidate.id)"
            >
              <span>{{ candidate.title }}</span
              ><code>{{ candidate.id }}</code>
            </button>
          </li>
        </ul>
      </div>

      <button class="swap-button" type="button" aria-label="交换起点与目标" @click="emit('swap')">
        <span aria-hidden="true">⇅</span> 交换坐标
      </button>

      <div class="endpoint-field">
        <label for="target-search"
          ><span>目标</span><small>{{ target || "未锁定" }}</small></label
        >
        <input
          id="target-search"
          :value="targetQuery"
          type="search"
          autocomplete="off"
          placeholder="层级编号或档案标题"
          aria-controls="target-results"
          :aria-expanded="openField === 'target'"
          @focus="open('target')"
          @input="
            emit('update:target-query', ($event.target as HTMLInputElement).value);
            open('target');
          "
          @keydown="onSearchKeydown('target', $event)"
        />
        <ul
          v-if="openField === 'target' && targetMatches.length"
          id="target-results"
          class="search-results"
          aria-label="目标搜索结果"
        >
          <li v-for="(candidate, index) in targetMatches" :key="candidate.id">
            <button
              type="button"
              :class="{ active: activeIndex === index }"
              @mouseenter="activeIndex = index"
              @click="choose('target', candidate.id)"
            >
              <span>{{ candidate.title }}</span
              ><code>{{ candidate.id }}</code>
            </button>
          </li>
        </ul>
      </div>

      <fieldset class="mode-switch">
        <legend>优先目标</legend>
        <label
          ><input
            :checked="mode === 'fewest_hops'"
            type="radio"
            name="mode"
            @change="emit('update:mode', 'fewest_hops')"
          /><span>最少跃迁</span></label
        >
        <label
          ><input
            :checked="mode === 'safest'"
            type="radio"
            name="mode"
            @change="emit('update:mode', 'safest')"
          /><span>最低风险</span></label
        >
      </fieldset>

      <fieldset class="constraints">
        <legend>硬性避让</legend>
        <label
          ><input v-model="constraints.avoid_deadzone" type="checkbox" /><span
            >死区档案</span
          ></label
        >
        <label
          ><input v-model="constraints.avoid_high_risk" type="checkbox" /><span
            >Class 4–5</span
          ></label
        >
        <label
          ><input v-model="constraints.avoid_unknown" type="checkbox" /><span
            >未知 / 外部</span
          ></label
        >
        <label
          ><input v-model="constraints.avoid_low_confidence" type="checkbox" /><span
            >低可信连接</span
          ></label
        >
        <label
          ><input v-model="constraints.avoid_one_way" type="checkbox" /><span>单向通道</span></label
        >
      </fieldset>

      <button class="primary-action" type="submit" :disabled="disabled || !source || !target">
        计算并比对路线 <span aria-hidden="true">→</span>
      </button>
    </form>
  </section>
</template>
