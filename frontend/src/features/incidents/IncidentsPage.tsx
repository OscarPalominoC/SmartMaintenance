import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { incidentsApi, equipmentApi } from '../../lib/api/services';
import { usePermissions } from '../../lib/auth/usePermissions';
import { Incident, Equipment, Urgency } from '../../types/domain';
import { useToast } from '../../app/providers/ToastProvider';
import { Card, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Spinner, EmptyState, ErrorState } from '../../components/ui/FeedbackStates';
import { firstRejection, useApiErrorToast } from '../../lib/api/apiErrors';
import { formatDate, enumLabel } from '../../lib/utils/formatters';
import { AlertTriangle, Plus, CheckCircle2, Clock, Wrench } from 'lucide-react';
import { useDirty } from '../../lib/ui/useDirty';
import { useRowGuard, useSubmitGuard } from '../../lib/ui/useSubmitGuard';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../lib/ui/usePagination';

export const IncidentsPage: React.FC = () => {
  const { t } = useTranslation();
  // One request at a time: double clicks and repeated Enter are ignored (C-23).
  const { busy, guard } = useSubmitGuard();
  const rowGuard = useRowGuard<number>();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  // 25 incidents per page (C-24).
  const { page, pages, pageItems, setPage } = usePagination(incidents);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const showApiError = useApiErrorToast();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [form, setForm] = useState<{ equipment_id: string; urgency: Urgency; description: string; photo: string }>({
    equipment_id: '',
    urgency: 'HIGH',
    description: '',
    photo: '',
  });

  const { success } = useToast();
  const { canWrite } = usePermissions();
  // The server checks WORK_ORDERS:write and INCIDENTS:write; the UI only hides the action.
  const canConvert = canWrite('WORK_ORDERS') && canWrite('INCIDENTS');
  const convertingRef = useRef<Set<number>>(new Set());
  const [convertingIds, setConvertingIds] = useState<Set<number>>(new Set());

  // No invented data (C-05): real lists, empty state or an error with retry.
  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    const [incRes, eqRes] = await Promise.allSettled([incidentsApi.getAll(), equipmentApi.getAll()]);
    if (incRes.status === 'fulfilled') setIncidents(incRes.value);
    else setLoadError(true);
    if (eqRes.status === 'fulfilled') setEquipmentList(eqRes.value);
    const failure = firstRejection([incRes, eqRes]);
    if (failure) showApiError(failure); // one outage -> one toast
    setIsLoading(false);
  }, [showApiError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    const equipmentId = Number(form.equipment_id);
    if (!Number.isInteger(equipmentId) || equipmentId <= 0) return; // explicit choice required
    try {
      const newInc = await incidentsApi.create({
        // No silent default equipment: the select is required.
        equipment_id: equipmentId,
        urgency: form.urgency,
        description: form.description,
        photo: form.photo,
      });
      setIncidents((prev) => [newInc, ...prev]);
      setIsModalOpen(false);
      success(t('incidents.toast.created'), t('common.success'));
    } catch (err) {
      showApiError(err); // keep the modal open with the user's input
    }
  });

  const handleResolve = rowGuard.guard((id) => id, async (id: number) => {
    try {
      const updated = await incidentsApi.update(id, { status: 'CLOSED' });
      setIncidents((prev) => prev.map((inc) => (inc.id === id ? updated : inc)));
      success(t('incidents.toast.resolved'), t('common.success'));
    } catch (err) {
      showApiError(err);
    }
  });

  const handleConvertToWorkOrder = async (inc: Incident) => {
    // Guard set synchronously: a double click must not send a second request.
    if (inc.work_order_id || convertingRef.current.has(inc.id)) return;
    convertingRef.current.add(inc.id);
    setConvertingIds((prev) => new Set(prev).add(inc.id));
    try {
      // C-29: one request creates the order and closes the incident, or does neither.
      const { incident, work_order } = await incidentsApi.convert(inc.id);
      setIncidents((prev) => prev.map((i) => (i.id === inc.id ? incident : i)));
      success(t('incidents.toast.converted', { id: inc.id, wo: work_order.id }), t('common.success'));
    } catch (err) {
      showApiError(err);
      // A 409 means another session converted it: show the order it already has.
      try {
        setIncidents(await incidentsApi.getAll());
      } catch {
        // keep the current list; the error above was already shown
      }
    } finally {
      convertingRef.current.delete(inc.id);
      setConvertingIds((prev) => {
        const next = new Set(prev);
        next.delete(inc.id);
        return next;
      });
    }
  };

  // Closing a form with unsaved changes asks first (C-23).
  const incidentDirty = useDirty(form, isModalOpen);

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-white flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-warning" />
            {t('incidents.title')}
          </h1>
          <p className="text-sm text-secondary mt-1">
            {t('incidents.subtitle')}
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setIsModalOpen(true)} className="flex items-center gap-1.5">
          <Plus className="w-4 h-4" />
          {t('incidents.reportIncident')}
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : loadError ? (
        <ErrorState onRetry={loadData} />
      ) : incidents.length === 0 ? (
        <EmptyState title={t('common.noData')} emoji="✅" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {pageItems.map((inc) => {
            const eq = equipmentList.find((e) => e.id === inc.equipment_id);
            return (
              <Card
                key={inc.id}
                className={
                  inc.status === 'OPEN'
                    ? 'border-error/40 bg-error-container/10 dark:bg-rose-950/10 shadow-soft'
                    : 'border-border-light shadow-soft opacity-75'
                }
              >
                <CardContent className="p-5 flex flex-col justify-between h-full space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-mono font-bold text-primary">INC-#{inc.id}</span>
                        <h4 className="text-sm font-bold text-on-surface dark:text-white mt-0.5">
                          {eq ? `${eq.code} - ${eq.name}` : t('workOrders.equipmentNumber', { id: inc.equipment_id })}
                        </h4>
                      </div>
                      <div className="flex gap-1.5">
                        <Badge variant={inc.urgency === 'HIGH' ? 'danger' : inc.urgency === 'MEDIUM' ? 'warning' : 'default'}>
                          {enumLabel(inc.urgency)}
                        </Badge>
                        <Badge variant={inc.status === 'OPEN' ? 'danger' : 'success'}>
                          {enumLabel(inc.status)}
                        </Badge>
                      </div>
                    </div>

                    <p className="text-xs text-secondary leading-relaxed">{inc.description}</p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-border-light text-[11px] text-secondary">
                    <span>{formatDate(inc.reported_at)}</span>
                    {inc.work_order_id ? (
                      <Link
                        to={`/work-orders?id=${inc.work_order_id}`}
                        data-testid={`incident-wo-link-${inc.id}`}
                        className="font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                      >
                        {t('incidents.workOrderLink', { id: inc.work_order_id })}
                      </Link>
                    ) : null}
                    {inc.status === 'OPEN' && (
                      <div className="flex items-center gap-2">
                        {canConvert && (
                        <Button
                          variant="primary"
                          size="sm"
                          data-testid={`convert-to-wo-btn-${inc.id}`}
                          onClick={() => handleConvertToWorkOrder(inc)}
                          disabled={Boolean(inc.work_order_id) || convertingIds.has(inc.id)}
                          className="text-xs py-1 h-auto flex items-center gap-1"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          {t('incidents.convertAction')}
                        </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleResolve(inc.id)}
                              disabled={rowGuard.isBusy(inc.id)}
                          className="text-xs py-1 h-auto"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-success" />
                          {t('incidents.resolve')}
                        </Button>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      {!isLoading && !loadError && <Pagination page={page} pages={pages} onChange={setPage} />}

      {/* Modal */}
      <Modal isOpen={isModalOpen} dirty={incidentDirty} onClose={() => setIsModalOpen(false)} title={t('incidents.reportIncident')}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Select
            label={t('incidents.table.equipment')}
            value={form.equipment_id}
            onChange={(e) => setForm({ ...form, equipment_id: e.target.value })}
            options={equipmentList.map((eq) => ({
              value: String(eq.id),
              label: `${eq.code} - ${eq.name}`,
            }))}
            placeholder={t('incidents.selectEquipment')}
            required
          />
          <Select
            label={t('incidents.table.severity')}
            value={form.urgency}
            onChange={(e) => setForm({ ...form, urgency: e.target.value as Urgency })}
            options={[
              { value: 'LOW', label: t('incidents.urgency.LOW') },
              { value: 'MEDIUM', label: t('incidents.urgency.MEDIUM') },
              { value: 'HIGH', label: t('incidents.urgency.HIGH') },
              { value: 'CRITICAL', label: t('incidents.urgency.CRITICAL') },
            ]}
          />
          <Input
            label={t('incidents.table.description')}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder={t('incidents.descriptionPlaceholder')}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setIsModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" isLoading={busy}>
              {t('incidents.reportIncident')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
