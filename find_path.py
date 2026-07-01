import json
import re
import sys
import networkx as nx

SD_COST = {
    "class-0": 0.0,
    "class-1": 0.5,
    "class-2": 1.5,
    "class-3": 3.0,
    "class-4": 5.0,
    "class-5": 8.0,
    "habitable": 0.0,
    "deadzone": 10.0,
    "pending": 2.0,
    "unknown": 2.0,
}

ENTITY_COST = {
    "none": 0.0,
    "few": 0.5,
    "some": 1.0,
    "many": 2.5,
    "massive": 5.0,
    "unknown": 1.0,
}

EDGE_TYPE_COST = {
    "bidirectional": 1.0,
    "exit_only": 1.5,
    "entrance_only": 1.5,
}

LEVEL_NAME_ONLY_RE = re.compile(
    r"^(?:level\s*[-\s]?\s*[a-z0-9.\-]+|层级\s*[a-z0-9.\-]+|Level\s+[A-Za-z0-9.\-]+)$",
    re.IGNORECASE
)


def calc_edge_weight(edge, target_node):
    base = EDGE_TYPE_COST.get(edge["edge_type"], 2.0)
    sd = target_node.get("survival_difficulty")
    sd_w = SD_COST.get(sd, 2.0) if sd else 2.0
    ent = target_node.get("entity_count", "unknown")
    ent_w = ENTITY_COST.get(ent, 1.0)
    return base + sd_w + ent_w


def format_node_info(node_id, nodes):
    n = nodes.get(node_id, {})
    sd = n.get("survival_difficulty", "?")
    ent = n.get("entity_count", "?")
    return f"[SD={sd}, entity={ent}]"


DEST_BEFORE_RE = re.compile(
    r"(?:到达|抵达|来到|进入|切入|前往|通往|通向|送到|带到|掉入|坠入|去往|回到|可到)\s*$"
)


def _level_patterns(level_id):
    patterns = [re.escape(level_id)]
    m = re.match(r"level-(\d+)", level_id)
    if m:
        num = m.group(1)
        patterns.append(rf"Level\s+{num}\b")
        patterns.append(rf"层级\s*{num}\b")
    m = re.match(r"level-c-(\d+)", level_id)
    if m:
        num = m.group(1)
        patterns.append(rf"Level\s+C-{num}\b")
        patterns.append(rf"层级\s*C-{num}\b")
    return re.compile("|".join(patterns), re.IGNORECASE)


def _level_as_destination(text, level_re):
    for m in level_re.finditer(text):
        prefix = text[max(0, m.start() - 12):m.start()]
        if DEST_BEFORE_RE.search(prefix):
            return True
    return False


def extract_relevant_method(method_text, source_id, target_id, is_exit):
    if not method_text or not method_text.strip():
        return None

    if LEVEL_NAME_ONLY_RE.match(method_text.strip()):
        return None

    src_re = _level_patterns(source_id)
    tgt_re = _level_patterns(target_id)

    src_as_dest = _level_as_destination(method_text, src_re)
    tgt_as_dest = _level_as_destination(method_text, tgt_re)
    tgt_mentioned = bool(tgt_re.search(method_text))

    if src_as_dest and not tgt_as_dest and not tgt_mentioned:
        return None

    sentences = re.split(r"(?<=[。！？])\s*|(?<=\.)\s+|\s*\|\s*", method_text)

    tgt_sentences = [s.strip() for s in sentences if s.strip() and tgt_re.search(s)]
    if tgt_sentences:
        good = [s for s in tgt_sentences if not _level_as_destination(s, src_re)]
        return " ".join(good or tgt_sentences)

    src_sentences = [s.strip() for s in sentences if s.strip() and src_re.search(s)]
    if src_sentences:
        good = [s for s in src_sentences if not _level_as_destination(s, src_re)]
        if good:
            return " ".join(good)

    if len(method_text) < 100:
        return method_text.strip()

    return method_text[:120] + "..."


def get_edge_description(edge_data, u, v, nodes):
    lines = []
    for m in edge_data.get("exit_methods", []):
        text = extract_relevant_method(m, u, v, is_exit=True)
        if text:
            lines.append(("出口方法", text))
    for m in edge_data.get("entrance_methods", []):
        text = extract_relevant_method(m, u, v, is_exit=False)
        if text:
            lines.append(("入口方法", text))

    if not lines:
        all_methods = edge_data.get("exit_methods", []) + edge_data.get("entrance_methods", [])
        for m in all_methods:
            text = extract_relevant_method(m, u, v, is_exit=True)
            if text:
                lines.append(("方法", text))
                break

    if not lines:
        src_title = nodes.get(u, {}).get("title", u)
        tgt_title = nodes.get(v, {}).get("title", v)
        for suffix in [" - The Backrooms中文维基", " - Backrooms Wiki CN"]:
            src_title = src_title.replace(suffix, "")
            tgt_title = tgt_title.replace(suffix, "")
        lines.append(("路径", f"通过 {src_title} 可到达 {tgt_title}（列表式连接）"))

    return lines


def print_edge_detail(u, v, edge_data, nodes):
    info = format_node_info(v, nodes)
    print(f"  {u} -> {v} {info} [{edge_data['edge_type']}] w={edge_data['weight']:.1f}")

    for label, text in get_edge_description(edge_data, u, v, nodes):
        print(f"    {label}: {text}")


def clean_title(title):
    for suffix in [" - The Backrooms中文维基", " - Backrooms Wiki CN"]:
        title = title.replace(suffix, "")
    return title


def resolve_node(query, nodes):
    q = query.strip().lower()
    if not q:
        return None

    if q in nodes:
        return q

    normalized = re.sub(r"\s+", "-", q)
    if normalized in nodes:
        return normalized

    m = re.match(r"^(?:level|层级)\s*[-\s]?\s*(.+)$", q, re.IGNORECASE)
    if m:
        suffix = m.group(1).strip().lower()
        candidate = f"level-{suffix}"
        if candidate in nodes:
            return candidate
        candidate = f"level-c-{suffix}"
        if candidate in nodes:
            return candidate

    matches = []
    for nid, info in nodes.items():
        title = clean_title(info.get("title", "")).lower()
        if q == title or q == nid:
            return nid
        if q in title or q in nid:
            matches.append(nid)

    if len(matches) == 1:
        return matches[0]
    if matches:
        print(f"  找到 {len(matches)} 个匹配，请选择：")
        for i, nid in enumerate(matches[:10], 1):
            title = clean_title(nodes[nid].get("title", nid))
            print(f"    {i}. {nid} ({title})")
        if len(matches) > 10:
            print(f"    ... 还有 {len(matches) - 10} 个结果")
        try:
            choice = input("  输入编号选择 (直接回车取消): ").strip()
            if choice.isdigit() and 1 <= int(choice) <= min(len(matches), 10):
                return matches[int(choice) - 1]
        except (EOFError, KeyboardInterrupt):
            pass
        return None

    return None


def find_paths(g, nodes, source, target):
    src_title = clean_title(nodes.get(source, {}).get("title", source))
    tgt_title = clean_title(nodes.get(target, {}).get("title", target))
    print(f"\n{'='*60}")
    print(f"从 {source} ({src_title}) 到 {target} ({tgt_title})")
    print(f"{'='*60}")

    try:
        unweighted_paths = list(nx.all_shortest_paths(g, source, target))
        print(f"\n--- 最短路径（最少跳数）: {len(unweighted_paths)} 条, 跳数 {len(unweighted_paths[0])-1} ---")

        for i, path in enumerate(unweighted_paths[:5], 1):
            print(f"\n路径 {i}: {' -> '.join(path)}")
            for j in range(len(path) - 1):
                u, v = path[j], path[j+1]
                print_edge_detail(u, v, g.edges[u, v], nodes)
        if len(unweighted_paths) > 5:
            print(f"\n  ... 还有 {len(unweighted_paths) - 5} 条同长度路径")
    except nx.NetworkXNoPath:
        print(f"\n未找到从 {source} 到 {target} 的路径")
        return

    try:
        weighted_path = nx.shortest_path(g, source, target, weight="weight")
        total_weight = nx.path_weight(g, weighted_path, weight="weight")
        print(f"\n--- 最安全路径（考虑生存难度, 总权重={total_weight:.1f}）---")
        print(f"路径: {' -> '.join(weighted_path)}")
        for j in range(len(weighted_path) - 1):
            u, v = weighted_path[j], weighted_path[j+1]
            print_edge_detail(u, v, g.edges[u, v], nodes)
    except nx.NetworkXNoPath:
        pass


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stdin.reconfigure(encoding="utf-8")

    graph_path = r"E:\Projects\backroomsmap\data\output\graph.json"

    print("正在加载图数据...")
    with open(graph_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    nodes = data["nodes"]
    edges = data["edges"]

    g = nx.DiGraph()
    for node_id, node_info in nodes.items():
        g.add_node(node_id, **node_info)

    for edge in edges:
        target_node = nodes.get(edge["target"], {})
        weight = calc_edge_weight(edge, target_node)
        g.add_edge(edge["source"], edge["target"], weight=weight, **edge)

    print(f"加载完成: {g.number_of_nodes()} 个节点, {g.number_of_edges()} 条边")
    print(f"输入层级名称或ID（如 level-0、Level 11、层级25）")
    print(f"输入 q 退出\n")

    while True:
        try:
            src_input = input("起点: ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if src_input.lower() in ("q", "quit", "exit"):
            break

        source = resolve_node(src_input, nodes)
        if not source:
            print(f"  未找到 \"{src_input}\"，请重新输入\n")
            continue

        try:
            tgt_input = input("终点: ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if tgt_input.lower() in ("q", "quit", "exit"):
            break

        target = resolve_node(tgt_input, nodes)
        if not target:
            print(f"  未找到 \"{tgt_input}\"，请重新输入\n")
            continue

        if source == target:
            print("  起点和终点相同\n")
            continue

        find_paths(g, nodes, source, target)
        print()

    print("再见！")


if __name__ == "__main__":
    main()
