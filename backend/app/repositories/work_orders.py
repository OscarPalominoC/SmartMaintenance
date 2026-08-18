"""Work orders, activities, evidences, and digital signatures repository."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DigitalSignature, Evidence, WorkOrder, WorkOrderActivity
from app.repositories.base import Repository


class WorkOrderRepository(Repository[WorkOrder]):
    """Repository handling work order persistence."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize work order repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, WorkOrder)

    async def list_by_company(self, company_id: int) -> Sequence[WorkOrder]:
        """
        List work orders for a tenant.

        Args:
            company_id: Tenant company ID.

        Returns:
            Sequence of work order models.
        """
        return (
            await self.session.scalars(
                select(WorkOrder).where(WorkOrder.company_id == company_id)
            )
        ).all()


class WorkOrderActivityRepository(Repository[WorkOrderActivity]):
    """Repository handling work order checklist activities."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize activity repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, WorkOrderActivity)

    async def list_by_order(self, order_id: int) -> Sequence[WorkOrderActivity]:
        """
        List checklist activities for a work order.

        Args:
            order_id: Work order ID.

        Returns:
            Sequence of work order activities.
        """
        return (
            await self.session.scalars(
                select(WorkOrderActivity).where(WorkOrderActivity.order_id == order_id)
            )
        ).all()


class EvidenceRepository(Repository[Evidence]):
    """Repository handling uploaded work order evidences."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize evidence repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, Evidence)

    async def list_by_order(self, order_id: int) -> Sequence[Evidence]:
        """
        List attached evidence records for a work order.

        Args:
            order_id: Work order ID.

        Returns:
            Sequence of evidence models.
        """
        return (
            await self.session.scalars(
                select(Evidence).where(Evidence.order_id == order_id)
            )
        ).all()


class DigitalSignatureRepository(Repository[DigitalSignature]):
    """Repository handling captured work order digital signatures."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize digital signature repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, DigitalSignature)

    async def list_by_order(self, order_id: int) -> Sequence[DigitalSignature]:
        """
        List captured digital signatures for a work order.

        Args:
            order_id: Work order ID.

        Returns:
            Sequence of digital signatures.
        """
        return (
            await self.session.scalars(
                select(DigitalSignature).where(DigitalSignature.order_id == order_id)
            )
        ).all()
