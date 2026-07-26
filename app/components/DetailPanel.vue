<script setup lang="ts">
import { computed } from "vue";
import type { EdgeData, GraphNode } from "~/types/domain";

const props = defineProps<{
  nodeId: string;
  node?: GraphNode;
  edge?: EdgeData;
  nodes: Record<string, GraphNode>;
  edges: EdgeData[];
}>();
const emit = defineEmits<{ focus: [id: string]; source: [id: string]; target: [id: string] }>();

const connections = computed(() =>
  props.nodeId
    ? props.edges
        .filter((edge) => edge.source === props.nodeId || edge.target === props.nodeId)
        .slice(0, 12)
    : [],
);
const difficulty = computed(() => props.node?.survival_difficulty || "unknown");
</script>

<template>
  <section class="panel detail-panel" aria-labelledby="detail-heading">
    <header class="panel-header">
      <p class="eyebrow">ARCHIVE INSPECTOR / 03</p>
      <h2 id="detail-heading">档案详情</h2>
    </header>

    <div v-if="node" class="node-detail">
      <div class="archive-stamp">
        <span>SELECTED NODE</span><strong>{{ nodeId }}</strong>
      </div>
      <h3>{{ node.title }}</h3>
      <dl class="detail-grid">
        <div>
          <dt>生存难度</dt>
          <dd><span class="risk-dot" :data-risk="difficulty" />{{ difficulty }}</dd>
        </div>
        <div>
          <dt>实体密度</dt>
          <dd>{{ node.entity_count }}</dd>
        </div>
        <div>
          <dt>档案分类</dt>
          <dd>{{ node.type }}</dd>
        </div>
        <div>
          <dt>已知连接</dt>
          <dd>{{ connections.length }}{{ edges.length > 12 ? "+" : "" }}</dd>
        </div>
      </dl>
      <div class="detail-actions">
        <button type="button" @click="emit('source', nodeId)">设为起点</button>
        <button type="button" @click="emit('target', nodeId)">设为目标</button>
        <a v-if="node.url" :href="node.url" target="_blank" rel="noreferrer">原始档案 ↗</a>
      </div>
      <div class="connection-list">
        <h4>邻接记录</h4>
        <button
          v-for="connection in connections"
          :key="`${connection.source}-${connection.target}`"
          type="button"
          @click="
            emit('focus', connection.source === nodeId ? connection.target : connection.source)
          "
        >
          <span>{{ connection.source === nodeId ? "OUT" : "IN" }}</span>
          <b>{{
            nodes[connection.source === nodeId ? connection.target : connection.source]?.title ||
            (connection.source === nodeId ? connection.target : connection.source)
          }}</b>
          <small>{{ connection.evidence_text_only ? "文本推断" : connection.edge_type }}</small>
        </button>
      </div>
    </div>

    <div v-else-if="edge" class="edge-detail">
      <div class="archive-stamp">
        <span>SELECTED CONNECTION</span><strong>{{ edge.edge_type }}</strong>
      </div>
      <h3>
        {{ nodes[edge.source]?.title || edge.source }} <span aria-hidden="true">→</span>
        {{ nodes[edge.target]?.title || edge.target }}
      </h3>
      <dl class="detail-grid">
        <div>
          <dt>出口证据</dt>
          <dd>{{ edge.evidence_exit ? "已确认" : "无" }}</dd>
        </div>
        <div>
          <dt>入口证据</dt>
          <dd>{{ edge.evidence_entrance ? "已确认" : "无" }}</dd>
        </div>
        <div>
          <dt>文本推断</dt>
          <dd>{{ edge.evidence_text_only ? "是 · 低可信" : "否" }}</dd>
        </div>
      </dl>
      <div class="evidence-copy">
        <h4>穿越方法</h4>
        <p v-for="method in [...edge.exit_methods, ...edge.entrance_methods]" :key="method">
          {{ method }}
        </p>
        <p v-if="![...edge.exit_methods, ...edge.entrance_methods].length">档案未记录可读方法。</p>
      </div>
    </div>

    <div v-else class="empty-detail">
      <div class="reticle" aria-hidden="true" />
      <p>选择星图中的层级或连接，以读取证据、风险与穿越方法。</p>
    </div>
  </section>
</template>
