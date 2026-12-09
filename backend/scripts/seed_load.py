"""Seed a PostgreSQL database for the load test (C-25): N companies x M equipment.

Each company gets its owner (registered with the real sign-up service, so roles and
permissions are the production ones) and, in bulk inserts, its equipment, preventive plans
and calendar, about 4 work orders and 2 incidents per equipment over the last 180 days.
The data is deterministic (fixed random seed) and the script is idempotent: a company whose
owner already exists is skipped.

Usage (from backend/, never against production):
    python scripts/seed_load.py --database-url postgresql+asyncpg://user:pass@host:5432/db \
        --password "<owners' password>" [--companies 100] [--equipment 50]

Owners log in as owner@load-<NNN>.example.com with --password (loadtest/locustfile.py).
"""

import argparse
import asyncio
import os
import random
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

DAY = timedelta(days=1)


def owner_email(index: int) -> str:
    """Login of the owner of load company ``index`` (1-based)."""
    return f"owner@load-{index:03d}.example.com"


def _parse() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--database-url", default=os.environ.get("DATABASE_URL", ""))
    parser.add_argument("--password", required=True, help="password of every seeded owner")
    parser.add_argument("--companies", type=int, default=100)
    parser.add_argument("--equipment", type=int, default=50)
    args = parser.parse_args()
    if not args.database_url.startswith("postgresql"):
        parser.error("--database-url must be a PostgreSQL URL (the load test measures PostgreSQL)")
    if os.environ.get("ENVIRONMENT", "").lower() in {"production", "staging"}:
        parser.error("refusing to seed synthetic data with ENVIRONMENT=production/staging")
    return args


def _company_rows(company_id: int, equipment_ids: list[int], type_id: int, rng: random.Random,
                  now: datetime) -> dict[str, list[dict[str, Any]]]:
    """Plans, work orders and incidents of one company (calendar rows need the plan ids)."""
    from app.enums import IncidentStatus, Priority, Urgency, WorkOrderStatus

    orders: list[dict[str, Any]] = []
    incidents: list[dict[str, Any]] = []
    statuses = [
        (WorkOrderStatus.COMPLETED, 0.55), (WorkOrderStatus.OPEN, 0.12), (WorkOrderStatus.ASSIGNED, 0.10),
        (WorkOrderStatus.IN_PROGRESS, 0.10), (WorkOrderStatus.IN_REVIEW, 0.05), (WorkOrderStatus.CANCELLED, 0.08),
    ]
    for eq_id in equipment_ids:
        for _ in range(4):
            created = now - DAY * rng.uniform(1, 180)
            status = rng.choices([s for s, _ in statuses], [w for _, w in statuses])[0]
            row: dict[str, Any] = {
                "company_id": company_id, "equipment_id": eq_id, "maintenance_type_id": type_id,
                "status": status, "priority": rng.choice(list(Priority)), "created_at": created,
                "description": "Orden sintética de prueba de carga",
                "scheduled_date": created + DAY * rng.uniform(0, 10),
            }
            if status in {WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.IN_REVIEW, WorkOrderStatus.COMPLETED}:
                row["start_date"] = created + timedelta(hours=rng.uniform(1, 48))
            if status == WorkOrderStatus.COMPLETED:
                # Repair times are right-skewed: lognormal around 3 h.
                row["completion_date"] = min(row["start_date"] + timedelta(hours=rng.lognormvariate(1.1, 0.8)), now)
            orders.append(row)
        for _ in range(2):
            incidents.append({
                "company_id": company_id, "equipment_id": eq_id, "urgency": rng.choice(list(Urgency)),
                "status": IncidentStatus.CLOSED if rng.random() < 0.7 else IncidentStatus.OPEN,
                "description": "Incidencia sintética de prueba de carga",
                "reported_at": now - DAY * rng.uniform(0, 180),
            })
    return {"orders": orders, "incidents": incidents}


async def _seed_company(factory: Any, index: int, args: argparse.Namespace, now: datetime) -> bool:
    from sqlalchemy import insert, select

    from app.enums import CalendarStatus, EquipmentStatus
    from app.models import (
        Equipment,
        Incident,
        MaintenanceCalendar,
        MaintenancePlan,
        MaintenanceType,
        User,
        WorkOrder,
    )
    from app.services.auth import AuthService

    rng = random.Random(index)
    async with factory() as session:
        if await session.scalar(select(User.id).where(User.email == owner_email(index))):
            return False
        owner = await AuthService(session).register(
            company_name=f"Carga {index:03d}", nit=f"LOAD-{index:03d}", company_email=None,
            first_name="Owner", last_name=f"Load {index:03d}", email=owner_email(index), password=args.password,
        )
        company_id = owner.company_id
        mtype = MaintenanceType(company_id=company_id, code=f"LOAD{index:03d}", name="Preventivo de carga")
        session.add(mtype)
        await session.flush()

        status_weights = [(EquipmentStatus.ACTIVE, 0.8), (EquipmentStatus.MAINTENANCE, 0.12),
                          (EquipmentStatus.OUT_OF_SERVICE, 0.08)]
        equipment_ids = list(
            (await session.scalars(insert(Equipment).returning(Equipment.id), [
                {"company_id": company_id, "code": f"L{index:03d}-{n:03d}", "name": f"Equipo de carga {n}",
                 "status": rng.choices([s for s, _ in status_weights], [w for _, w in status_weights])[0],
                 "created_at": now - DAY * 365}
                for n in range(args.equipment)
            ])).all()
        )
        plan_ids = list(
            (await session.scalars(insert(MaintenancePlan).returning(MaintenancePlan.id), [
                {"equipment_id": eq_id, "maintenance_type_id": mtype.id, "frequency_days": 30, "active": True}
                for eq_id in equipment_ids[:10]
            ])).all()
        )
        today = now.date()
        calendar = []
        for plan_id in plan_ids:
            for k in range(-9, 3):  # 9 past months, 2 ahead
                day = today + DAY * (30 * k + rng.randint(0, 5))
                done = day < today and rng.random() < 0.85
                calendar.append({"plan_id": plan_id, "scheduled_date": day,
                                 "status": CalendarStatus.COMPLETED if done else CalendarStatus.PENDING})
        await session.execute(insert(MaintenanceCalendar), calendar)
        rows = _company_rows(company_id, equipment_ids, mtype.id, rng, now)
        await session.execute(insert(WorkOrder), rows["orders"])
        await session.execute(insert(Incident), rows["incidents"])
        await session.commit()
        return True


async def main() -> None:
    args = _parse()
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    engine = create_async_engine(args.database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    now = datetime.now(UTC)
    created = 0
    try:
        for index in range(1, args.companies + 1):
            created += await _seed_company(factory, index, args, now)
            if index % 10 == 0:
                print(f"{index}/{args.companies} companies ({created} new)", flush=True)
    finally:
        await engine.dispose()
    print(f"Done: {created} companies created, {args.companies - created} already present.")


if __name__ == "__main__":
    asyncio.run(main())
