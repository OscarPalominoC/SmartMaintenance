"""Page parameters and links for the paginated listings (C-24).

Query: page[number] (from 1) and page[size] (1-100, default 50). Responses carry the
envelope {data, meta, links} (schemas.Page); links are relative (path and query only),
so they never depend on the Host header.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Annotated
from urllib.parse import urlencode

from fastapi import Depends, Query, Request
from pydantic import BaseModel

from app.schemas import Page, PageLinks, PageMeta

DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 100


@dataclass(frozen=True)
class PageParams:
    """Requested page: 1-based number and size."""

    number: int
    size: int

    @property
    def offset(self) -> int:
        """Rows to skip before this page."""
        return (self.number - 1) * self.size


def page_params(
    number: Annotated[int, Query(alias="page[number]", ge=1)] = 1,
    size: Annotated[int, Query(alias="page[size]", ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
) -> PageParams:
    """Read and validate page[number] and page[size] (422 when out of range)."""
    return PageParams(number=number, size=size)


PageDep = Annotated[PageParams, Depends(page_params)]


def page_meta(params: PageParams, total: int) -> PageMeta:
    """Metadata of one page; an empty list still has one page."""
    pages = max(1, -(-total // params.size))
    return PageMeta(page=params.number, size=params.size, total=total, pages=pages)


def page_links(request: Request, params: PageParams, meta: PageMeta) -> PageLinks:
    """Relative links to this, the first, the last, the previous and the next page."""
    base = request.url.path  # already includes root_path (ASGI, Starlette >= 0.35)
    others = [(k, v) for k, v in request.query_params.multi_items() if not k.startswith("page[")]

    def link(number: int) -> str:
        query = urlencode([*others, ("page[number]", str(number)), ("page[size]", str(params.size))])
        return f"{base}?{query}"

    return PageLinks(
        self=link(params.number),
        first=link(1),
        last=link(meta.pages),
        prev=link(params.number - 1) if params.number > 1 else None,
        next=link(params.number + 1) if params.number < meta.pages else None,
    )


def build_page[SchemaT: BaseModel](
    request: Request,
    params: PageParams,
    items: Sequence[object],
    total: int,
    schema: type[SchemaT],
) -> Page[SchemaT]:
    """Envelope of one page: items converted to their read schema, metadata and links."""
    meta = page_meta(params, total)
    return Page[SchemaT](
        data=[schema.model_validate(item) for item in items],
        meta=meta,
        links=page_links(request, params, meta),
    )
