#!/usr/bin/env python3
"""Regenerate the canonical Python migration baseline from data/raw."""

import hashlib
import json
import platform
import sys
from collections import Counter
from pathlib import Path

import networkx as nx
import pydantic

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from find_path import calc_edge_weight  # noqa: E402
from src.graph_builder import BidirectionalGraphBuilder  # noqa: E402
from src.html_parser import WikidotHTMLParser  # noqa: E402

RAW_DIR = ROOT / "data" / "raw"
BASELINE_DIR = Path(__file__).resolve().parent
ROUTES = (
    ("level-0", "level-1"),
    ("level-0", "level-11"),
    ("level-1", "level-0"),
    ("level-0", "the-hub"),
    ("level-100", "level-200"),
)


def write_json(name, value):
    (BASELINE_DIR / name).write_text(
        json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def sha256_json(value):
    encoded = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()


def main():
    parser = WikidotHTMLParser()
    parsed_levels = []
    errors = []
    raw_files = sorted(RAW_DIR.glob("*.json"))
    corpus_hash = hashlib.sha256()

    for path in raw_files:
        raw_bytes = path.read_bytes()
        corpus_hash.update(path.name.encode())
        corpus_hash.update(b"\0")
        corpus_hash.update(raw_bytes)
        try:
            parsed_levels.append(parser.parse_level_html(json.loads(raw_bytes)))
        except Exception as exc:
            errors.append({"file": path.name, "error": f"{type(exc).__name__}: {exc}"})

    payload = BidirectionalGraphBuilder(parsed_levels).build_graph().model_dump()
    payload["nodes"] = dict(sorted(payload["nodes"].items()))
    payload["edges"].sort(key=lambda edge: (edge["source"], edge["target"]))
    write_json("graph.json", payload)

    graph = nx.DiGraph()
    graph.add_nodes_from((node_id, attributes) for node_id, attributes in payload["nodes"].items())
    for edge in payload["edges"]:
        graph.add_edge(
            edge["source"],
            edge["target"],
            weight=calc_edge_weight(edge, payload["nodes"].get(edge["target"], {})),
            **edge,
        )

    route_goldens = []
    for source, target in ROUTES:
        shortest = sorted(nx.all_shortest_paths(graph, source, target))
        safest = nx.shortest_path(graph, source, target, weight="weight")
        route_goldens.append({
            "source": source,
            "target": target,
            "shortest_hops": len(shortest[0]) - 1,
            "shortest_path_count": len(shortest),
            "shortest_paths": shortest,
            "safest_path": safest,
            "safest_weight": nx.path_weight(graph, safest, weight="weight"),
        })
    write_json("routes.json", route_goldens)

    edge_types = Counter(edge["edge_type"] for edge in payload["edges"])
    summary = {
        "graph_sha256": sha256_json(payload),
        "nodes_sha256": sha256_json(payload["nodes"]),
        "edges_sha256": sha256_json(payload["edges"]),
        "stats": payload["stats"],
        "edge_types": dict(sorted(edge_types.items())),
        "external_nodes": sum(node["type"] == "external" for node in payload["nodes"].values()),
        "text_only_edges": sum(edge["evidence_text_only"] for edge in payload["edges"]),
    }
    write_json("summary.json", summary)
    write_json("build.json", {
        "command": ".venv/Scripts/python.exe tests/baseline/generate.py",
        "python": platform.python_version(),
        "pydantic": pydantic.__version__,
        "networkx": nx.__version__,
        "raw_file_count": len(raw_files),
        "raw_corpus_sha256": corpus_hash.hexdigest(),
        "parsed_file_count": len(parsed_levels),
        "error_count": len(errors),
        "errors": errors,
    })

    if errors:
        raise SystemExit(f"Baseline generated with {len(errors)} parse errors")


if __name__ == "__main__":
    main()
