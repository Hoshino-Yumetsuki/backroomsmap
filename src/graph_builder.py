import networkx as nx
from typing import Dict, List, Tuple
from src.models import LevelParsedData, EdgeData, GraphData


class BidirectionalGraphBuilder:
    def __init__(self, parsed_levels: List[LevelParsedData], crawled_only: bool = False):
        self.levels_map: Dict[str, LevelParsedData] = {l.id: l for l in parsed_levels}
        self.crawled_only = crawled_only
        self.g = nx.DiGraph()

    def build_graph(self) -> GraphData:
        nodes_info = {}
        for level_id, level in self.levels_map.items():
            nodes_info[level_id] = {
                "title": level.title,
                "url": level.url,
                "type": "standard" if level_id.startswith("level-") else "sublayer" if level_id.startswith("sub-layer-") else "other",
                "survival_difficulty": level.survival_difficulty,
                "entity_count": level.entity_count,
            }
            self.g.add_node(level_id, title=level.title, url=level.url,
                            survival_difficulty=level.survival_difficulty or "unknown",
                            entity_count=level.entity_count)

        edge_map: Dict[Tuple[str, str], Dict] = {}

        # Track confirmed transitions in both directions:
        # transition_evidence[(src, tgt)] is a dict with exits/entrances confirming src -> tgt transition
        transition_evidence: Dict[Tuple[str, str], Dict] = {}

        def ensure_transition(src: str, tgt: str) -> Dict:
            pair = (src, tgt)
            if pair not in transition_evidence:
                transition_evidence[pair] = {
                    "exit_link": False,
                    "entrance_link": False,
                    "text_only": True,
                    "exit_methods": [],
                    "entrance_methods": [],
                }
            return transition_evidence[pair]

        for level_id, level in self.levels_map.items():
            # If level_id's exit section mentions conn.target, it confirms a transition level_id -> conn.target
            for conn in level.exits:
                rec = ensure_transition(level_id, conn.target)
                rec["exit_link"] = True
                if not conn.is_text_only:
                    rec["text_only"] = False
                rec["exit_methods"].append(conn.method)

            # If level_id's entrance section mentions conn.target, it confirms a transition conn.target -> level_id
            for conn in level.entrances:
                rec = ensure_transition(conn.target, level_id)
                rec["entrance_link"] = True
                if not conn.is_text_only:
                    rec["text_only"] = False
                rec["entrance_methods"].append(conn.method)

        # Build list of edges
        edges_list: List[EdgeData] = []

        # Set of directed edges (src -> tgt) we have confirmed exist
        confirmed_directed_edges = set()

        # Intermediate dictionary storing calculated properties of each confirmed directed edge
        temp_edges = {}

        for (src, tgt), flags in transition_evidence.items():
            if self.crawled_only:
                if src not in self.levels_map or tgt not in self.levels_map:
                    continue

            for node in (src, tgt):
                if node not in self.g:
                    nodes_info[node] = {
                        "title": f"(未爬取) {node}",
                        "url": "",
                        "type": "external",
                        "survival_difficulty": None,
                        "entity_count": "unknown",
                    }
                    self.g.add_node(node, title=nodes_info[node]["title"], url="",
                                    survival_difficulty="unknown", entity_count="unknown")

            exit_confirm = flags["exit_link"]
            ent_confirm = flags["entrance_link"]

            # Since this is transition src -> tgt:
            # - If exit_confirm is True: src's Exit section confirms src -> tgt
            # - If ent_confirm is True: tgt's Entrance section confirms src -> tgt
            # Under the updated definition, this is a confirmed directed edge from src -> tgt
            confirmed_directed_edges.add((src, tgt))
            temp_edges[(src, tgt)] = {
                "exit_confirm": exit_confirm,
                "ent_confirm": ent_confirm,
                "text_only": flags["text_only"],
                "exit_methods": list(dict.fromkeys(flags["exit_methods"])),
                "entrance_methods": list(dict.fromkeys(flags["entrance_methods"])),
            }

        # Now evaluate true bidirectional versus one-way edges
        for (src, tgt), info in temp_edges.items():
            # A true bidirectional edge exists if we have confirmed transitions BOTH src -> tgt AND tgt -> src
            if (tgt, src) in confirmed_directed_edges:
                edge_type = "bidirectional"
            elif info["exit_confirm"]:
                edge_type = "exit_only"
            else:
                edge_type = "entrance_only"

            edge_data = EdgeData(
                source=src,
                target=tgt,
                edge_type=edge_type,
                evidence_exit=info["exit_confirm"],
                evidence_entrance=info["ent_confirm"],
                evidence_text_only=info["text_only"],
                exit_methods=info["exit_methods"],
                entrance_methods=info["entrance_methods"],
            )
            edges_list.append(edge_data)
            self.g.add_edge(src, tgt, edge_type=edge_type, text_only=info["text_only"])

        num_nodes = self.g.number_of_nodes()
        num_edges = self.g.number_of_edges()
        scc_count = nx.number_strongly_connected_components(self.g) if num_nodes > 0 else 0
        bidirectional_count = sum(1 for e in edges_list if e.edge_type == "bidirectional")
        bidirectional_ratio = bidirectional_count / num_edges if num_edges > 0 else 0.0

        stats = {
            "node_count": float(num_nodes),
            "edge_count": float(num_edges),
            "strongly_connected_components": float(scc_count),
            "bidirectional_edges_count": float(bidirectional_count),
            "bidirectional_edges_ratio": float(bidirectional_ratio),
            "one_way_edges_count": float(num_edges - bidirectional_count)
        }

        return GraphData(nodes=nodes_info, edges=edges_list, stats=stats)

    def save_gexf(self, file_path: str):
        nx.write_gexf(self.g, file_path)
