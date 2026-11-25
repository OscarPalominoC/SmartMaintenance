"""Global search service across equipment, work orders, incidents, and users."""

from sqlalchemy import select, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Equipment, WorkOrder, Incident, User
from app.repositories.roles import RoleRepository
from app.schemas import GlobalSearchItem, GlobalSearchResponse


class GlobalSearchService:
    """Unified search service across tenant entities."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def search(self, query: str, actor: User) -> GlobalSearchResponse:
        """Search query across multiple entities within tenant."""
        q = f"%{query.strip()}%"
        cid = actor.company_id
        # Only query modules the actor may read (C-07): an OPERATOR without USERS:read
        # must not get the user directory, and the query is not even executed.
        can_read = await self._readable_modules(actor)

        # 1. Equipments
        eq_stmt = (
            select(Equipment)
            .where(
                Equipment.company_id == cid,
                or_(
                    Equipment.code.ilike(q),
                    Equipment.name.ilike(q),
                    Equipment.location.ilike(q),
                    Equipment.brand.ilike(q),
                ),
            )
            .limit(10)
        )
        eq_res = (await self.session.scalars(eq_stmt)).all() if "EQUIPMENT" in can_read else []
        equipments = [
            GlobalSearchItem(
                id=e.id,
                title=f"{e.code} - {e.name}",
                subtitle=f"Ubicación: {e.location or 'N/A'} | Estado: {e.status}",
                type="EQUIPMENT",
                url=f"/equipment?id={e.id}",
            )
            for e in eq_res
        ]

        # 2. Work Orders
        wo_stmt = (
            select(WorkOrder)
            .where(
                WorkOrder.company_id == cid,
                or_(
                    WorkOrder.description.ilike(q),
                    WorkOrder.notes.ilike(q),
                ),
            )
            .limit(10)
        )
        wo_res = (await self.session.scalars(wo_stmt)).all() if "WORK_ORDERS" in can_read else []
        work_orders = [
            GlobalSearchItem(
                id=w.id,
                title=f"OT #{w.id} - {w.description or 'Sin descripción'}",
                subtitle=f"Prioridad: {w.priority} | Estado: {w.status}",
                type="WORK_ORDER",
                url=f"/work-orders?id={w.id}",
            )
            for w in wo_res
        ]

        # 3. Incidents
        inc_stmt = (
            select(Incident)
            .where(
                Incident.company_id == cid,
                Incident.description.ilike(q),
            )
            .limit(10)
        )
        inc_res = (await self.session.scalars(inc_stmt)).all() if "INCIDENTS" in can_read else []
        incidents = [
            GlobalSearchItem(
                id=i.id,
                title=f"Incidencia #{i.id} - {i.description or ''}",
                subtitle=f"Urgencia: {i.urgency} | Estado: {i.status}",
                type="INCIDENT",
                url=f"/incidents?id={i.id}",
            )
            for i in inc_res
        ]

        # 4. Users
        u_stmt = (
            select(User)
            .where(
                User.company_id == cid,
                or_(
                    User.first_name.ilike(q),
                    User.last_name.ilike(q),
                    User.email.ilike(q),
                ),
            )
            .limit(10)
        )
        u_res = (await self.session.scalars(u_stmt)).all() if "USERS" in can_read else []
        users = [
            GlobalSearchItem(
                id=u.id,
                title=f"{u.first_name} {u.last_name or ''}".strip(),
                subtitle=u.email,
                type="USER",
                url=f"/personnel?id={u.id}",
            )
            for u in u_res
        ]

        return GlobalSearchResponse(
            equipments=equipments,
            work_orders=work_orders,
            incidents=incidents,
            users=users,
        )

    async def _readable_modules(self, actor: User) -> set[str]:
        """Module codes the actor has read access to (the owner reads everything)."""
        modules = {"EQUIPMENT", "WORK_ORDERS", "INCIDENTS", "USERS"}
        if actor.is_owner:
            return modules
        perms = await RoleRepository(self.session).get_user_permissions(actor.id)
        return {m for m in modules if perms.get(m, {}).get("read", False)}
