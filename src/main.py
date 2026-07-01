import os
import sys
import json
import logging
import argparse
from typing import List
from tqdm import tqdm

# Setup path so modules can import from src
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from src.crawler import WikidotCrawler
from src.html_parser import WikidotHTMLParser
from src.graph_builder import BidirectionalGraphBuilder
from src.config import RAW_DIR, OUTPUT_DIR
from src.models import LevelParsedData

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")


def run_crawl(force: bool, limit: int = None, concurrency: int = 1):
    """Execution step: Crawling & Caching"""
    logging.info("Starting Crawl Phase...")
    crawler = WikidotCrawler(force_recrawl=force, concurrency=concurrency)
    logging.info("Discovering level URLs from hub pages...")
    level_urls = crawler.discover_level_urls_from_hubs()
    logging.info(f"Discovered {len(level_urls)} levels to crawl.")

    if limit is not None:
        level_urls = set(list(level_urls)[:limit])
        logging.info(f"Limiting crawl to first {limit} levels.")

    logging.info("Downloading and caching level pages...")
    crawler.crawl_and_cache_levels(level_urls)
    logging.info("Crawl Phase Completed.")

def run_build(crawled_only: bool = False):
    """Execution step: Parsing & Graph Building"""
    logging.info("Starting Parsing and Graph Building Phase...")
    if not os.path.exists(RAW_DIR) or not os.listdir(RAW_DIR):
        logging.error("Raw directory is empty. Run crawl command first.")
        sys.exit(1)

    parser = WikidotHTMLParser()
    parsed_levels: List[LevelParsedData] = []

    file_paths = [
        os.path.join(RAW_DIR, fn)
        for fn in os.listdir(RAW_DIR)
        if fn.endswith(".json")
    ]

    for path in tqdm(file_paths, desc="Parsing pages", unit="page"):
        try:
            with open(path, "r", encoding="utf-8") as f:
                raw_data = json.load(f)
            parsed_levels.append(parser.parse_level_html(raw_data))
        except Exception as e:
            logging.error(f"Error parsing {path}: {e}")

    logging.info(f"Parsed {len(parsed_levels)} level pages successfully.")

    # Build connectivity graph with cross validation
    builder = BidirectionalGraphBuilder(parsed_levels, crawled_only=crawled_only)
    graph_payload = builder.build_graph()

    # Save output files
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    graph_output_path = os.path.join(OUTPUT_DIR, "graph.json")
    gexf_output_path = os.path.join(OUTPUT_DIR, "graph.gexf")

    with open(graph_output_path, "w", encoding="utf-8") as f:
        json.dump(graph_payload.model_dump(), f, ensure_ascii=False, indent=2)

    builder.save_gexf(gexf_output_path)

    logging.info(f"Saved graph data to {graph_output_path}")
    logging.info(f"Saved GEXF graph file for Gephi to {gexf_output_path}")
    logging.info("=== Graph Statistics ===")
    logging.info(json.dumps(graph_payload.stats, indent=2))

def main():
    parser = argparse.ArgumentParser(description="Wikidot Backrooms Map Crawler & Graph Builder")
    subparsers = parser.add_subparsers(dest="command", help="Available commands")

    # Crawl command
    crawl_parser = subparsers.add_parser("crawl", help="Crawl levels and sublayers from hub pages")
    crawl_parser.add_argument("--force", action="store_true", help="Force redownload existing cached pages")
    crawl_parser.add_argument("--limit", type=int, default=None, help="Limit number of pages to crawl")
    crawl_parser.add_argument("-c", "--concurrency", type=int, default=8, help="Number of concurrent workers (default: 8)")

    # Build command
    build_parser = subparsers.add_parser("build", help="Parse cached files and generate connectivity graph")
    build_parser.add_argument("--crawled-only", action="store_true", help="Only keep edges between crawled level pages (exclude external references)")

    # Full execution command
    full_parser = subparsers.add_parser("run", help="Run crawl followed by build step")
    full_parser.add_argument("--force", action="store_true", help="Force redownload during crawl")
    full_parser.add_argument("--limit", type=int, default=None, help="Limit number of pages to crawl")
    full_parser.add_argument("-c", "--concurrency", type=int, default=8, help="Number of concurrent workers (default: 8)")
    full_parser.add_argument("--crawled-only", action="store_true", help="Only keep edges between crawled level pages")

    args = parser.parse_args()

    if args.command == "crawl":
        run_crawl(args.force, limit=args.limit, concurrency=args.concurrency)
    elif args.command == "build":
        run_build(crawled_only=args.crawled_only)
    elif args.command == "run":
        run_crawl(args.force, limit=args.limit, concurrency=args.concurrency)
        run_build(crawled_only=args.crawled_only)
    else:
        parser.print_help()

if __name__ == "__main__":
    main()
