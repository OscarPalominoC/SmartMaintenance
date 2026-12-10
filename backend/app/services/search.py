"""Global search service across equipment, work orders, incidents, and users (C-16)."""

import re

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User
from app.repositories.roles import RoleRepository
from app.repositories.search import SearchRepository
from app.schemas import GlobalSearchItem, GlobalSearchResponse

_NUMBER = re.compile(r"#?(\d{1,9})")


class GlobalSearchService:
    """Unified search service across tenant entities."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.search_repo = SearchRepository(session)

    async def search(self, query: str, actor: User) -> GlobalSearchResponse:
        """
        Search the actor's company, only in the modules the actor may read (C-07).

        Text matches are case-insensitive substrings (%, _ are literal); "12" or "#12"
        also finds work order and incident number 12.
        """
        text = query.strip()
        if not text:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The search text is empty")
        number_match = _NUMBER.fullmatch(text)
        number = int(number_match.group(1)) if number_match else None
        cid = actor.company_id
        can_read = await self._readable_modules(actor)
        repo = self.search_repo

        equipments = [
            GlobalSearchItem(
                id=e.id,
                title=f"{e.code} - {e.name}",
                subtitle=f"Ubicación: {e.location or 'N/A'} | Estado: {e.status}",
                type="EQUIPMENT",
                status=e.status,
                location=e.location,
                url=f"/equipment/{e.id}/history",
            )
            for e in (await repo.equipments(cid, text) if "EQUIPMENT" in can_read else [])
        ]
        work_orders = [
            GlobalSearchItem(
                id=w.id,
                title=f"OT #{w.id} - {w.description or 'Sin descripción'}",
                subtitle=f"Prioridad: {w.priority} | Estado: {w.status}",
                type="WORK_ORDER",
                status=w.status,
                priority=w.priority,
                url=f"/work-orders?id={w.id}",
            )
            for w in (await repo.work_orders(cid, text, number) if "WORK_ORDERS" in can_read else [])
        ]
        incidents = [
            GlobalSearchItem(
                id=i.id,
                title=f"Incidencia #{i.id} - {i.description or ''}",
                subtitle=f"Urgencia: {i.urgency} | Estado: {i.status}",
                type="INCIDENT",
                status=i.status,
                urgency=i.urgency,
                url=f"/incidents?id={i.id}",
            )
            for i in (await repo.incidents(cid, text, number) if "INCIDENTS" in can_read else [])
        ]
        users = [
            GlobalSearchItem(
                id=u.id,
                title=f"{u.first_name} {u.last_name or ''}".strip(),
                subtitle=u.email,
                type="USER",
                url=f"/personnel?id={u.id}",
            )
            for u in (await repo.users(cid, text) if "USERS" in can_read else [])
        ]
        return GlobalSearchResponse(
            equipments=equipments, work_orders=work_orders, incidents=incidents, users=users
        )

    async def _readable_modules(self, actor: User) -> set[str]:
        """Module codes the actor has read access to (the owner reads everything)."""
        modules = {"EQUIPMENT", "WORK_ORDERS", "INCIDENTS", "USERS"}
        if actor.is_owner:
            return modules
        perms = await RoleRepository(self.session).get_user_permissions(actor.id)
        return {m for m in modules if perms.get(m, {}).get("read", False)}
