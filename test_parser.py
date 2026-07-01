import unittest
import json
from src.html_parser import WikidotHTMLParser
from src.normalizer import normalize_level_id
from src.graph_builder import BidirectionalGraphBuilder

class TestBackroomsParserAndGraph(unittest.TestCase):
    def test_normalize_level_id(self):
        self.assertEqual(normalize_level_id("Level 0"), "level-0")
        self.assertEqual(normalize_level_id("level-0-1"), "level-0-1")
        self.assertEqual(normalize_level_id("level-0.1"), "level-0-1")
        self.assertEqual(normalize_level_id("http://backrooms-wiki.wikidot.com/level-1"), "level-1")
        self.assertEqual(normalize_level_id("Unnumbered Level - Remords"), "unnumbered-remords")
        self.assertEqual(normalize_level_id("unnumbered-remords"), "unnumbered-remords")
        self.assertEqual(normalize_level_id("sub-layer-1-5"), "sub-layer-1-5")

    def test_parser_and_graph_building(self):
        # Create mock raw HTML for Level A and Level B
        html_a = """
        <div id="page-content">
            <h1>Level A</h1>
            <h3>Entrances</h3>
            <p>You can enter from <a href="/level-b">Level B</a> or Level C.</p>
            <h3>Exits</h3>
            <p>Exiting leads to <a href="/level-b">Level B</a>.</p>
        </div>
        """
        html_b = """
        <div id="page-content">
            <h1>Level B</h1>
            <h3>Entrances</h3>
            <p>Enter from <a href="/level-a">Level A</a>.</p>
            <h3>Exits</h3>
            <p>You can exit to Level C.</p>
        </div>
        """

        raw_a = {
            "id": "level-a",
            "url": "http://backrooms-wiki.wikidot.com/level-a",
            "title": "Level A",
            "raw_html": html_a
        }
        raw_b = {
            "id": "level-b",
            "url": "http://backrooms-wiki.wikidot.com/level-b",
            "title": "Level B",
            "raw_html": html_b
        }

        parser = WikidotHTMLParser()
        parsed_a = parser.parse_level_html(raw_a)
        parsed_b = parser.parse_level_html(raw_b)

        # Verify parsed properties
        self.assertIn("level-b", parsed_a.linked_exits)
        self.assertIn("level-b", parsed_a.linked_entrances)
        self.assertIn("level-c", parsed_a.text_entrances)

        self.assertIn("level-a", parsed_b.linked_entrances)
        self.assertIn("level-c", parsed_b.text_exits)

        # Build Graph
        builder = BidirectionalGraphBuilder([parsed_a, parsed_b])
        graph_data = builder.build_graph()

        # Check edge type classifications
        edges_map = {(e.source, e.target): e.edge_type for e in graph_data.edges}

        # A exits to B, and B enters from A -> Bidirectional
        self.assertEqual(edges_map.get(("level-a", "level-b")), "bidirectional")
        # B enters from A, but A doesn't confirm in exits (actually A does confirm)
        # B exits to C, but C does not exist/confirm -> exit_only
        self.assertEqual(edges_map.get(("level-b", "level-c")), "exit_only")
        # C enters to A, but A doesn't exist/confirm (A does exist but lists C in entrances) -> entrance_only
        self.assertEqual(edges_map.get(("level-c", "level-a")), "entrance_only")

if __name__ == "__main__":
    unittest.main()
