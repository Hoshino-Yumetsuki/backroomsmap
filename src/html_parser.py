import re
import logging
from typing import List, Set, Tuple, Optional, Dict
from bs4 import BeautifulSoup, Tag, NavigableString

from src.config import (
    ENTRANCE_EXIT_COMBINED_PATTERNS,
    ENTRANCE_HEADER_PATTERNS,
    EXIT_HEADER_PATTERNS,
    HEADER_DECORATION_CHARS,
    WIKIDOT_BASE_URL
)
from src.models import LevelParsedData, ConnectionDetail
from src.normalizer import normalize_level_id

HEADER_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6"}

SD_CLASS_RE = re.compile(r'^class-([0-5])$')
SD_SPECIAL_CLASSES = frozenset({"habitable", "deadzone", "pending", "unknown"})

ENTITY_NONE_RE = re.compile(
    r"无实体|没有实体|不存在实体|无已知实体|尚未发现实体|未发现任何实体|"
    r"不会遭遇.*实体|无任何实体|不存在任何实体|实体.*不存在|"
    r"no\s+entit|no\s+known\s+entit",
    re.IGNORECASE
)
ENTITY_MASSIVE_RE = re.compile(
    r"大量.*实体|充斥.*实体|极多.*实体|无数.*实体|密集.*实体|"
    r"实体.*大量|实体.*充斥|实体.*极多|实体.*密集|"
    r"实体.*泛滥|遍布.*实体|数不清.*实体",
    re.IGNORECASE
)
ENTITY_MANY_RE = re.compile(
    r"众多.*实体|各种.*实体|许多.*实体|大批.*实体|不少.*实体|"
    r"实体.*众多|实体.*许多|实体.*频繁|常见.*实体|"
    r"多种.*实体|各类.*实体|丰富.*实体",
    re.IGNORECASE
)
ENTITY_FEW_RE = re.compile(
    r"少量.*实体|极少.*实体|稀少.*实体|偶尔.*实体|罕见.*实体|"
    r"实体.*少量|实体.*极少|实体.*稀少|实体.*罕见|"
    r"仅存在.*实体|仅有.*实体|只有.*一.*实体|少见.*实体|"
    r"实体.*偶尔|少数.*实体",
    re.IGNORECASE
)
ENTITY_HEADER_RE = re.compile(r"^实体[:：]?$|^Entit", re.IGNORECASE)

BARE_LEVEL_RE = re.compile(
    r"^(?:level\s*[-\s]?\s*[a-z0-9.\-]+|层级\s*[a-z0-9.\-]+)$",
    re.IGNORECASE
)

FOOTER_NAV_RE = re.compile(r"[«»].*\|.*[«»]|«.*Level.*»|«.*层级.*»")
CREDIT_RE = re.compile(
    r"‡\s*(授权|引用|隐藏)|著作信息|请按如下方式引用|来自后室.*维基|creativecommons\.org|C\.L\.I\.P\.P\.\s*协议",
    re.IGNORECASE
)
FOOTNOTE_RE = re.compile(r"^Footnotes?\s*$", re.IGNORECASE)

AUTHOR_BLOCK_RE = re.compile(
    r"作者信息|隐藏作者|收起作者|作者（|作者\(|我写的其|更多该作者|作者与译者|作者和译者|"
    r"Author\s*Info|Hide\s*Author|写的.*页面",
    re.IGNORECASE
)

AUTHOR_CONTENT_RE = re.compile(
    r"作者[为是]|译者[：:]|版式作者|页面的作者|作者页|"
    r"我写的其它页面|我写的其他页面|更多该作者的作品|"
    r"Written\s+by|Translated\s+by|Author:\s",
    re.IGNORECASE
)

IGNORED_CLASSES = frozenset({
    "credit",
    "license",
    "author",
    "author-box",
    "license-box",
    "footnotes-footer",
    "footnote-footer",
    "footnote",
    "scp-image-block",
    "scp-image-caption",
    "footer-wikiwalk-nav",
    "prw54353",
    "comments",
    "thread-container",
    "post-container",
    "page-options-container",
    "wd-layout-custom-outer",
    "owrap-y-scroll",
    "printuser",
    "user-card",
    "info-container",
    "page-rate-widget-box",
})

IGNORED_ID_KEYWORDS = frozenset({
    "credit", "author", "license", "footnote", "comment", "thread", "signature"
})


class WikidotHTMLParser:
    def __init__(self):
        self.combined_regexes = [re.compile(p, re.IGNORECASE) for p in ENTRANCE_EXIT_COMBINED_PATTERNS]
        self.entrance_regexes = [re.compile(p, re.IGNORECASE) for p in ENTRANCE_HEADER_PATTERNS]
        self.exit_regexes = [re.compile(p, re.IGNORECASE) for p in EXIT_HEADER_PATTERNS]

    def _strip_decoration(self, text: str) -> str:
        return text.strip(HEADER_DECORATION_CHARS)

    def _match_header(self, text: str, regexes: List[re.Pattern]) -> bool:
        cleaned = self._strip_decoration(text.strip())
        return any(r.search(cleaned) for r in regexes)

    def _header_level(self, tag: Tag) -> int:
        if tag.name in HEADER_TAGS:
            return int(tag.name[1])
        return 99

    def _is_stop_content(self, text: str) -> bool:
        return bool(CREDIT_RE.search(text) or FOOTNOTE_RE.search(text.strip()) or AUTHOR_CONTENT_RE.search(text))

    def _tag_has_ignored_class(self, tag: Tag) -> bool:
        if not tag.attrs:
            return False
        classes = tag.get("class", [])
        if isinstance(classes, str):
            classes = [classes]
        classes_lower = {c.lower() for c in classes}
        elem_id = str(tag.get("id", "")).lower()
        if classes_lower & IGNORED_CLASSES:
            return True
        if any(x in elem_id for x in IGNORED_ID_KEYWORDS):
            return True
        return False

    def _is_footer_nav(self, text: str) -> bool:
        return bool(FOOTER_NAV_RE.search(text))

    def _is_author_collapsible(self, block: Tag) -> bool:
        folded = block.find("div", class_="collapsible-block-folded")
        if folded:
            fold_text = folded.get_text().strip()
            if AUTHOR_BLOCK_RE.search(fold_text):
                return True
        unfolded_link = block.find("div", class_="collapsible-block-unfolded-link")
        if unfolded_link:
            link_text = unfolded_link.get_text().strip()
            if AUTHOR_BLOCK_RE.search(link_text):
                return True
        content = block.find("div", class_="collapsible-block-content")
        if content:
            content_text = content.get_text()[:200]
            if AUTHOR_CONTENT_RE.search(content_text):
                return True
        return False

    def _extract_survival_difficulty(self, soup: BeautifulSoup) -> Optional[str]:
        sd = soup.find("div", class_=lambda c: c and "sd-container" in c)
        if not sd:
            return None
        top_box = sd.find("div", class_=lambda c: c and "top-box" in c)
        if not top_box:
            return None
        for cls in top_box.get("class", []):
            m = SD_CLASS_RE.match(cls)
            if m:
                return f"class-{m.group(1)}"
            if cls in SD_SPECIAL_CLASSES:
                return cls
        return None

    def _extract_entity_count(self, soup: BeautifulSoup) -> str:
        entity_text = ""
        for h in soup.find_all(list(HEADER_TAGS)):
            text = h.get_text().strip()
            if ENTITY_HEADER_RE.match(text):
                curr = h.next_sibling
                parts = []
                while curr:
                    if hasattr(curr, "name") and curr.name in HEADER_TAGS:
                        break
                    if hasattr(curr, "get_text"):
                        parts.append(curr.get_text())
                    elif isinstance(curr, str):
                        parts.append(curr)
                    curr = curr.next_sibling
                entity_text = re.sub(r"\s+", " ", " ".join(parts)).strip()
                break

        if not entity_text:
            return "unknown"
        if ENTITY_NONE_RE.search(entity_text):
            return "none"
        if ENTITY_MASSIVE_RE.search(entity_text):
            return "massive"
        if ENTITY_MANY_RE.search(entity_text):
            return "many"
        if ENTITY_FEW_RE.search(entity_text):
            return "few"
        return "some"

    def _extract_connections(self, nodes: List[Tag]) -> Tuple[str, List[ConnectionDetail]]:
        raw_parts = []
        seen_targets: Dict[str, List[str]] = {}

        transition_keywords_link = [
            "通往", "进入", "到达", "离开", "前往", "切入", "切出",
            "来到", "送到", "带到", "掉入", "坠入", "回到", "返回",
            "出口", "入口", "通向", "传送", "抵达", "穿过", "跌入",
            "降落", "滑入", "跳入", "走入", "走进", "落入",
            "noclip", "no-clip",
        ]
        transition_keywords_text = [
            "通往", "进入", "到达", "离开", "前往", "切入", "切出",
            "来到", "送到", "带到", "掉入", "坠入", "回到", "返回",
            "抵达", "穿过", "跌入", "降落", "滑入", "跳入", "走入",
            "走进", "落入", "noclip", "no-clip",
        ]

        preceding_paragraph = ""

        for node in nodes:
            if isinstance(node, NavigableString):
                raw_parts.append(str(node))
                continue

            if self._tag_has_ignored_class(node):
                continue

            node_text = node.get_text()
            if self._is_footer_nav(node_text):
                continue
            if AUTHOR_CONTENT_RE.search(node_text):
                continue
            raw_parts.append(node_text)

            content_elements = []
            is_list = False
            if node.name in ("ul", "ol"):
                content_elements = node.find_all("li", recursive=False)
                is_list = True
            elif node.name in ("dl",):
                content_elements = node.find_all(["dt", "dd"], recursive=False)
            else:
                content_elements = [node]
                preceding_paragraph = re.sub(r"\s+", " ", node_text).strip()

            for elem in content_elements:
                if self._tag_has_ignored_class(elem):
                    continue
                elem_text = elem.get_text().strip()
                elem_text = re.sub(r"\s+", " ", elem_text)
                if not elem_text or len(elem_text) < 2:
                    continue
                if AUTHOR_CONTENT_RE.search(elem_text):
                    continue

                links_in_elem = elem.find_all("a", href=True)
                found_any = False
                for a in links_in_elem:
                    if self._tag_has_ignored_class(a):
                        continue
                    href = a["href"].strip()
                    if href.startswith("javascript:"):
                        continue
                    if "creativecommons.org" in href or "wikidot.com/local--" in href:
                        continue
                    if "wikidot.com/user:" in href or "wikidot.com/user-info" in href:
                        continue
                    if href.startswith("/") or "backrooms-wiki" in href:
                        clean_href = href.rstrip("/")
                        clean_href = re.sub(r"/offset/\d+$", "", clean_href)
                        clean_href = re.sub(r"/noredirect/true$", "", clean_href, flags=re.IGNORECASE)
                        slug = clean_href.split("/")[-1].split("?")[0].split("#")[0]
                        norm = normalize_level_id(slug)
                        if norm:
                            has_transition = any(kw in elem_text for kw in transition_keywords_link)
                            if has_transition or "level" in elem_text.lower() or "层级" in elem_text:
                                found_any = True
                                method_text = elem_text
                                if is_list and BARE_LEVEL_RE.match(elem_text) and preceding_paragraph:
                                    method_text = preceding_paragraph
                                if norm not in seen_targets:
                                    seen_targets[norm] = []
                                seen_targets[norm].append(method_text)

                if not found_any:
                    has_transition = any(kw in elem_text for kw in transition_keywords_text)

                    if has_transition or ("level" in elem_text.lower() or "层级" in elem_text):
                        clean_text = ""
                        for child in elem.descendants:
                            if isinstance(child, str):
                                if not self._tag_has_ignored_class(child.parent):
                                    clean_text += child + " "
                        clean_text = re.sub(r"\s+", " ", clean_text).strip()

                        level_mentions = re.findall(
                            r"\b(?:level\s+[a-z0-9.\-]+|sub-layer\s+[a-z0-9.\-]+)\b",
                            clean_text,
                            re.IGNORECASE
                        )
                        zh_mentions = re.findall(
                            r"(?:层级|副层级|第)\s*([a-z0-9.\-]+)\s*(?:层)?",
                            clean_text,
                            re.IGNORECASE
                        )

                        all_mentions = level_mentions + [f"level-{m}" for m in zh_mentions]
                        for mention in all_mentions:
                            norm = normalize_level_id(mention)
                            if norm:
                                if norm not in seen_targets:
                                    seen_targets[norm] = []
                                seen_targets[norm].append(elem_text)

        connections: List[ConnectionDetail] = []
        for target, methods in seen_targets.items():
            combined_method = " | ".join(dict.fromkeys(methods))
            has_link = False
            for node in nodes:
                if isinstance(node, Tag):
                    for a in node.find_all("a", href=True):
                        if self._tag_has_ignored_class(a):
                            continue
                        link_href = a["href"].strip().rstrip("/")
                        link_href = re.sub(r"/offset/\d+$", "", link_href)
                        link_href = re.sub(r"/noredirect/true$", "", link_href, flags=re.IGNORECASE)
                        link_slug = link_href.split("/")[-1].split("?")[0].split("#")[0]
                        if normalize_level_id(link_slug) == target:
                            has_link = True
                            break
                    if has_link:
                        break
            connections.append(ConnectionDetail(
                target=target,
                method=combined_method,
                is_text_only=not has_link
            ))

        full_text = "\n".join(raw_parts).strip()
        return full_text, connections

    def _find_all_headers_in_order(self, soup: BeautifulSoup) -> List[Tag]:
        return soup.find_all(list(HEADER_TAGS))

    def parse_level_html(self, raw_json_data: dict) -> LevelParsedData:
        level_id = raw_json_data["id"]
        url = raw_json_data["url"]
        title = raw_json_data["title"]
        raw_html = raw_json_data["raw_html"]

        soup = BeautifulSoup(raw_html, "html.parser")

        survival_difficulty = self._extract_survival_difficulty(soup)
        entity_count = self._extract_entity_count(soup)

        for tag in list(soup.find_all(True)):
            if tag.name and tag.attrs and self._tag_has_ignored_class(tag):
                tag.decompose()

        for cb in list(soup.find_all("div", class_="collapsible-block")):
            if self._is_author_collapsible(cb):
                cb.decompose()

        all_headers = self._find_all_headers_in_order(soup)

        combined_idx = None
        ent_idx = None
        exit_idx = None

        for i, h in enumerate(all_headers):
            text = h.get_text().strip()
            if len(text) > 60:
                continue
            if combined_idx is None and self._match_header(text, self.combined_regexes):
                combined_idx = i
            if ent_idx is None and self._match_header(text, self.entrance_regexes):
                ent_idx = i
            if exit_idx is None and self._match_header(text, self.exit_regexes):
                exit_idx = i

        ent_text = ""
        exit_text = ""
        entrances: List[ConnectionDetail] = []
        exits: List[ConnectionDetail] = []

        if combined_idx is not None:
            combined_h = all_headers[combined_idx]
            combined_level = self._header_level(combined_h)

            sub_ent_idx = None
            sub_exit_idx = None
            end_idx = None

            for j in range(combined_idx + 1, len(all_headers)):
                h = all_headers[j]
                h_level = self._header_level(h)
                text = h.get_text().strip()

                if h_level <= combined_level:
                    end_idx = j
                    break
                if self._is_stop_content(text):
                    end_idx = j
                    break
                if len(text) < 40:
                    if sub_ent_idx is None and self._match_header(text, self.entrance_regexes):
                        sub_ent_idx = j
                    elif sub_exit_idx is None and self._match_header(text, self.exit_regexes):
                        sub_exit_idx = j

            end_tag = all_headers[end_idx] if end_idx is not None else None

            if sub_ent_idx is not None and sub_exit_idx is not None:
                ent_nodes = self._collect_between(all_headers[sub_ent_idx], all_headers[sub_exit_idx])
                exit_nodes = self._collect_between(all_headers[sub_exit_idx], end_tag)
                ent_text, entrances = self._extract_connections(ent_nodes)
                exit_text, exits = self._extract_connections(exit_nodes)
            elif sub_ent_idx is not None:
                ent_nodes = self._collect_between(all_headers[sub_ent_idx], end_tag)
                ent_text, entrances = self._extract_connections(ent_nodes)
            elif sub_exit_idx is not None:
                exit_nodes = self._collect_between(all_headers[sub_exit_idx], end_tag)
                exit_text, exits = self._extract_connections(exit_nodes)
            else:
                all_nodes = self._collect_between(combined_h, end_tag)
                ent_nodes_split, exit_nodes_split = self._split_by_inline_markers(all_nodes)
                if ent_nodes_split is not None or exit_nodes_split is not None:
                    if ent_nodes_split:
                        ent_text, entrances = self._extract_connections(ent_nodes_split)
                    if exit_nodes_split:
                        exit_text, exits = self._extract_connections(exit_nodes_split)
                else:
                    text, conns = self._extract_connections(all_nodes)
                    ent_text = exit_text = text
                    entrances = list(conns)
                    exits = list(conns)

        elif ent_idx is not None or exit_idx is not None:
            if ent_idx is not None and exit_idx is not None:
                if ent_idx < exit_idx:
                    ent_h = all_headers[ent_idx]
                    ent_stop = all_headers[exit_idx]
                    ent_nodes = self._collect_between(ent_h, ent_stop)
                    ent_text, entrances = self._extract_connections(ent_nodes)

                    exit_h = all_headers[exit_idx]
                    exit_stop = self._find_next_stop_header(all_headers, exit_idx)
                    exit_nodes = self._collect_between(exit_h, exit_stop)
                    exit_text, exits = self._extract_connections(exit_nodes)
                else:
                    exit_h = all_headers[exit_idx]
                    exit_stop = all_headers[ent_idx]
                    exit_nodes = self._collect_between(exit_h, exit_stop)
                    exit_text, exits = self._extract_connections(exit_nodes)

                    ent_h = all_headers[ent_idx]
                    ent_stop = self._find_next_stop_header(all_headers, ent_idx)
                    ent_nodes = self._collect_between(ent_h, ent_stop)
                    ent_text, entrances = self._extract_connections(ent_nodes)
            elif ent_idx is not None:
                ent_h = all_headers[ent_idx]
                ent_stop = self._find_next_stop_header(all_headers, ent_idx)
                ent_nodes = self._collect_between(ent_h, ent_stop)
                ent_text, entrances = self._extract_connections(ent_nodes)
            elif exit_idx is not None:
                exit_h = all_headers[exit_idx]
                exit_stop = self._find_next_stop_header(all_headers, exit_idx)
                exit_nodes = self._collect_between(exit_h, exit_stop)
                exit_text, exits = self._extract_connections(exit_nodes)

        source_norm = normalize_level_id(level_id)
        entrances = [c for c in entrances if c.target != source_norm and c.target != level_id]
        exits = [c for c in exits if c.target != source_norm and c.target != level_id]

        return LevelParsedData(
            id=level_id,
            url=url,
            title=title,
            survival_difficulty=survival_difficulty,
            entity_count=entity_count,
            entrances_text=ent_text,
            exits_text=exit_text,
            entrances=entrances,
            exits=exits
        )

    def _is_entrance_marker(self, text: str) -> bool:
        cleaned = self._strip_decoration(text.strip())
        return any(r.search(cleaned) for r in self.entrance_regexes)

    def _is_exit_marker(self, text: str) -> bool:
        cleaned = self._strip_decoration(text.strip())
        return any(r.search(cleaned) for r in self.exit_regexes)

    def _split_by_inline_markers(self, nodes: List[Tag]):
        ent_nodes = []
        exit_nodes = []
        current_section = None

        ENTRANCE_KW_RE = re.compile(r"入口|进入.*方[法式]|如何进入|怎[样么]进入", re.IGNORECASE)
        EXIT_KW_RE = re.compile(r"出口|离开|如何离开|怎[样么]离开|通向|可通向", re.IGNORECASE)

        for node in nodes:
            if isinstance(node, NavigableString):
                continue

            node_text = node.get_text().strip()

            if self._is_entrance_marker(node_text):
                current_section = "entrance"
                continue
            if self._is_exit_marker(node_text):
                current_section = "exit"
                continue

            inner_tags = node.find_all(["strong", "b", "span"], recursive=True)
            marker_found = False
            for child in inner_tags:
                ct = child.get_text().strip()
                if self._is_entrance_marker(ct) and ct == node_text:
                    current_section = "entrance"
                    marker_found = True
                    break
                if self._is_exit_marker(ct) and ct == node_text:
                    current_section = "exit"
                    marker_found = True
                    break
            if marker_found:
                continue

            if node.name == "p":
                has_ent = bool(ENTRANCE_KW_RE.search(node_text))
                has_exit = bool(EXIT_KW_RE.search(node_text))
                if has_ent and not has_exit:
                    current_section = "entrance"
                elif has_exit and not has_ent:
                    current_section = "exit"
                elif has_ent and has_exit:
                    current_section = "both"

            if current_section == "entrance":
                ent_nodes.append(node)
            elif current_section == "exit":
                exit_nodes.append(node)
            elif current_section == "both":
                ent_nodes.append(node)
                exit_nodes.append(node)
            else:
                pass

        if not ent_nodes and not exit_nodes:
            return None, None
        return ent_nodes, exit_nodes

    def _collect_between(self, start_tag: Tag, end_tag: Optional[Tag]) -> List[Tag]:
        nodes = []

        curr = start_tag.next_sibling
        while curr:
            if end_tag and (curr is end_tag or (hasattr(curr, "descendants") and end_tag in curr.descendants)):
                break

            if curr.name:
                if curr.name in HEADER_TAGS:
                    text = curr.get_text().strip()
                    if self._is_stop_content(text):
                        break
                    if start_tag.name in HEADER_TAGS:
                        h_level = self._header_level(curr)
                        start_level = self._header_level(start_tag)
                        if h_level <= start_level:
                            break
                    curr = curr.next_sibling
                    continue

                if self._is_stop_content(curr.get_text().strip()):
                    break

                if not self._tag_has_ignored_class(curr):
                    txt = curr.get_text().strip()
                    if txt:
                        if curr.name in ("p", "ul", "ol", "div", "blockquote", "table", "dl"):
                            nodes.append(curr)

            curr = curr.next_sibling

        return nodes

    def _find_next_stop_header(self, all_headers: List[Tag], from_idx: int) -> Optional[Tag]:
        if from_idx >= len(all_headers) - 1:
            return None
        current_level = self._header_level(all_headers[from_idx])
        for j in range(from_idx + 1, len(all_headers)):
            h = all_headers[j]
            h_level = self._header_level(h)
            text = h.get_text().strip()
            if h_level <= current_level:
                return h
            if self._is_stop_content(text):
                return h
        return None
