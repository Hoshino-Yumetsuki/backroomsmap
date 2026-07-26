<template>
  <details class="map-legend">
    <summary>图例 / LEGEND</summary>
    <div class="legend-grid">
      <section>
        <h3>生存难度</h3>
        <ul>
          <li><i class="dot safe" />Class 0–1</li>
          <li><i class="dot caution" />Class 2–3</li>
          <li><i class="dot danger" />Class 4–5</li>
          <li><i class="dot unknown" />未知 / 外部</li>
        </ul>
      </section>
      <section>
        <h3>连接证据</h3>
        <ul>
          <li><i class="line solid" />档案链接</li>
          <li><i class="line dashed" />文本推断</li>
          <li><i class="arrow" />有向跃迁</li>
          <li><i class="ring" />当前选择</li>
        </ul>
      </section>
    </div>
  </details>
</template>
