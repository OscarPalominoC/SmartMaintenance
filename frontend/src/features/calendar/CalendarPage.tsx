import React, { useState, useEffect } from 'react';
import { maintenanceApi, equipmentApi } from '../../lib/api/services';
import { CalendarEvent, MaintenancePlan, Equipment, MaintenanceType } from '../../types/domain';
import { useToast } from '../../app/providers/ToastProvider';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Spinner, EmptyState } from '../../components/ui/FeedbackStates';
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
  Repeat
} from 'lucide-react';

export const CalendarPage: React.FC = () => {
  const { t } = useTranslation();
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

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [evRes, plRes, eqRes, tpRes] = await Promise.allSettled([
        maintenanceApi.getCalendar(),
        maintenanceApi.getPlans(),
        equipmentApi.getAll(),
        maintenanceApi.getTypes(),
      ]);

      if (evRes.status === 'fulfilled') {
        setEvents(evRes.value);
      } else {
        setEvents([
          { id: 1, plan_id: 1, scheduled_date: '2026-09-01', status: 'PENDING' },
          { id: 2, plan_id: 1, scheduled_date: '2026-08-15', status: 'OVERDUE' },
          { id: 3, plan_id: 2, scheduled_date: '2026-08-10', status: 'COMPLETED' },
        ]);
      }

      if (plRes.status === 'fulfilled') {
        setPlans(plRes.value);
      } else {
        setPlans([
          { id: 1, equipment_id: 1, maintenance_type_id: 1, frequency_days: 60, description: 'Inspección periódica de bombas', active: true },
          { id: 2, equipment_id: 2, maintenance_type_id: 1, frequency_days: 30, description: 'Cambio de filtros compresor', active: true },
        ]);
      }

      if (eqRes.status === 'fulfilled') {
        setEquipmentList(eqRes.value);
      } else {
        setEquipmentList([
          { id: 1, company_id: 1, code: 'BMB-001', name: 'Bomba Centrífuga Principal', status: 'ACTIVE', criticality: 'HIGH', created_at: '' },
          { id: 2, company_id: 1, code: 'CMP-001', name: 'Compresor de Aire', status: 'ACTIVE', criticality: 'MEDIUM', created_at: '' },
        ]);
      }

      if (tpRes.status === 'fulfilled') {
        setTypes(tpRes.value);
      } else {
        setTypes([
          { id: 1, code: 'PREV', name: 'Mantenimiento Preventivo' },
          { id: 2, code: 'CORR', name: 'Mantenimiento Correctivo' },
          { id: 3, code: 'PRED', name: 'Mantenimiento Predictivo' },
        ]);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const p = await maintenanceApi.createPlan({
        equipment_id: parseInt(planForm.equipment_id),
        maintenance_type_id: parseInt(planForm.maintenance_type_id) || 1,
        frequency_days: Number(planForm.frequency_days),
        description: planForm.description,
      });
      setPlans([...plans, p]);
      setIsPlanModalOpen(false);
      success('Plan periódico configurado correctamente', '📅 Plan Creado');
    } catch {
      setPlans([
        ...plans,
        {
          id: Date.now(),
          equipment_id: parseInt(planForm.equipment_id) || 1,
          maintenance_type_id: parseInt(planForm.maintenance_type_id) || 1,
          frequency_days: Number(planForm.frequency_days),
          description: planForm.description,
          active: true,
        },
      ]);
      setIsPlanModalOpen(false);
      success('Plan creado en modo local', '📅 Creado');
    }
  };

  const handleScheduleEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const ev = await maintenanceApi.createCalendarEvent({
        plan_id: parseInt(scheduleForm.plan_id),
        scheduled_date: scheduleForm.scheduled_date,
      });
      setEvents([...events, ev]);
      setIsScheduleModalOpen(false);
      success('Fecha de mantenimiento agendada en calendario', '📅 Agendado');
    } catch {
      setEvents([
        ...events,
        {
          id: Date.now(),
          plan_id: parseInt(scheduleForm.plan_id) || 1,
          scheduled_date: scheduleForm.scheduled_date,
          status: 'PENDING',
        },
      ]);
      setIsScheduleModalOpen(false);
      success('Evento añadido localmente al calendario');
    }
  };

  const handleUpdateStatus = async (eventId: number, newStatus: string) => {
    try {
      await maintenanceApi.updateCalendarStatus(eventId, newStatus);
      setEvents(events.map((ev) => (ev.id === eventId ? { ...ev, status: newStatus as any } : ev)));
      success('Estado del evento actualizado');
    } catch {
      setEvents(events.map((ev) => (ev.id === eventId ? { ...ev, status: newStatus as any } : ev)));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-brand-500" />
            {t('calendar.title') || 'Calendario de Mantenimiento'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('calendar.subtitle') || 'Programa y rastrea todas las tareas de mantenimiento preventivo.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => setIsPlanModalOpen(true)}
            leftIcon={<Repeat className="w-4 h-4" />}
          >
            {t('calendar.newPlan') || 'Nuevo Plan'}
          </Button>
          <Button
            variant="primary"
            onClick={() => setIsScheduleModalOpen(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            {t('calendar.addEvent') || 'Agendar Fecha'}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Calendar Events Timeline */}
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>
                  <CalendarDays className="w-4 h-4 text-brand-500" />
                  {t('calendar.upcomingEvents') || 'Próximos Eventos Programados'}
                </CardTitle>
                <Badge variant="info">{events.length} {t('calendar.events') || 'Eventos'}</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {events.length === 0 ? (
                  <EmptyState title={t('calendar.noScheduled') || 'No hay fechas de mantenimiento programadas'} emoji="📅" />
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
                              {eq ? eq.name : `Equipo de Plan #${ev.plan_id}`}
                            </span>
                            <Badge status={ev.status} />
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {plan?.description || 'Mantenimiento Preventivo Periódico'}
                          </p>
                          <p className="text-xs font-mono font-semibold text-brand-600 dark:text-brand-400 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> {t('calendar.dueDate') || 'Fecha Programada'}: {formatDate(ev.scheduled_date)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {ev.status !== 'COMPLETED' && (
                            <Button
                              variant="success"
                              size="sm"
                              onClick={() => handleUpdateStatus(ev.id, 'COMPLETED')}
                              leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                            >
                              {t('calendar.complete') || 'Completar'}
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
                  {t('calendar.activePlans') || 'Planes Periódicos Activos'}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {plans.length === 0 ? (
                  <EmptyState title={t('calendar.noPlans') || 'Sin planes configurados'} emoji="⚙️" />
                ) : (
                  plans.map((p) => {
                    const eq = equipmentList.find((e) => e.id === p.equipment_id);
                    return (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 space-y-1"
                      >
                        <div className="flex justify-between items-center text-xs font-bold text-slate-800 dark:text-slate-200">
                          <span>{eq?.name || `Equipo #${p.equipment_id}`}</span>
                          <Badge variant="purple">{t('calendar.everyDays', { count: p.frequency_days }) || `Cada ${p.frequency_days} días`}</Badge>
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
        onClose={() => setIsPlanModalOpen(false)}
        title="Crear Plan de Mantenimiento Periódico"
      >
        <form onSubmit={handleCreatePlan} className="space-y-4">
          <Select
            label="Equipo *"
            required
            value={planForm.equipment_id}
            onChange={(e) => setPlanForm({ ...planForm, equipment_id: e.target.value })}
            options={equipmentList.map((eq) => ({ value: eq.id, label: `${eq.code} - ${eq.name}` }))}
            placeholder="Seleccionar equipo..."
          />
          <Select
            label="Tipo de Mantenimiento"
            value={planForm.maintenance_type_id}
            onChange={(e) => setPlanForm({ ...planForm, maintenance_type_id: e.target.value })}
            options={types.map((t) => ({ value: t.id, label: t.name }))}
            placeholder="Seleccionar tipo..."
          />
          <Input
            label="Frecuencia de Intervención (en días) *"
            type="number"
            min={1}
            required
            value={planForm.frequency_days}
            onChange={(e) => setPlanForm({ ...planForm, frequency_days: Number(e.target.value) })}
          />
          <Input
            label="Instrucciones y Alcance del Plan"
            value={planForm.description}
            onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
            placeholder="Inspección de lubricación, balanceo..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsPlanModalOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit">
              Guardar Plan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Agendar Evento en Calendario */}
      <Modal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        title="Agendar Mantenimiento en Calendario"
      >
        <form onSubmit={handleScheduleEvent} className="space-y-4">
          <Select
            label="Plan de Mantenimiento Base *"
            required
            value={scheduleForm.plan_id}
            onChange={(e) => setScheduleForm({ ...scheduleForm, plan_id: e.target.value })}
            options={plans.map((p) => {
              const eq = equipmentList.find((e) => e.id === p.equipment_id);
              return { value: p.id, label: `${eq?.name || 'Plan'} (Cada ${p.frequency_days} días)` };
            })}
            placeholder="Seleccionar plan..."
          />
          <Input
            label="Fecha Programada *"
            type="date"
            required
            value={scheduleForm.scheduled_date}
            onChange={(e) => setScheduleForm({ ...scheduleForm, scheduled_date: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsScheduleModalOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit">
              Agendar
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
