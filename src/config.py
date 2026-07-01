import os

# Base Directories
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
RAW_DIR = os.path.join(DATA_DIR, "raw")
OUTPUT_DIR = os.path.join(DATA_DIR, "output")

# Target Wikidot Backrooms CN URLs
WIKIDOT_BASE_URL = "https://backrooms-wiki-cn.wikidot.com"

# Hub Pages to discover levels
HUB_URLS = [
    f"{WIKIDOT_BASE_URL}/normal-levels-i",
    f"{WIKIDOT_BASE_URL}/normal-levels-cn-i",
    f"{WIKIDOT_BASE_URL}/normal-levels-cn-ii",
    f"{WIKIDOT_BASE_URL}/sub-layers-cn",
]

# Request Configuration
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36 Edg/149.0.0.0",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7",
}

# Crawling settings
CRAWL_DELAY = 1.0  # seconds between requests to avoid rate limits

# Target CSS Selectors / DOM IDs
MAIN_CONTENT_SELECTOR = "#page-content"

# Characters used as decorative wrappers around headers (stripped before matching)
HEADER_DECORATION_CHARS = " \t　-=~*«»―—◈＞|/／⬩\"\"''·.•☆★○◎●_#"

# RegEx patterns for the combined "Entrances and Exits" parent header
ENTRANCE_EXIT_COMBINED_PATTERNS = [
    r"入口[与和及與]出口",
    r"出口[与和及與]入口",
    r"出入口",
    r"入口[/／]出口",
    r"入口\s*[&＆]\s*出口",
    r"entrances?\s*(and|&)\s*exits?",
    r"exits?\s*(and|&)\s*entrances?",
    r"入口和逃生地点",
]

# RegEx patterns for individual sub-section headers (case insensitive)
ENTRANCE_HEADER_PATTERNS = [
    r"^(已知|主要|常用|常见|常规|其他|其它|前|后|通用|单向|單向|部分|特殊|已查明的|已证实的|未证实的)?入口[:：]?\s*$",
    r"^entrances?[:：]?\s*$",
    r"^ways?\s*in[:：]?\s*$",
    r"^如何(进入|抵达)[:：]?\s*$",
    r"^获取方法[:：]?\s*$",
]

EXIT_HEADER_PATTERNS = [
    r"^(已知|主要|常用|常见|常规|其他|其它|前|后|单向|單向|部分|特殊|安全)?出口[:：]?\s*$",
    r"^exits?[:：]?\s*$",
    r"^ways?\s*out[:：]?\s*$",
    r"^如何(离开|脱出|走出|返回)[:：]?\s*$",
    r"^(出口路线|链接点及出口|关于出口|识别出口与逃离)[:：]?\s*$",
]

# Link prefixes considered as level pages in the CN wiki
LEVEL_LINK_PREFIXES = [
    "level-",
    "sub-layer-",
    "manila-room",
    "the-hub",
    "the-end",
    "the-void",
    "the-backrooms",
]
