"""Reporting and executive dashboard KPIs service use cases with professional maintenance report generation."""

import asyncio
import csv
import os
import re
from collections.abc import Sequence
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from uuid import uuid4

import openpyxl
from fastapi import HTTPException, status
from fastapi.responses import FileResponse
from fpdf import FPDF
from openpyxl.styles import Font, PatternFill
from PIL import Image, ImageDraw
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.pagination import PageParams
from app.enums import (
    AuditAction,
    EquipmentStatus,
    WorkOrderStatus,
)
from app.models import (
    DigitalSignature,
    Evidence,
    Report,
    User,
    WorkOrderActivity,
)
from app.repositories.audit import AuditRepository
from app.repositories.companies import CompanyRepository
from app.repositories.equipment import EquipmentRepository
from app.repositories.incidents import IncidentRepository
from app.repositories.kpis import KpiRepository
from app.repositories.maintenance import MaintenanceCalendarRepository
from app.repositories.reports import ReportRepository
from app.repositories.roles import RoleRepository
from app.repositories.work_orders import WorkOrderRepository
from app.schemas import (
    DashboardStats,
    EquipmentReportSummaryItem,
    MonthlyTrendPoint,
    ReportCreate,
    ReportPreviewResponse,
    ReportSummaryMetrics,
    TopFailingEquipment,
)

# Reliability KPIs (MTTR, MTBF, availability, compliance) cover this many days (C-25).
RELIABILITY_WINDOW_DAYS = 90


class SmartMaintenancePDF(FPDF):
    """Custom FPDF document with brand styling, headers, and footers."""

    def __init__(self, company_name: str, report_type: str, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.company_name = company_name
        self.report_type = report_type
        self.set_auto_page_break(auto=True, margin=15)

    def header(self):
        # Header banner line
        self.set_fill_color(30, 58, 138)  # Primary Navy #1E3A8A
        self.rect(0, 0, 210, 4, "F")
        
        self.set_font("helvetica", "B", 8)
        self.set_text_color(100, 116, 139)  # Slate #64748B
        self.set_y(6)
        self.cell(100, 5, "SMARTMAINTENANCE LITE  |  REPORTE DE MANTENIMIENTO", align="L")
        self.cell(90, 5, f"{self.company_name.upper()}", align="R")
        self.ln(6)
        self.set_draw_color(226, 232, 240)
        self.line(10, 12, 200, 12)
        self.ln(4)

    def footer(self):
        self.set_y(-12)
        self.set_draw_color(226, 232, 240)
        self.line(10, self.get_y(), 200, self.get_y())
        self.set_font("helvetica", "", 8)
        self.set_text_color(148, 163, 184)
        now_str = datetime.now(UTC).strftime("%d/%m/%Y %H:%M")
        self.cell(100, 8, f"Generado: {now_str}  |  Documento Confidencial", align="L")
        self.cell(90, 8, f"Página {self.page_no()} / {{nb}}", align="R")


def _hours_text(hours: float | None) -> str:
    """'4.5 h', or 'N/D' when there is no data (never a placeholder number, C-25)."""
    return "N/D" if hours is None else f"{hours} h"


def _today() -> date:
    """Today in UTC: the server and the stored dates use UTC."""
    return datetime.now(UTC).date()


def _create_bar_chart(
    title: str, labels: list[str], values: list[float], colors: list[tuple[int, int, int]]
) -> Image.Image:
    """Render a clean bar chart in memory with Pillow (embedded directly by fpdf2, no temp files)."""
    img_w, img_h = 600, 300
    img = Image.new("RGB", (img_w, img_h), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)

    # Background card border
    draw.rounded_rectangle([(2, 2), (img_w - 3, img_h - 3)], radius=8, outline=(226, 232, 240), width=2)

    # Title
    draw.text((25, 20), title, fill=(30, 41, 59))

    if not labels or not values or sum(values) == 0:
        draw.text((200, 140), "Sin datos registrados en el período", fill=(148, 163, 184))
        return img

    max_val = max(values) if max(values) > 0 else 1
    chart_x = 40
    chart_y = 60
    chart_w = img_w - 80
    chart_h = 180

    # Draw grid lines
    for i in range(4):
        gy = chart_y + int(chart_h * (i / 3))
        draw.line([(chart_x, gy), (chart_x + chart_w, gy)], fill=(241, 245, 249), width=1)
        grid_val = int(max_val * (1 - i / 3))
        draw.text((10, gy - 7), str(grid_val), fill=(148, 163, 184))

    n = len(labels)
    slot_w = chart_w / n
    bar_w = min(45, max(15, slot_w * 0.55))

    for idx, (label, val) in enumerate(zip(labels, values)):
        bx = chart_x + idx * slot_w + (slot_w - bar_w) / 2
        bh = (val / max_val) * (chart_h - 20)
        by = chart_y + chart_h - bh

        color = colors[idx % len(colors)]
        draw.rounded_rectangle([(bx, by), (bx + bar_w, chart_y + chart_h)], radius=4, fill=color)

        # Value label on top
        draw.text((bx + bar_w / 2 - 5, by - 16), str(int(val)), fill=(30, 41, 59))

        # Bottom label
        short_lbl = label[:12] + ".." if len(label) > 13 else label
        draw.text((bx + bar_w / 2 - len(short_lbl) * 3, chart_y + chart_h + 8), short_lbl, fill=(71, 85, 105))

    return img


def _exports_dir() -> Path:
    """Return the configured exports directory (EXPORTS_DIR), creating it if needed."""
    exports_dir = get_settings().exports_dir
    exports_dir.mkdir(parents=True, exist_ok=True)
    return exports_dir


_EXPORT_EXTENSIONS = {"PDF": "pdf", "XLSX": "xlsx", "CSV": "csv"}


AUDIT_PACKAGE = "AUDIT_PACKAGE"


def _export_filename(company_id: int, report_format: str) -> str:
    """
    Build a server-generated export file name.

    Never derived from client input (anti path-traversal). The company id and a
    random token make it unique, so a file left on the volume by a previous
    database (restarted ids) can never be served for a new report. It does not
    need the report id, so the file can be rendered before the row exists.
    """
    ext = _EXPORT_EXTENSIONS[report_format]
    return f"report_{company_id}_{uuid4().hex}.{ext}"


def _download_name(report_id: int, report_type: str | None, report_format: str) -> str:
    """User-facing file name: readable, without the on-disk tenant id or token."""
    slug = re.sub(r"[^a-z0-9]+", "_", (report_type or "report").lower()).strip("_") or "report"
    ext = _EXPORT_EXTENSIONS[report_format]
    return f"report_{report_id}_{slug[:40]}.{ext}"


def _to_date(dt: datetime | date | None) -> date | None:
    """Safely extract date component from date or datetime regardless of timezone."""
    if dt is None:
        return None
    if isinstance(dt, datetime):
        return dt.date()
    return dt


class ReportService:
    """Business operations for report generation and executive metrics."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.reports = ReportRepository(session)
        self.companies = CompanyRepository(session)
        self.equipment = EquipmentRepository(session)
        self.work_orders = WorkOrderRepository(session)
        self.incidents = IncidentRepository(session)
        self.calendar = MaintenanceCalendarRepository(session)
        self.kpis = KpiRepository(session)

    async def _build_report_dataset(self, payload: ReportCreate, actor: User) -> dict:
        """Fetch and aggregate all operational data for selected equipment and period."""
        # 1. Company Information
        company = await self.companies.get(actor.company_id)
        company_data = {
            "id": company.id if company else actor.company_id,
            "name": company.name if company else "SmartMaintenance Tenant",
            "nit": company.nit if company else "N/A",
            "address": company.address if company else "N/A",
            "phone": company.phone if company else "N/A",
            "email": company.email if company else "N/A",
        }

        # 2. Selected Equipment
        all_equipment = await self.equipment.list_by_company(actor.company_id)
        if payload.equipment_ids:
            selected_ids_set = set(payload.equipment_ids)
            selected_equipment = [eq for eq in all_equipment if eq.id in selected_ids_set]
        else:
            selected_equipment = list(all_equipment)

        eq_ids = [eq.id for eq in selected_equipment]

        # 3. Work Orders
        all_orders = await self.work_orders.list_by_company(actor.company_id)
        matched_orders = [o for o in all_orders if o.equipment_id in eq_ids]

        # Date range filtering
        if payload.start_date:
            p_start = payload.start_date
            matched_orders = [
                o for o in matched_orders
                if (_to_date(o.completion_date) and _to_date(o.completion_date) >= p_start)
                or (_to_date(o.scheduled_date) and _to_date(o.scheduled_date) >= p_start)
                or (_to_date(o.start_date) and _to_date(o.start_date) >= p_start)
            ]
        if payload.end_date:
            p_end = payload.end_date
            matched_orders = [
                o for o in matched_orders
                if (_to_date(o.completion_date) and _to_date(o.completion_date) <= p_end)
                or (_to_date(o.scheduled_date) and _to_date(o.scheduled_date) <= p_end)
                or (_to_date(o.start_date) and _to_date(o.start_date) <= p_end)
            ]

        # 4. Fetch related data for work orders (Technicians, Types, Activities, Signatures, Evidences)
        users_stmt = select(User).where(User.company_id == actor.company_id)
        all_users = (await self.session.scalars(users_stmt)).all()
        user_map = {u.id: u for u in all_users}

        from app.repositories.maintenance import MaintenanceTypeRepository

        all_types = await MaintenanceTypeRepository(self.session).list_visible(actor.company_id)
        type_map = {t.id: t.name for t in all_types}

        order_ids = [o.id for o in matched_orders]
        activities_map: dict[int, list[WorkOrderActivity]] = {}
        signatures_map: dict[int, list[DigitalSignature]] = {}
        evidences_map: dict[int, list[Evidence]] = {}

        if order_ids:
            act_stmt = select(WorkOrderActivity).where(WorkOrderActivity.order_id.in_(order_ids))
            for act in (await self.session.scalars(act_stmt)).all():
                activities_map.setdefault(act.order_id, []).append(act)

            sig_stmt = select(DigitalSignature).where(DigitalSignature.order_id.in_(order_ids))
            for sig in (await self.session.scalars(sig_stmt)).all():
                signatures_map.setdefault(sig.order_id, []).append(sig)

            ev_stmt = select(Evidence).where(Evidence.order_id.in_(order_ids))
            for ev in (await self.session.scalars(ev_stmt)).all():
                evidences_map.setdefault(ev.order_id, []).append(ev)

        # 5. Incidents
        all_incidents = await self.incidents.list_by_company(actor.company_id)
        matched_incidents = [i for i in all_incidents if i.equipment_id in eq_ids]
        if payload.start_date:
            p_start = payload.start_date
            matched_incidents = [i for i in matched_incidents if _to_date(i.reported_at) and _to_date(i.reported_at) >= p_start]
        if payload.end_date:
            p_end = payload.end_date
            matched_incidents = [i for i in matched_incidents if _to_date(i.reported_at) and _to_date(i.reported_at) <= p_end]

        # 6. Audit Trail for company (tenant-scoped: never other companies' actions)
        # Same rule as GET /audit: reports must not be a side door to the audit trail.
        # Audit rows only go into AUDIT_PACKAGE reports, and only for the owner or an
        # ADMIN: other reports are readable by every REPORTS:read role (C-07).
        recent_audits = (
            await AuditRepository(self.session).list_logs(actor.company_id, limit=30)
            if payload.type == AUDIT_PACKAGE and await RoleRepository(self.session).can_view_audit(actor)
            else []
        )

        # 7. Calculate Aggregations & KPIs
        active_eq = [e for e in selected_equipment if e.status == EquipmentStatus.ACTIVE]
        maint_eq = [e for e in selected_equipment if e.status == EquipmentStatus.MAINTENANCE]
        out_of_service_eq = [e for e in selected_equipment if e.status == EquipmentStatus.OUT_OF_SERVICE]

        completed_wo = [o for o in matched_orders if o.status == WorkOrderStatus.COMPLETED]
        in_progress_wo = [o for o in matched_orders if o.status == WorkOrderStatus.IN_PROGRESS]
        open_wo = [o for o in matched_orders if o.status in {WorkOrderStatus.OPEN, WorkOrderStatus.ASSIGNED, WorkOrderStatus.IN_REVIEW}]
        overdue_wo = [o for o in matched_orders if o.status != WorkOrderStatus.COMPLETED and _to_date(o.scheduled_date) and _to_date(o.scheduled_date) < _today()]

        preventive_orders = [o for o in matched_orders if o.maintenance_type_id and "prev" in type_map.get(o.maintenance_type_id, "").lower() or (o.description and "prev" in o.description.lower())]
        corrective_orders = [o for o in matched_orders if o not in preventive_orders]

        # MTTR in SQL with the dashboard's repair definition (C-25): no invented fallback.
        def _period_bound(day: date | None, end: bool) -> datetime | None:
            if day is None:
                return None
            moment = datetime.combine(day, time.max if end else time.min)
            return moment.replace(tzinfo=UTC)

        repairs = await self.kpis.repair_stats(
            actor.company_id,
            since=_period_bound(payload.start_date, end=False),
            until=_period_bound(payload.end_date, end=True),
            equipment_ids=eq_ids,
        )
        mttr = round(repairs.mean_hours, 1) if repairs.mean_hours is not None else None

        # Compliance rate
        total_planned = len(matched_orders)
        compliance_rate = round((len(completed_wo) / total_planned * 100.0), 1) if total_planned > 0 else 100.0

        # Per-Equipment Breakdown Summary
        eq_summary_items = []
        eq_order_counts = {}
        eq_incident_counts = {}

        for inc in matched_incidents:
            eq_incident_counts[inc.equipment_id] = eq_incident_counts.get(inc.equipment_id, 0) + 1

        for o in matched_orders:
            eq_order_counts[o.equipment_id] = eq_order_counts.get(o.equipment_id, 0) + 1

        for eq in selected_equipment:
            eq_orders = [o for o in matched_orders if o.equipment_id == eq.id]
            completed_eq_orders = [o for o in eq_orders if o.completion_date]
            last_maint = max((o.completion_date for o in completed_eq_orders), default=None)
            scheduled_eq_orders = [o for o in eq_orders if o.scheduled_date and _to_date(o.scheduled_date) >= _today()]
            next_maint = min((o.scheduled_date for o in scheduled_eq_orders), default=None)

            eq_summary_items.append(
                EquipmentReportSummaryItem(
                    id=eq.id,
                    code=eq.code,
                    name=eq.name,
                    brand=eq.brand,
                    model=eq.model,
                    location=eq.location,
                    status=eq.status.value if hasattr(eq.status, "value") else str(eq.status),
                    criticality=eq.criticality.value if hasattr(eq.criticality, "value") else str(eq.criticality),
                    last_maintenance_date=last_maint.strftime("%d/%m/%Y") if last_maint else "N/A",
                    next_maintenance_date=next_maint.strftime("%d/%m/%Y") if next_maint else "N/A",
                    work_orders_count=eq_order_counts.get(eq.id, 0),
                    incidents_count=eq_incident_counts.get(eq.id, 0),
                )
            )

        # Trend Chart Structures
        trend_charts = {
            "by_type": [
                {"label": "Preventivo", "value": len(preventive_orders)},
                {"label": "Correctivo", "value": len(corrective_orders)},
            ],
            "by_status": [
                {"label": "Operativos", "value": len(active_eq)},
                {"label": "Mantenimiento", "value": len(maint_eq)},
                {"label": "Fuera de Servicio", "value": len(out_of_service_eq)},
            ],
            "incidents_by_equipment": [
                {"label": eq.code, "value": eq_incident_counts.get(eq.id, 0)}
                for eq in selected_equipment[:5]
            ],
            "interventions_by_equipment": [
                {"label": eq.code, "value": eq_order_counts.get(eq.id, 0)}
                for eq in selected_equipment[:5]
            ],
            "compliance": {
                "compliance_rate": compliance_rate,
                "completed": len(completed_wo),
                "in_progress": len(in_progress_wo),
                "overdue": len(overdue_wo),
            },
        }

        # Format Detailed Work Orders
        detailed_orders = []
        for o in matched_orders:
            eq_obj = next((e for e in selected_equipment if e.id == o.equipment_id), None)
            tech_user = user_map.get(o.technician_id) if o.technician_id else None
            req_user = user_map.get(o.requester_id) if o.requester_id else None
            sigs = signatures_map.get(o.id, [])
            evs = evidences_map.get(o.id, [])
            acts = activities_map.get(o.id, [])

            detailed_orders.append({
                "id": o.id,
                "equipment_code": eq_obj.code if eq_obj else f"EQ-{o.equipment_id}",
                "equipment_name": eq_obj.name if eq_obj else "Equipo",
                "equipment_location": eq_obj.location if eq_obj else "N/A",
                "type": type_map.get(o.maintenance_type_id, "General"),
                "priority": o.priority.value if hasattr(o.priority, "value") else str(o.priority),
                "status": o.status.value if hasattr(o.status, "value") else str(o.status),
                "description": o.description or "Sin descripción registrada",
                "notes": o.notes or "Sin observaciones",
                "scheduled_date": o.scheduled_date.strftime("%d/%m/%Y") if o.scheduled_date else "N/A",
                "start_date": o.start_date.strftime("%d/%m/%Y %H:%M") if o.start_date else "N/A",
                "completion_date": o.completion_date.strftime("%d/%m/%Y %H:%M") if o.completion_date else "N/A",
                "estimated_hours": o.estimated_hours or 0.0,
                "technician": {
                    "id": tech_user.id if tech_user else None,
                    "name": f"{tech_user.first_name} {tech_user.last_name or ''}".strip() if tech_user else "No asignado",
                    "email": tech_user.email if tech_user else "N/A",
                },
                "requester": {
                    "name": f"{req_user.first_name} {req_user.last_name or ''}".strip() if req_user else "Sistema",
                },
                "signatures": [
                    {
                        "type": s.type.value if hasattr(s.type, "value") else str(s.type),
                        "signed_at": s.signed_at.strftime("%d/%m/%Y %H:%M") if s.signed_at else "",
                        "user_name": f"{user_map[s.user_id].first_name} {user_map[s.user_id].last_name or ''}".strip() if s.user_id in user_map else "Usuario",
                        "signature_data": s.signature,
                    }
                    for s in sigs
                ],
                "evidences": [
                    {
                        "id": e.id,
                        "stage": e.stage.value if e.stage else "",
                        "description": e.description or "Evidencia adjunta",
                        "uploaded_at": e.uploaded_at.strftime("%d/%m/%Y %H:%M") if e.uploaded_at else "",
                    }
                    for e in evs
                ],
                "activities": [
                    {
                        "description": a.description,
                        "completed": a.completed,
                        "date": a.date.strftime("%d/%m/%Y") if a.date else "",
                    }
                    for a in acts
                ],
            })

        # Format Incidents
        detailed_incidents = [
            {
                "id": inc.id,
                "equipment_id": inc.equipment_id,
                "equipment_code": next((e.code for e in selected_equipment if e.id == inc.equipment_id), "N/A"),
                "urgency": inc.urgency.value if hasattr(inc.urgency, "value") else str(inc.urgency),
                "status": inc.status.value if hasattr(inc.status, "value") else str(inc.status),
                "description": inc.description or "Sin descripción",
                "reported_at": inc.reported_at.strftime("%d/%m/%Y %H:%M") if inc.reported_at else "N/A",
            }
            for inc in matched_incidents
        ]

        # Format Audits
        detailed_audits = [
            {
                "id": a.id,
                "user_name": f"{user_map[a.user_id].first_name} {user_map[a.user_id].last_name or ''}".strip() if a.user_id and a.user_id in user_map else "Sistema",
                "action": a.action.value if hasattr(a.action, "value") else str(a.action),
                "table_name": a.table_name or "Registro",
                "record_id": a.record_id or 0,
                "created_at": a.created_at.strftime("%d/%m/%Y %H:%M") if a.created_at else "N/A",
            }
            for a in recent_audits
        ]

        summary_metrics = ReportSummaryMetrics(
            total_equipment=len(selected_equipment),
            active_equipment=len(active_eq),
            maintenance_equipment=len(maint_eq),
            out_of_service_equipment=len(out_of_service_eq),
            total_work_orders=len(matched_orders),
            completed_work_orders=len(completed_wo),
            in_progress_work_orders=len(in_progress_wo),
            open_work_orders=len(open_wo),
            overdue_work_orders=len(overdue_wo),
            preventive_count=len(preventive_orders),
            corrective_count=len(corrective_orders),
            total_incidents=len(matched_incidents),
            preventive_compliance_rate=compliance_rate,
            mttr_hours=mttr,
        )

        return {
            "company": company_data,
            "period": {
                "start_date": payload.start_date.strftime("%d/%m/%Y") if payload.start_date else "Histórico completo",
                "end_date": payload.end_date.strftime("%d/%m/%Y") if payload.end_date else _today().strftime("%d/%m/%Y"),
            },
            "generated_by": f"{actor.first_name} {actor.last_name or ''}".strip(),
            "selected_equipment_count": len(selected_equipment),
            "equipment_summary": eq_summary_items,
            "summary_metrics": summary_metrics,
            "trend_charts": trend_charts,
            "work_orders": detailed_orders,
            "incidents": detailed_incidents,
            "audits": detailed_audits,
        }

    async def get_preview(self, payload: ReportCreate, actor: User) -> ReportPreviewResponse:
        """Return structured preview dataset for selected machines and date filters."""
        data = await self._build_report_dataset(payload, actor)
        return ReportPreviewResponse(
            company=data["company"],
            period=data["period"],
            generated_by=data["generated_by"],
            selected_equipment_count=data["selected_equipment_count"],
            equipment_summary=data["equipment_summary"],
            summary_metrics=data["summary_metrics"],
            trend_charts=data["trend_charts"],
        )

    async def generate_report(self, payload: ReportCreate, actor: User) -> Report:
        """Build dataset and export professional report in PDF, XLSX, or CSV."""
        if payload.type == AUDIT_PACKAGE and not await RoleRepository(self.session).can_view_audit(actor):
            # C-34: refuse it instead of rendering a package with the audit left out.
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the owner or an administrator generates the audit package",
            )
        dataset = await self._build_report_dataset(payload, actor)

        report = Report(
            company_id=actor.company_id,
            user_id=actor.id,
            type=payload.type,
            format=payload.format,
            start_date=payload.start_date,
            end_date=payload.end_date,
        )
        # 1) Render first, with no open write transaction (the row does not exist
        #    yet), so a slow PDF never holds a database lock.
        filename = _export_filename(actor.company_id, payload.format)
        final_path = _exports_dir() / filename
        render = asyncio.ensure_future(
            # CPU-bound and synchronous: keep it off the event loop.
            asyncio.to_thread(self._write_report_file, final_path, report, actor, dataset, payload)
        )
        try:
            await asyncio.shield(render)
        except asyncio.CancelledError:
            # Client disconnected: the thread cannot be stopped, so delete its file
            # as soon as it finishes instead of leaving an orphan in the volume.
            render.add_done_callback(lambda _: final_path.unlink(missing_ok=True))
            raise

        # 2) Short transaction: the row only becomes visible with its file in place.
        report.file_path = f"/exports/{filename}"
        try:
            from app.services.audit import AuditService

            await self.reports.add(report)
            await self.session.flush()  # the audit entry needs the report id
            await AuditService(self.session).record(
                actor, "reportes", report.id, AuditAction.INSERT,
                details=f"{payload.type} {payload.format}",
            )
            await self.reports.save()
        except Exception:
            # The commit definitely failed: no row points to the file.
            final_path.unlink(missing_ok=True)
            await self.session.rollback()
            raise
        # CancelledError is deliberately not handled here: the COMMIT may already
        # have succeeded, and deleting the file would leave a row that always 410s.
        return await self.reports.refresh(report)

    def _write_report_file(
        self, final_path: Path, report: Report, actor: User, dataset: dict, payload: ReportCreate
    ) -> None:
        """
        Render the report into a temporary file and atomically move it into place.

        Concurrent downloads never read a half-written file; a failed render
        leaves no partial file behind.
        """
        tmp_path = final_path.with_name(f".{final_path.name}.{uuid4().hex}.tmp")
        try:
            if payload.format == "PDF":
                self._generate_pdf_report(str(tmp_path), report, actor, dataset, payload)
            elif payload.format == "XLSX":
                self._generate_xlsx_report(str(tmp_path), report, actor, dataset)
            else:
                self._generate_csv_report(str(tmp_path), report, actor, dataset)
            os.replace(tmp_path, final_path)
        finally:
            tmp_path.unlink(missing_ok=True)

    def _generate_pdf_report(
        self, file_path: str, report: Report, actor: User, dataset: dict, payload: ReportCreate
    ) -> None:
        """Render a comprehensive, corporate-grade PDF maintenance report."""
        pdf = SmartMaintenancePDF(
            company_name=dataset["company"]["name"],
            report_type=report.type or "Reporte de Mantenimiento",
        )
        pdf.alias_nb_pages()
        pdf.add_page()

        sections = set(payload.sections) if payload.sections else {
            "summary", "equipment", "maintenance", "technicians", "approvals_signatures", "charts", "history", "audit"
        }

        # --- PORTADA / ENCABEZADO PRINCIPAL ---
        pdf.set_fill_color(248, 250, 252)  # Soft slate background
        pdf.rect(10, 16, 190, 42, "F")
        pdf.set_draw_color(226, 232, 240)
        pdf.rect(10, 16, 190, 42, "D")

        pdf.set_xy(15, 20)
        pdf.set_font("helvetica", "B", 16)
        pdf.set_text_color(30, 58, 138)  # Primary Blue
        pdf.cell(120, 8, "Reporte Operacional de Mantenimiento", ln=False)

        pdf.set_font("helvetica", "B", 10)
        pdf.set_text_color(15, 23, 42)
        pdf.cell(60, 8, f"{dataset['company']['name']}", align="R", ln=True)

        pdf.set_x(15)
        pdf.set_font("helvetica", "", 9)
        pdf.set_text_color(71, 85, 105)
        pdf.cell(120, 5, f"Período evaluado: {dataset['period']['start_date']}  al  {dataset['period']['end_date']}", ln=False)
        pdf.cell(60, 5, f"NIT: {dataset['company']['nit']}", align="R", ln=True)

        pdf.set_x(15)
        pdf.cell(120, 5, f"Generado por: {dataset['generated_by']} (Supervisor/Administrador)", ln=False)
        pdf.cell(60, 5, f"Equipos evaluados: {dataset['selected_equipment_count']} unidades", align="R", ln=True)

        pdf.set_x(15)
        pdf.cell(120, 5, f"Fecha de emisión: {datetime.now(UTC).strftime('%d/%m/%Y %H:%M')}", ln=False)
        pdf.cell(60, 5, f"Contacto: {dataset['company']['phone']} | {dataset['company']['email']}", align="R", ln=True)

        pdf.ln(12)

        # --- SECCIÓN 1: RESUMEN EJECUTIVO (KPIS) ---
        if "summary" in sections:
            pdf.set_font("helvetica", "B", 12)
            pdf.set_text_color(30, 41, 59)
            pdf.cell(190, 8, "1. Resumen Ejecutivo y Métricas Clave", ln=True)
            pdf.set_draw_color(30, 58, 138)
            pdf.line(10, pdf.get_y(), 60, pdf.get_y())
            pdf.ln(3)

            metrics = dataset["summary_metrics"]
            kpis = [
                ("Equipos Evaluados", str(metrics.total_equipment), (241, 245, 249)),
                ("Operativos / Activos", str(metrics.active_equipment), (236, 253, 245)),
                ("En Mantenimiento", str(metrics.maintenance_equipment), (254, 249, 195)),
                ("Fuera de Servicio", str(metrics.out_of_service_equipment), (254, 242, 242)),
                ("Mantenimientos Totales", str(metrics.total_work_orders), (241, 245, 249)),
                ("Completados", str(metrics.completed_work_orders), (236, 253, 245)),
                ("En Progreso", str(metrics.in_progress_work_orders), (254, 249, 195)),
                ("Incidencias", str(metrics.total_incidents), (254, 242, 242)),
                ("Cumplimiento Prev.", f"{metrics.preventive_compliance_rate}%", (239, 246, 255)),
                ("MTTR Promedio", _hours_text(metrics.mttr_hours), (248, 250, 252)),
            ]

            card_w = 36
            card_h = 16
            gap = 2.5
            for i, (kpi_label, kpi_val, bg_color) in enumerate(kpis):
                row = i // 5
                col = i % 5
                cx = 10 + col * (card_w + gap)
                cy = pdf.get_y() + row * (card_h + gap)

                pdf.set_fill_color(*bg_color)
                pdf.set_draw_color(226, 232, 240)
                pdf.rect(cx, cy, card_w, card_h, "FD")

                pdf.set_xy(cx, cy + 2)
                pdf.set_font("helvetica", "B", 11)
                pdf.set_text_color(15, 23, 42)
                pdf.cell(card_w, 5, kpi_val, align="C", ln=True)

                pdf.set_x(cx)
                pdf.set_font("helvetica", "", 7)
                pdf.set_text_color(100, 116, 139)
                pdf.cell(card_w, 4, kpi_label, align="C", ln=True)

            pdf.set_y(pdf.get_y() + 2 * (card_h + gap) + 6)

        # --- SECCIÓN 2: RESUMEN DE EQUIPOS ---
        if "equipment" in sections:
            pdf.set_font("helvetica", "B", 12)
            pdf.set_text_color(30, 41, 59)
            pdf.cell(190, 8, "2. Estado e Inventario de Equipos Seleccionados", ln=True)
            pdf.set_draw_color(30, 58, 138)
            pdf.line(10, pdf.get_y(), 60, pdf.get_y())
            pdf.ln(3)

            # Table Header
            pdf.set_fill_color(30, 58, 138)
            pdf.set_text_color(255, 255, 255)
            pdf.set_font("helvetica", "B", 8)
            pdf.cell(22, 7, "Código", 1, 0, "C", fill=True)
            pdf.cell(48, 7, "Nombre del Equipo", 1, 0, "L", fill=True)
            pdf.cell(32, 7, "Ubicación", 1, 0, "L", fill=True)
            pdf.cell(20, 7, "Criticidad", 1, 0, "C", fill=True)
            pdf.cell(24, 7, "Estado", 1, 0, "C", fill=True)
            pdf.cell(22, 7, "Último Mtto", 1, 0, "C", fill=True)
            pdf.cell(22, 7, "OTs / Inc.", 1, 1, "C", fill=True)

            pdf.set_font("helvetica", "", 7.5)
            pdf.set_text_color(30, 41, 59)

            for idx, eq in enumerate(dataset["equipment_summary"]):
                fill_row = (idx % 2 == 1)
                pdf.set_fill_color(248, 250, 252) if fill_row else pdf.set_fill_color(255, 255, 255)

                pdf.cell(22, 6, eq.code, 1, 0, "C", fill=fill_row)
                name_disp = eq.name[:26] + ".." if len(eq.name) > 28 else eq.name
                pdf.cell(48, 6, name_disp, 1, 0, "L", fill=fill_row)
                loc_disp = (eq.location or "N/A")[:18]
                pdf.cell(32, 6, loc_disp, 1, 0, "L", fill=fill_row)
                pdf.cell(20, 6, eq.criticality, 1, 0, "C", fill=fill_row)
                pdf.cell(24, 6, eq.status, 1, 0, "C", fill=fill_row)
                pdf.cell(22, 6, eq.last_maintenance_date or "N/A", 1, 0, "C", fill=fill_row)
                pdf.cell(22, 6, f"{eq.work_orders_count} / {eq.incidents_count}", 1, 1, "C", fill=fill_row)

            pdf.ln(8)

        # --- SECCIÓN 3: GRÁFICOS DE TENDENCIAS ---
        if "charts" in sections and payload.include_charts:
            # Check remaining space or add page
            if pdf.get_y() > 180:
                pdf.add_page()

            pdf.set_font("helvetica", "B", 12)
            pdf.set_text_color(30, 41, 59)
            pdf.cell(190, 8, "3. Análisis de Tendencias y Comportamiento Operativo", ln=True)
            pdf.set_draw_color(30, 58, 138)
            pdf.line(10, pdf.get_y(), 60, pdf.get_y())
            pdf.ln(3)

            # Generate Chart 1: Mantenimientos por Tipo
            type_data = dataset["trend_charts"]["by_type"]
            chart1 = _create_bar_chart(
                "Mantenimientos por Tipo",
                [t["label"] for t in type_data],
                [float(t["value"]) for t in type_data],
                [(59, 130, 246), (239, 68, 68), (16, 185, 129)],
            )

            # Generate Chart 2: Intervenciones por Equipo
            interv_data = dataset["trend_charts"]["interventions_by_equipment"]
            chart2 = _create_bar_chart(
                "Intervenciones por Equipo",
                [t["label"] for t in interv_data],
                [float(t["value"]) for t in interv_data],
                [(99, 102, 241), (14, 165, 233), (168, 85, 247)],
            )

            y_pos = pdf.get_y()
            pdf.image(chart1, x=10, y=y_pos, w=92, h=46)
            pdf.image(chart2, x=108, y=y_pos, w=92, h=46)
            pdf.set_y(y_pos + 50)

            pdf.ln(4)

        # --- SECCIÓN 4: DETALLE DE MANTENIMIENTOS, TÉCNICOS Y FIRMAS ---
        if "maintenance" in sections:
            pdf.add_page()
            pdf.set_font("helvetica", "B", 12)
            pdf.set_text_color(30, 41, 59)
            pdf.cell(190, 8, "4. Detalle de Mantenimientos, Técnicos y Aprobaciones", ln=True)
            pdf.set_draw_color(30, 58, 138)
            pdf.line(10, pdf.get_y(), 60, pdf.get_y())
            pdf.ln(4)

            if not dataset["work_orders"]:
                pdf.set_font("helvetica", "I", 10)
                pdf.set_text_color(100, 116, 139)
                pdf.cell(190, 10, "No se encontraron órdenes de trabajo registradas en el período seleccionado.", ln=True)
            else:
                for o in dataset["work_orders"]:
                    if pdf.get_y() > 210:
                        pdf.add_page()

                    box_y = pdf.get_y()
                    pdf.set_fill_color(248, 250, 252)
                    pdf.set_draw_color(203, 213, 225)
                    pdf.rect(10, box_y, 190, 48, "FD")

                    # Order Title / Code Header
                    pdf.set_xy(14, box_y + 3)
                    pdf.set_font("helvetica", "B", 9.5)
                    pdf.set_text_color(30, 58, 138)
                    pdf.cell(110, 5, f"OT #{o['id']}  |  {o['equipment_code']} - {o['equipment_name']}", ln=False)

                    pdf.set_font("helvetica", "B", 8)
                    status_color = (16, 185, 129) if o["status"] == "COMPLETED" else (245, 158, 11)
                    pdf.set_text_color(*status_color)
                    pdf.cell(70, 5, f"Estado: {o['status']}  |  Prioridad: {o['priority']}", align="R", ln=True)

                    # Info row 1
                    pdf.set_x(14)
                    pdf.set_font("helvetica", "", 8)
                    pdf.set_text_color(71, 85, 105)
                    pdf.cell(90, 4.5, f"Tipo: {o['type']}  |  Ubicación: {o['equipment_location']}", ln=False)
                    pdf.cell(90, 4.5, f"Programada: {o['scheduled_date']}  |  Ejecución: {o['completion_date']}", align="R", ln=True)

                    # Info row 2: Description
                    pdf.set_x(14)
                    desc_text = o['description'][:110] + "..." if len(o['description']) > 110 else o['description']
                    pdf.cell(180, 4.5, f"Descripción: {desc_text}", ln=True)

                    # Checklist activities
                    if o["activities"]:
                        pdf.set_x(14)
                        act_summary = ", ".join([f"[X] {a['description'][:25]}" for a in o["activities"][:2]])
                        pdf.cell(180, 4.5, f"Actividades: {act_summary}", ln=True)

                    # Technician & Approval row
                    pdf.set_x(14)
                    pdf.set_font("helvetica", "B", 8)
                    pdf.set_text_color(15, 23, 42)
                    pdf.cell(90, 5, f"Técnico Responsable: {o['technician']['name']}", ln=False)

                    # Signatures / Approval status
                    # An exceptional closure by the owner or an ADMIN is also an approval (C-32).
                    has_supervisor_sig = any(s["type"] in ("SUPERVISOR", "EXCEPTION") for s in o["signatures"])
                    has_tech_sig = any(s["type"] == "TECHNICIAN" for s in o["signatures"])
                    sig_status_text = "Firma Técnico: Registrada" if has_tech_sig else "Firma Técnico: Pendiente"
                    if has_supervisor_sig:
                        sig_status_text += " | Aprobación Jefe: Sí"
                    pdf.cell(90, 5, sig_status_text, align="R", ln=True)

                    pdf.set_y(box_y + 52)

        # --- SECCIÓN 5: EVIDENCIAS FOTOGRÁFICAS ---
        if "evidence" in sections:
            all_evidences = []
            for o in dataset["work_orders"]:
                for ev in o.get("evidences", []):
                    all_evidences.append((o, ev))

            if all_evidences:
                if pdf.get_y() > 200:
                    pdf.add_page()

                pdf.set_font("helvetica", "B", 12)
                pdf.set_text_color(30, 41, 59)
                pdf.cell(190, 8, "5. Evidencias Fotográficas de Mantenimiento", ln=True)
                pdf.set_draw_color(30, 58, 138)
                pdf.line(10, pdf.get_y(), 60, pdf.get_y())
                pdf.ln(4)

                for o, ev in all_evidences[:6]:
                    pdf.set_font("helvetica", "B", 8)
                    pdf.set_text_color(15, 23, 42)
                    pdf.cell(190, 5, f"OT #{o['id']} ({o['equipment_code']}): {ev['description']} - Subido: {ev['uploaded_at']}", ln=True)
                    pdf.set_font("helvetica", "", 7.5)
                    pdf.set_text_color(100, 116, 139)
                    stage_label = {"BEFORE": "Inicio", "AFTER": "Fin"}.get(ev["stage"], ev["stage"])
                    pdf.cell(190, 4, f"Evidencia #{ev['id']} - Etapa: {stage_label}", ln=True)
                    pdf.ln(2)

        # --- SECCIÓN 6: TRAZABILIDAD Y AUDITORÍA ---
        if "audit" in sections and dataset["audits"]:
            if pdf.get_y() > 190:
                pdf.add_page()

            pdf.set_font("helvetica", "B", 12)
            pdf.set_text_color(30, 41, 59)
            pdf.cell(190, 8, "6. Trazabilidad y Registro de Auditoría", ln=True)
            pdf.set_draw_color(30, 58, 138)
            pdf.line(10, pdf.get_y(), 60, pdf.get_y())
            pdf.ln(3)

            pdf.set_fill_color(30, 58, 138)
            pdf.set_text_color(255, 255, 255)
            pdf.set_font("helvetica", "B", 8)
            pdf.cell(32, 6, "Fecha y Hora", 1, 0, "C", fill=True)
            pdf.cell(48, 6, "Usuario Responsable", 1, 0, "L", fill=True)
            pdf.cell(28, 6, "Acción", 1, 0, "C", fill=True)
            pdf.cell(42, 6, "Entidad / Registro", 1, 0, "L", fill=True)
            pdf.cell(40, 6, "Detalle", 1, 1, "L", fill=True)

            pdf.set_font("helvetica", "", 7.5)
            pdf.set_text_color(30, 41, 59)

            for idx, a in enumerate(dataset["audits"][:8]):
                fill_row = (idx % 2 == 1)
                pdf.set_fill_color(248, 250, 252) if fill_row else pdf.set_fill_color(255, 255, 255)
                pdf.cell(32, 5.5, a["created_at"], 1, 0, "C", fill=fill_row)
                pdf.cell(48, 5.5, a["user_name"][:24], 1, 0, "L", fill=fill_row)
                pdf.cell(28, 5.5, a["action"], 1, 0, "C", fill=fill_row)
                pdf.cell(42, 5.5, f"{a['table_name']} #{a['record_id']}", 1, 0, "L", fill=fill_row)
                pdf.cell(40, 5.5, "Acción registrada en sistema", 1, 1, "L", fill=fill_row)

        pdf.output(file_path)

    def _generate_xlsx_report(self, file_path: str, report: Report, actor: User, dataset: dict) -> None:
        """Export comprehensive multi-sheet Excel workbook with operational data."""
        wb = openpyxl.Workbook()

        header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
        header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
        title_font = Font(name="Calibri", size=16, bold=True, color="1E3A8A")

        # --- Sheet 1: Resumen Ejecutivo ---
        ws1 = wb.active
        ws1.title = "Resumen Ejecutivo"
        ws1.append(["SmartMaintenance Lite — Reporte de Mantenimiento"])
        ws1.append(["Empresa", dataset["company"]["name"]])
        ws1.append(["NIT", dataset["company"]["nit"]])
        ws1.append(["Período", f"{dataset['period']['start_date']} ~ {dataset['period']['end_date']}"])
        ws1.append(["Generado Por", dataset["generated_by"]])
        ws1.append([])

        ws1.append(["Métrica Operacional", "Valor"])
        metrics = dataset["summary_metrics"]
        kpis = [
            ("Total Equipos Evaluados", metrics.total_equipment),
            ("Equipos Activos / Operativos", metrics.active_equipment),
            ("Equipos en Mantenimiento", metrics.maintenance_equipment),
            ("Equipos Fuera de Servicio", metrics.out_of_service_equipment),
            ("Total Órdenes de Trabajo", metrics.total_work_orders),
            ("Mantenimientos Completados", metrics.completed_work_orders),
            ("Mantenimientos en Progreso", metrics.in_progress_work_orders),
            ("Mantenimientos Preventivos", metrics.preventive_count),
            ("Mantenimientos Correctivos", metrics.corrective_count),
            ("Incidencias Reportadas", metrics.total_incidents),
            ("Tasa Cumplimiento Preventivo (%)", f"{metrics.preventive_compliance_rate}%"),
            ("Tiempo Promedio Reparación (MTTR)", _hours_text(metrics.mttr_hours)),
        ]
        for label, val in kpis:
            ws1.append([label, val])

        ws1["A1"].font = title_font
        for cell in ws1[7]:
            cell.font = header_font
            cell.fill = header_fill

        # --- Sheet 2: Equipos ---
        ws2 = wb.create_sheet(title="Equipos")
        ws2.append(["ID", "Código", "Nombre", "Marca", "Modelo", "Ubicación", "Criticidad", "Estado", "Último Mtto", "Próximo Mtto", "Total OTs", "Incidencias"])
        for cell in ws2[1]:
            cell.font = header_font
            cell.fill = header_fill

        for eq in dataset["equipment_summary"]:
            ws2.append([
                eq.id, eq.code, eq.name, eq.brand or "", eq.model or "", eq.location or "",
                eq.criticality, eq.status, eq.last_maintenance_date or "N/A", eq.next_maintenance_date or "N/A",
                eq.work_orders_count, eq.incidents_count
            ])

        # --- Sheet 3: Órdenes de Trabajo ---
        ws3 = wb.create_sheet(title="Mantenimientos")
        ws3.append(["OT ID", "Equipo", "Código", "Tipo", "Prioridad", "Estado", "Técnico Responsable", "Fecha Prog.", "Fecha Ejecución", "Descripción", "Observaciones"])
        for cell in ws3[1]:
            cell.font = header_font
            cell.fill = header_fill

        for o in dataset["work_orders"]:
            ws3.append([
                o["id"], o["equipment_name"], o["equipment_code"], o["type"], o["priority"], o["status"],
                o["technician"]["name"], o["scheduled_date"], o["completion_date"], o["description"], o["notes"]
            ])

        # --- Sheet 4: Incidencias ---
        ws4 = wb.create_sheet(title="Incidencias")
        ws4.append(["Incidencia ID", "Equipo Código", "Urgencia", "Estado", "Fecha Reporte", "Descripción"])
        for cell in ws4[1]:
            cell.font = header_font
            cell.fill = header_fill

        for inc in dataset["incidents"]:
            ws4.append([inc["id"], inc["equipment_code"], inc["urgency"], inc["status"], inc["reported_at"], inc["description"]])

        # Adjust column widths
        for ws in [ws1, ws2, ws3, ws4]:
            for col in ws.columns:
                max_len = max(len(str(cell.value or "")) for cell in col)
                col_letter = openpyxl.utils.get_column_letter(col[0].column)
                ws.column_dimensions[col_letter].width = max(max_len + 3, 12)

        wb.save(file_path)

    def _generate_csv_report(self, file_path: str, report: Report, actor: User, dataset: dict) -> None:
        """Export clean operational CSV file."""
        with open(file_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(["SmartMaintenance Lite — Reporte Operacional de Mantenimiento"])
            writer.writerow(["Empresa", dataset["company"]["name"]])
            writer.writerow(["NIT", dataset["company"]["nit"]])
            writer.writerow(["Período", f"{dataset['period']['start_date']} ~ {dataset['period']['end_date']}"])
            writer.writerow(["Generado Por", dataset["generated_by"]])
            writer.writerow([])

            writer.writerow(["--- RESUMEN DE EQUIPOS INCLUIDOS ---"])
            writer.writerow(["Código", "Nombre", "Marca", "Modelo", "Ubicación", "Criticidad", "Estado", "Último Mtto", "Próximo Mtto", "OTs", "Incidencias"])
            for eq in dataset["equipment_summary"]:
                writer.writerow([
                    eq.code, eq.name, eq.brand or "", eq.model or "", eq.location or "",
                    eq.criticality, eq.status, eq.last_maintenance_date or "N/A", eq.next_maintenance_date or "N/A",
                    eq.work_orders_count, eq.incidents_count
                ])

            writer.writerow([])
            writer.writerow(["--- ÓRDENES DE TRABAJO ---"])
            writer.writerow(["OT ID", "Equipo Código", "Equipo Nombre", "Tipo", "Prioridad", "Estado", "Técnico Responsable", "Fecha Programada", "Fecha Ejecución", "Descripción"])
            for o in dataset["work_orders"]:
                writer.writerow([
                    o["id"], o["equipment_code"], o["equipment_name"], o["type"], o["priority"], o["status"],
                    o["technician"]["name"], o["scheduled_date"], o["completion_date"], o["description"]
                ])

    async def download_report(
        self, report_id: int, actor: User, ip: str | None = None
    ) -> FileResponse:
        report = await self.reports.get(report_id)
        if (
            not report
            or report.company_id != actor.company_id
            or (report.type == AUDIT_PACKAGE and not await RoleRepository(self.session).can_view_audit(actor))
        ):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Report not found",
            )

        report_format = (report.format or "PDF").strip().upper()
        if report_format not in _EXPORT_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Unsupported report format"
            )
        exports_dir = _exports_dir().resolve()
        filename = os.path.basename(report.file_path or "")
        target = (exports_dir / filename).resolve() if filename else None
        if target is not None and target.parent != exports_dir:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")
        if target is None or not target.is_file():
            # Rebuilding would lose the original filters, sections and author, so the
            # same id would serve a different document. Ask for a new report instead.
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="The report file is no longer available. Generate the report again.",
            )

        media_type = "application/pdf"
        if report_format == "XLSX":
            media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        elif report_format == "CSV":
            media_type = "text/csv"

        # Audited once every check passed and the file is about to be served (rule 8, C-08);
        # failed checks (404/409/410) leave no entry.
        from app.services.audit import AuditService

        await AuditService(self.session).record(
            actor, "reportes", report.id, AuditAction.DOWNLOAD, ip=ip,
            details=f"{report.type} {report_format}",
        )
        await self.session.commit()
        return FileResponse(
            path=target,
            filename=_download_name(report.id, report.type, report_format),
            media_type=media_type,
        )

    async def page_reports(self, actor: User, params: PageParams) -> tuple[Sequence[Report], int]:
        """
        One page of the tenant's reports, newest first, and their total (C-24).

        AUDIT_PACKAGE reports are filtered in the query (not after it), so a role that
        cannot see them gets full pages and a total that does not count them.
        """
        hide_audit = not await RoleRepository(self.session).can_view_audit(actor)
        conditions = [Report.type != AUDIT_PACKAGE] if hide_audit else []
        return await self.reports.page_by_company(actor.company_id, params.offset, params.size, *conditions)

    async def get_dashboard_stats(self, actor: User) -> DashboardStats:
        """
        Tenant KPIs, every figure aggregated in SQL (C-25).

        Reliability KPIs cover the last RELIABILITY_WINDOW_DAYS days and stay null without
        data (no placeholder numbers). Definitions: backend/docs/kpis.md.
        """
        import calendar

        company_id = actor.company_id
        now = datetime.now(UTC)
        today = now.date()
        kpis = self.kpis
        equipment = await kpis.equipment_by_status(company_id)
        orders = await kpis.work_orders_by_status(company_id)
        cal = await kpis.calendar_counts(company_id, today, RELIABILITY_WINDOW_DAYS)
        rel = await kpis.reliability(company_id, now, RELIABILITY_WINDOW_DAYS)
        top = await kpis.top_failing_equipment(company_id, now - timedelta(days=RELIABILITY_WINDOW_DAYS))
        trend = await kpis.monthly_trend(company_id, today, months=6)

        def rounded(value: float | None, digits: int = 1) -> float | None:
            return None if value is None else round(value, digits)

        active = equipment.get(EquipmentStatus.ACTIVE.value, 0)
        return DashboardStats(
            total_equipment=sum(equipment.values()),
            active_equipment=active,
            operational_equipment=active,
            out_of_service_equipment=equipment.get(EquipmentStatus.OUT_OF_SERVICE.value, 0),
            in_maintenance_equipment=equipment.get(EquipmentStatus.MAINTENANCE.value, 0),
            open_work_orders=orders.get(WorkOrderStatus.OPEN.value, 0) + orders.get(WorkOrderStatus.ASSIGNED.value, 0),
            in_progress_work_orders=orders.get(WorkOrderStatus.IN_PROGRESS.value, 0),
            completed_work_orders=orders.get(WorkOrderStatus.COMPLETED.value, 0),
            open_incidents=await kpis.open_incidents(company_id),
            overdue_maintenances=cal.overdue,
            upcoming_maintenances=cal.upcoming,
            reliability_window_days=RELIABILITY_WINDOW_DAYS,
            preventive_compliance_rate=cal.compliance_rate,
            mttr_hours=rounded(rel.repairs.mean_hours),
            mttr_p50_hours=rounded(rel.repairs.p50_hours),
            mttr_p90_hours=rounded(rel.repairs.p90_hours),
            mtbf_hours=rounded(rel.mtbf_hours),
            availability=rounded(rel.availability, 4),
            repairs_count=rel.repairs.count,
            failures_count=rel.failures,
            top_failing_equipment=[TopFailingEquipment.model_validate(item) for item in top],
            monthly_trends=[
                MonthlyTrendPoint(
                    month=point.month,
                    name=calendar.month_abbr[int(point.month[5:])],
                    Completed=point.completed,
                    Scheduled=point.scheduled,
                )
                for point in trend
            ],
        )
