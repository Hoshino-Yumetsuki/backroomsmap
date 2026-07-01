import os
import time
import json
import logging
import threading
import requests
from typing import List, Set, Optional
from concurrent.futures import ThreadPoolExecutor, as_completed
from bs4 import BeautifulSoup

from src.config import (
    WIKIDOT_BASE_URL,
    HUB_URLS,
    HEADERS,
    RAW_DIR,
    MAIN_CONTENT_SELECTOR
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

EXCLUDED_SLUG_FRAGMENTS = [
    "random:", "system:", "forum:", "local--",
    "fragment:", "component:", "theme:", "css:",
    "normal-levels", "sub-layers", "enigmatic-levels",
    "licensing", "how-many", "top-rated", "top-page",
    "author:", "user:", "tag/", "tag:",
    "search:", "new-page", "edit/", "history/",
    "nav:", "credit", "_default", "_template",
    "entity-list", "entities-list",
    "phenomenon-", "phenomena-",
    "object-list", "objects-list",
    "group-list", "groups-list",
    "tale-", "tales-",
    "guide-list", "guides-",
    "main-page", "wiki:", "admin:",
    "contest", "sandbox",
]


class WikidotCrawler:
    def __init__(self, force_recrawl: bool = False, concurrency: int = 1):
        self.force_recrawl = force_recrawl
        self.concurrency = max(1, concurrency)
        self._rate_lock = threading.Lock()
        self._last_request_time = 0.0
        self._min_interval = 0.2 if concurrency > 1 else 1.0
        os.makedirs(RAW_DIR, exist_ok=True)

    def _new_session(self) -> requests.Session:
        s = requests.Session()
        s.headers.update(HEADERS)
        return s

    def _rate_wait(self):
        with self._rate_lock:
            now = time.monotonic()
            elapsed = now - self._last_request_time
            if elapsed < self._min_interval:
                time.sleep(self._min_interval - elapsed)
            self._last_request_time = time.monotonic()

    def _fetch(self, session: requests.Session, url: str) -> Optional[str]:
        for attempt in range(3):
            try:
                self._rate_wait()
                response = session.get(url, timeout=30)
                if response.status_code == 200:
                    response.encoding = "utf-8"
                    return response.text
                elif response.status_code == 404:
                    logging.warning(f"404: {url}")
                    return None
                else:
                    logging.warning(f"Status {response.status_code}: {url}")
                    return None
            except Exception as e:
                wait = 2 ** (attempt + 1)
                logging.error(f"Attempt {attempt+1}/3 failed for {url}: {e} (retry in {wait}s)")
                time.sleep(wait)
        logging.error(f"GIVE UP after 3 attempts: {url}")
        return None

    def _is_level_link(self, slug: str) -> bool:
        if not slug or slug == "/" or len(slug) < 2:
            return False
        slug_lower = slug.lower()
        for ex in EXCLUDED_SLUG_FRAGMENTS:
            if ex in slug_lower:
                return False
        return True

    def discover_level_urls_from_hubs(self) -> Set[str]:
        session = self._new_session()
        level_urls: Set[str] = set()
        for hub_url in HUB_URLS:
            logging.info(f"Fetching hub: {hub_url}")
            html = self._fetch(session, hub_url)
            if not html:
                continue
            soup = BeautifulSoup(html, "html.parser")
            content = soup.select_one(MAIN_CONTENT_SELECTOR)
            if not content:
                content = soup

            for a_tag in content.find_all("a", href=True):
                href = a_tag["href"]
                if href.startswith("#") or href.startswith("javascript:"):
                    continue

                if href.startswith("/"):
                    slug = href.lstrip("/")
                elif WIKIDOT_BASE_URL in href:
                    slug = href.split(WIKIDOT_BASE_URL + "/")[-1]
                else:
                    continue

                slug = slug.split("?")[0].split("#")[0].strip("/")
                if self._is_level_link(slug):
                    full_url = f"{WIKIDOT_BASE_URL}/{slug}"
                    level_urls.add(full_url)

        logging.info(f"Discovered {len(level_urls)} potential level URLs from hubs.")
        return level_urls

    def _crawl_one(self, url: str, idx: int, total: int) -> Optional[str]:
        slug = url.split("/")[-1]
        if not slug:
            return None
        file_path = os.path.join(RAW_DIR, f"{slug}.json")

        if os.path.exists(file_path) and not self.force_recrawl:
            return file_path

        session = self._new_session()
        logging.info(f"[{idx}/{total}] Crawling: {slug}")
        html = self._fetch(session, url)
        if not html:
            return None

        soup = BeautifulSoup(html, "html.parser")
        title_tag = soup.find("title")
        title = title_tag.text.strip() if title_tag else slug
        content = soup.select_one(MAIN_CONTENT_SELECTOR)
        content_html = str(content) if content else html

        data = {
            "id": slug,
            "url": url,
            "title": title,
            "raw_html": content_html,
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        return file_path

    def crawl_and_cache_levels(self, level_urls: Set[str]) -> List[str]:
        urls = sorted(level_urls)
        total = len(urls)
        cached_files: List[str] = []
        failed_urls: List[str] = []

        if self.concurrency <= 1:
            for i, url in enumerate(urls, 1):
                result = self._crawl_one(url, i, total)
                if result:
                    cached_files.append(result)
                else:
                    slug = url.split("/")[-1]
                    file_path = os.path.join(RAW_DIR, f"{slug}.json")
                    if not os.path.exists(file_path):
                        failed_urls.append(url)
        else:
            logging.info(f"Concurrent crawl with {self.concurrency} workers")
            counter = {"n": 0}
            counter_lock = threading.Lock()

            def task(url):
                with counter_lock:
                    counter["n"] += 1
                    idx = counter["n"]
                return self._crawl_one(url, idx, total)

            with ThreadPoolExecutor(max_workers=self.concurrency) as pool:
                futures = {pool.submit(task, url): url for url in urls}
                for future in as_completed(futures):
                    url = futures[future]
                    try:
                        result = future.result()
                        if result:
                            cached_files.append(result)
                        else:
                            slug = url.split("/")[-1]
                            file_path = os.path.join(RAW_DIR, f"{slug}.json")
                            if not os.path.exists(file_path):
                                failed_urls.append(url)
                    except Exception as e:
                        logging.error(f"Worker error for {url}: {e}")
                        failed_urls.append(url)

        logging.info(f"Crawl completed. Cached: {len(cached_files)}, Failed: {len(failed_urls)}")
        if failed_urls:
            failed_path = os.path.join(RAW_DIR, "..", "failed_urls.txt")
            with open(failed_path, "w", encoding="utf-8") as f:
                f.write("\n".join(sorted(failed_urls)))
            logging.warning(f"Failed URLs saved to {os.path.abspath(failed_path)} — rerun crawl to retry them")
        return cached_files
