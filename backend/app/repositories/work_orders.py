"""Work orders, activities, evidences, and digital signatures repository."""

from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import EvidenceStage
from app.models import DigitalSignature, Evidence, WorkOrder, WorkOrderActivity, WorkOrderReview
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

    async def lock(self, order_id: int) -> WorkOrder | None:
        """Re-read a work order holding its row lock until the transaction ends (PostgreSQL)."""
        return await self.session.scalar(
            select(WorkOrder).where(WorkOrder.id == order_id).with_for_update().execution_options(populate_existing=True)
        )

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
                select(Evidence).where(Evidence.order_id == order_id).order_by(Evidence.id)
            )
        ).all()

    async def count_by_stage(self, order_id: int) -> dict[EvidenceStage, int]:
        """Evidences of a work order per stage (C-15: 1 to 10 each)."""
        rows = await self.session.execute(
            select(Evidence.stage, func.count()).where(Evidence.order_id == order_id).group_by(Evidence.stage)
        )
        counts = {stage: 0 for stage in EvidenceStage}
        for stage, total in rows.all():
            counts[EvidenceStage(stage)] = int(total)
        return counts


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


class WorkOrderReviewRepository(Repository[WorkOrderReview]):
    """Closure decisions of work orders (C-27)."""

    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session, WorkOrderReview)

    async def list_by_order(self, order_id: int) -> Sequence[WorkOrderReview]:
        """Approvals and rejections of a work order, oldest first."""
        return (
            await self.session.scalars(
                select(WorkOrderReview).where(WorkOrderReview.order_id == order_id).order_by(WorkOrderReview.id)
            )
        ).all()
