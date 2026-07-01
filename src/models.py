from typing import List, Dict, Optional
from pydantic import BaseModel, Field


class ConnectionDetail(BaseModel):
    """A single entrance or exit connection with its method description"""
    target: str = Field(description="Canonical level ID of the connected level")
    method: str = Field(description="Description of how to enter/exit, e.g. '通过切出noclipping'")
    is_text_only: bool = Field(default=False, description="True if inferred from text, not a hyperlink")


class RawPageData(BaseModel):
    id: str = Field(description="Canonical page ID / slug, e.g., 'level-0'")
    url: str = Field(description="Full URL of the page")
    title: str = Field(description="Scraped page title")
    raw_html: str = Field(description="Full raw HTML content of the page content area")
    timestamp: str = Field(description="ISO formatting crawling timestamp")


class LevelParsedData(BaseModel):
    id: str = Field(description="Canonical page ID")
    url: str = Field(description="Full URL")
    title: str = Field(description="Title of the level")
    survival_difficulty: Optional[str] = Field(default=None, description="Survival difficulty class: class-0 to class-5, habitable, deadzone, pending, unknown")
    entity_count: str = Field(default="unknown", description="Entity presence level: none, few, some, many, massive, unknown")
    entrances_text: str = Field(default="", description="Raw text of the Entrances section")
    exits_text: str = Field(default="", description="Raw text of the Exits section")
    entrances: List[ConnectionDetail] = Field(default_factory=list, description="Parsed entrance connections with methods")
    exits: List[ConnectionDetail] = Field(default_factory=list, description="Parsed exit connections with methods")


class EdgeData(BaseModel):
    source: str = Field(description="Source level canonical ID")
    target: str = Field(description="Target level canonical ID")
    edge_type: str = Field(description="'bidirectional', 'exit_only', or 'entrance_only'")
    evidence_exit: bool = Field(default=False, description="True if source's exit links to target")
    evidence_entrance: bool = Field(default=False, description="True if target's entrance links to source")
    evidence_text_only: bool = Field(default=False, description="True if inferred only from plain text")
    exit_methods: List[str] = Field(default_factory=list, description="How to travel from source to target (from source's exit section)")
    entrance_methods: List[str] = Field(default_factory=list, description="How to arrive at target from source (from target's entrance section)")


class GraphData(BaseModel):
    nodes: Dict[str, dict] = Field(description="Node information map: id -> {title, url, type, survival_difficulty, entity_count}")
    edges: List[EdgeData] = Field(description="List of edges with methods and bidirectional statuses")
    stats: Dict[str, float] = Field(description="Calculated network topology stats")
