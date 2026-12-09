import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { maintenanceApi, equipmentApi, workOrdersApi } from '../../lib/api/services';
import { usePermissions } from '../../lib/auth/usePermissions';
import { CalendarEvent, MaintenancePlan, Equipment, MaintenanceType, CalendarStatus } from '../../types/domain';
import { useToast } from '../../app/providers/ToastProvider';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Spinner, EmptyState, ErrorState } from '../../components/ui/FeedbackStates';
import { firstRejection, useApiErrorToast } from '../../lib/api/apiErrors';
import { formatDate } from '../../lib/utils/formatters';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  Plus,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  AlertCircle,
  ClipboardList,
  Repeat
} from 'lucide-react';
import { useDirty } from '../../lib/ui/useDirty';
import { useRowGuard, useSubmitGuard } from '../../lib/ui/useSubmitGuard';

export const CalendarPage: React.FC = () => {
  const { t } = useTranslation();
  // One request at a time: double clicks and repeated Enter are ignored (C-23).
  const { busy, guard } = useSubmitGuard();
  const rowGuard = useRowGuard<string>();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [plans, setPlans] = useState<MaintenancePlan[]>([]);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [types, setTypes] = useState<MaintenanceType[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modals
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);

  // Form states
  const [planForm, setPlanForm] = useState({
    equipment_id: '',
    maintenance_type_id: '',
    frequency_days: 30,
    description: '',
  });

  const [scheduleForm, setScheduleForm] = useState({
    plan_id: '',
    scheduled_date: '',
  });

  const { success } = useToast();
  const [loadError, setLoadError] = useState(false);
  const showApiError = useApiErrorToast();
  const navigate = useNavigate();
  const { canWrite } = usePermissions();
  const canCreateOrders = canWrite('WORK_ORDERS');
  const [creatingFor, setCreatingFor] = useState<number | null>(null);
  const creating = useRef(false);

  /** C-28: the occurrence becomes a work order linked to it; approving it schedules the next. */
  const handleCreateWorkOrder = async (ev: CalendarEvent, plan: MaintenancePlan) => {
    if (creating.current) return;
    creating.current = true;
    setCreatingFor(ev.id);
    try {
      const order = await workOrdersApi.create({
        equipment_id: plan.equipment_id,
        maintenance_type_id: plan.maintenance_type_id,
        calendar_id: ev.id,
        scheduled_date: `${ev.scheduled_date}T12:00:00Z`,
        description: plan.description || null,
      });
      success(t('calendar.workOrderCreated', { id: order.id }));
      navigate(`/work-orders?id=${order.id}`);
    } catch (err) {
      showApiError(err);
    } finally {
      creating.current = false;
      setCreatingFor(null);
    }
  };

  // No invented plans/events (C-05): real data, empty states or an error with retry.
  const loadData = async () => {
    setIsLoading(true);
    setLoadError(false);
    const [evRes, plRes, eqRes, tpRes] = await Promise.allSettled([
      maintenanceApi.getCalendar(),
      maintenanceApi.getPlans(),
      equipmentApi.getAll(),
      maintenanceApi.getTypes(),
    ]);
    if (evRes.status === 'fulfilled') setEvents(evRes.value);
    if (plRes.status === 'fulfilled') setPlans(plRes.value);
    if (eqRes.status === 'fulfilled') setEquipmentList(eqRes.value);
    if (tpRes.status === 'fulfilled') setTypes(tpRes.value);
    // The grid needs the events; other failures are reported but keep what loaded.
    if (evRes.status === 'rejected') setLoadError(true);
    const failure = firstRejection([evRes, plRes, eqRes, tpRes]);
    if (failure) showApiError(failure);
    setIsLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreatePlan = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    // Required fields are also enforced here (not only by HTML `required`).
    if (!planForm.equipment_id || !planForm.maintenance_type_id) return;
    try {
      const p = await maintenanceApi.createPlan({
        equipment_id: parseInt(planForm.equipment_id),
        maintenance_type_id: parseInt(planForm.maintenance_type_id),
        frequency_days: Number(planForm.frequency_days),
        description: planForm.description,
      });
      setPlans([...plans, p]);
      setIsPlanModalOpen(false);
      success(t('calendar.toast.planCreated'));
    } catch (err) {
      showApiError(err); // keep the modal/state as it was
    }
  });

  const handleScheduleEvent = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const ev = await maintenanceApi.createCalendarEvent({
        plan_id: parseInt(scheduleForm.plan_id),
        scheduled_date: scheduleForm.scheduled_date,
      });
      setEvents([...events, ev]);
      setIsScheduleModalOpen(false);
      success(t('calendar.toast.scheduled'));
    } catch (err) {
      showApiError(err); // keep the modal/state as it was
    }
  });

  const handleUpdateStatus = rowGuard.guard((eventId) => `status-${eventId}`, async (eventId: number, newStatus: CalendarStatus) => {
    try {
      await maintenanceApi.updateCalendarStatus(eventId, newStatus);
      setEvents(events.map((ev) => (ev.id === eventId ? { ...ev, status: newStatus } : ev)));
      success(t('calendar.toast.statusUpdated'));
    } catch (err) {
      showApiError(err); // keep the modal/state as it was
    }
  });

  // Closing a form with unsaved changes asks first (C-23).
  const planDirty = useDirty(planForm, isPlanModalOpen);
  const scheduleDirty = useDirty(scheduleForm, isScheduleModalOpen);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-brand-500" />
            {t('calendar.title')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('calendar.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => setIsPlanModalOpen(true)}
            leftIcon={<Repeat className="w-4 h-4" />}
          >
            {t('calendar.newPlan')}
          </Button>
          <Button
            variant="primary"
            onClick={() => setIsScheduleModalOpen(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            {t('calendar.addEvent')}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : loadError ? (
        <ErrorState onRetry={loadData} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Calendar Events Timeline */}
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>
                  <CalendarDays className="w-4 h-4 text-brand-500" />
                  {t('calendar.upcomingEvents')}
                </CardTitle>
                <Badge variant="info">{events.length} {t('calendar.events')}</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {events.length === 0 ? (
                  <EmptyState title={t('calendar.noScheduled')} emoji="📅" />
                ) : (
                  events.map((ev) => {
                    const plan = plans.find((p) => p.id === ev.plan_id);
                    const eq = equipmentList.find((e) => e.id === plan?.equipment_id);
                    return (
                      <div
                        key={ev.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {eq ? eq.name : t('calendar.planNumber', { id: ev.plan_id })}
                            </span>
                            <Badge status={ev.status} />
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {plan?.description || t('calendar.defaultPlanDescription')}
                          </p>
                          <p className="text-xs font-mono font-semibold text-brand-600 dark:text-brand-400 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> {t('calendar.dueDate')}: {formatDate(ev.scheduled_date)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {ev.status !== 'COMPLETED' && plan && canCreateOrders && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => handleCreateWorkOrder(ev, plan)}
                              isLoading={creatingFor === ev.id}
                              disabled={creatingFor !== null}
                              leftIcon={<ClipboardList className="w-3.5 h-3.5" />}
                              data-testid={`calendar-create-wo-${ev.id}`}
                            >
                              {t('calendar.createWorkOrder')}
                            </Button>
                          )}
                          {ev.status !== 'COMPLETED' && (
                            <Button
                              variant="success"
                              size="sm"
                              onClick={() => handleUpdateStatus(ev.id, 'COMPLETED')}
                              disabled={rowGuard.isBusy(`status-${ev.id}`)}
                              leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                            >
                              {t('calendar.complete')}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </div>

          {/* Active Maintenance Plans */}
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>
                  <Repeat className="w-4 h-4 text-brand-500" />
                  {t('calendar.activePlans')}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {plans.length === 0 ? (
                  <EmptyState title={t('calendar.noPlans')} emoji="⚙️" />
                ) : (
                  plans.map((p) => {
                    const eq = equipmentList.find((e) => e.id === p.equipment_id);
                    return (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 space-y-1"
                      >
                        <div className="flex justify-between items-center text-xs font-bold text-slate-800 dark:text-slate-200">
                          <span>{eq?.name || t('workOrders.equipmentNumber', { id: p.equipment_id })}</span>
                          <Badge variant="purple">{t('calendar.everyDays', { count: p.frequency_days })}</Badge>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{p.description}</p>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Modal Crear Plan */}
      <Modal
        isOpen={isPlanModalOpen}
        dirty={planDirty}
        onClose={() => setIsPlanModalOpen(false)}
        title={t('calendar.planForm.title')}
      >
        <form onSubmit={handleCreatePlan} className="space-y-4">
          <Select
            label={`${t('calendar.planForm.equipment')} *`}
            required
            value={planForm.equipment_id}
            onChange={(e) => setPlanForm({ ...planForm, equipment_id: e.target.value })}
            options={equipmentList.map((eq) => ({ value: eq.id, label: `${eq.code} - ${eq.name}` }))}
            placeholder={t('calendar.planForm.selectEquipment')}
          />
          <Select
            label={t('calendar.planForm.type')}
            value={planForm.maintenance_type_id}
            onChange={(e) => setPlanForm({ ...planForm, maintenance_type_id: e.target.value })}
            options={types.map((t) => ({ value: t.id, label: t.name }))}
            placeholder={t('calendar.planForm.selectType')}
            required
          />
          <Input
            label={`${t('calendar.planForm.frequency')} *`}
            type="number"
            min={1}
            required
            value={planForm.frequency_days}
            onChange={(e) => setPlanForm({ ...planForm, frequency_days: Number(e.target.value) })}
          />
          <Input
            label={t('calendar.planForm.description')}
            value={planForm.description}
            onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
            placeholder={t('calendar.planForm.descriptionPlaceholder')}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsPlanModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" isLoading={busy}>
              {t('calendar.planForm.submit')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Agendar Evento en Calendario */}
      <Modal
        isOpen={isScheduleModalOpen}
        dirty={scheduleDirty}
        onClose={() => setIsScheduleModalOpen(false)}
        title={t('calendar.scheduleForm.title')}
      >
        <form onSubmit={handleScheduleEvent} className="space-y-4">
          <Select
            label={`${t('calendar.scheduleForm.plan')} *`}
            required
            value={scheduleForm.plan_id}
            onChange={(e) => setScheduleForm({ ...scheduleForm, plan_id: e.target.value })}
            options={plans.map((p) => {
              const eq = equipmentList.find((e) => e.id === p.equipment_id);
              return { value: p.id, label: t('calendar.scheduleForm.planOption', { equipment: eq?.name ?? t('calendar.scheduleForm.unknownEquipment'), count: p.frequency_days }) };
            })}
            placeholder={t('calendar.scheduleForm.selectPlan')}
          />
          <Input
            label={`${t('calendar.scheduleForm.date')} *`}
            type="date"
            required
            value={scheduleForm.scheduled_date}
            onChange={(e) => setScheduleForm({ ...scheduleForm, scheduled_date: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsScheduleModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" isLoading={busy}>
              {t('calendar.scheduleForm.submit')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
