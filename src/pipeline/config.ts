import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const config = {
  root,
  dataDir: path.join(root, "data"),
  rawDir: path.join(root, "data/raw"),
  outputDir: path.join(root, "data/output"),
  publicDataDir: path.join(root, "public/data"),
  baseUrl: "https://backrooms-wiki-cn.wikidot.com",
  hubUrls: [
    "https://backrooms-wiki-cn.wikidot.com/normal-levels-i",
    "https://backrooms-wiki-cn.wikidot.com/normal-levels-cn-i",
    "https://backrooms-wiki-cn.wikidot.com/normal-levels-cn-ii",
    "https://backrooms-wiki-cn.wikidot.com/sub-layers-cn",
  ],
  headers: {
    "user-agent": "Mozilla/5.0 (compatible; BackroomsMap/1.0)",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.7",
  },
  contentSelector: "#page-content",
  headerDecoration: " \t　-=~*«»―—◈＞|/／⬩\"'·.•☆★○◎●_#",
} as const;

export const combinedHeaderPatterns = [
  /入口[与和及與]出口/i,
  /出口[与和及與]入口/i,
  /出入口/i,
  /入口[/／]出口/i,
  /入口\s*[&＆]\s*出口/i,
  /entrances?\s*(and|&)\s*exits?/i,
  /exits?\s*(and|&)\s*entrances?/i,
  /入口和逃生地点/i,
];
export const entranceHeaderPatterns = [
  /^(已知|主要|常用|常见|常规|其他|其它|前|后|通用|单向|單向|部分|特殊|已查明的|已证实的|未证实的)?入口[:：]?\s*$/i,
  /^entrances?[:：]?\s*$/i,
  /^ways?\s*in[:：]?\s*$/i,
  /^如何(进入|抵达)[:：]?\s*$/i,
  /^获取方法[:：]?\s*$/i,
];
export const exitHeaderPatterns = [
  /^(已知|主要|常用|常见|常规|其他|其它|前|后|单向|單向|部分|特殊|安全)?出口[:：]?\s*$/i,
  /^exits?[:：]?\s*$/i,
  /^ways?\s*out[:：]?\s*$/i,
  /^如何(离开|脱出|走出|返回)[:：]?\s*$/i,
  /^(出口路线|链接点及出口|关于出口|识别出口与逃离)[:：]?\s*$/i,
];
