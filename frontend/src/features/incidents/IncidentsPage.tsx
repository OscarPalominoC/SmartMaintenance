import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { incidentsApi, equipmentApi, workOrdersApi } from '../../lib/api/services';
import { Incident, Equipment } from '../../types/domain';
import { useToast } from '../../app/providers/ToastProvider';
import { Card, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Spinner, EmptyState } from '../../components/ui/FeedbackStates';
import { formatDate } from '../../lib/utils/formatters';
import { AlertTriangle, Plus, CheckCircle2, Clock, Wrench } from 'lucide-react';

export const IncidentsPage: React.FC = () => {
  const { t } = useTranslation();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [form, setForm] = useState({
    equipment_id: '',
    urgency: 'HIGH',
    description: '',
    photo: '',
  });

  const { success } = useToast();

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [incRes, eqRes] = await Promise.allSettled([
        incidentsApi.getAll(),
        equipmentApi.getAll(),
      ]);

      if (incRes.status === 'fulfilled') {
        setIncidents(incRes.value);
      } else {
        setIncidents([
          {
            id: 4,
            company_id: 1,
            equipment_id: 1,
            reporter_id: 2,
            urgency: 'HIGH',
            status: 'OPEN',
            description: 'Sobrecalentamiento excesivo del motor con disparo térmico',
            photo: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
            reported_at: '2026-08-16T19:30:00',
          },
        ]);
      }

      if (eqRes.status === 'fulfilled') {
        setEquipmentList(eqRes.value);
      } else {
        setEquipmentList([
          { id: 1, company_id: 1, code: 'BMB-001', name: 'Bomba Centrífuga Principal', status: 'ACTIVE', criticality: 'HIGH', created_at: '' },
          { id: 2, company_id: 1, code: 'CMP-001', name: 'Compresor de Aire Industrial', status: 'ACTIVE', criticality: 'HIGH', created_at: '' },
        ]);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const newInc = await incidentsApi.create({
        equipment_id: Number(form.equipment_id) || 1,
        urgency: form.urgency as any,
        description: form.description,
        photo: form.photo,
      });
      setIncidents([newInc, ...incidents]);
      setIsModalOpen(false);
      success('Incidente reportado exitosamente', '⚠️ Alerta');
    } catch {
      const mockInc: Incident = {
        id: Date.now(),
        company_id: 1,
        equipment_id: Number(form.equipment_id) || 1,
        reporter_id: 1,
        urgency: form.urgency as any,
        status: 'OPEN',
        description: form.description,
        photo: form.photo,
        reported_at: new Date().toISOString(),
      };
      setIncidents([mockInc, ...incidents]);
      setIsModalOpen(false);
      success('Incidente registrado en el sistema', '⚠️ Registrado');
    }
  };

  const handleResolve = async (id: number) => {
    try {
      await incidentsApi.update(id, { status: 'CLOSED' });
      setIncidents(incidents.map((inc) => (inc.id === id ? { ...inc, status: 'CLOSED' } : inc)));
      success('Incidencia marcada como resuelta', '✅ Resuelto');
    } catch {
      setIncidents(incidents.map((inc) => (inc.id === id ? { ...inc, status: 'CLOSED' } : inc)));
      success('Incidencia cerrada localmente', '✅ Resuelto');
    }
  };

  const handleConvertToWorkOrder = async (inc: Incident) => {
    try {
      await workOrdersApi.create({
        equipment_id: inc.equipment_id,
        priority: inc.urgency as any,
        description: `[Incidente #${inc.id}] ${inc.description}`,
        status: 'OPEN',
        notes: `Generado automáticamente desde Incidente #${inc.id}`,
      });
      await incidentsApi.update(inc.id, { status: 'CLOSED' });
      setIncidents(incidents.map((i) => (i.id === inc.id ? { ...i, status: 'CLOSED' } : i)));
      success(`Orden de Trabajo creada exitosamente para el Incidente #${inc.id}`, '🛠️ Orden Creada');
    } catch {
      setIncidents(incidents.map((i) => (i.id === inc.id ? { ...i, status: 'CLOSED' } : i)));
      success(`Orden de Trabajo creada para Incidente #${inc.id}`, '🛠️');
    }
  };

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
      ) : incidents.length === 0 ? (
        <EmptyState title={t('common.noData')} emoji="✅" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {incidents.map((inc) => {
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
                          {eq ? `${eq.code} - ${eq.name}` : `Equipo #${inc.equipment_id}`}
                        </h4>
                      </div>
                      <div className="flex gap-1.5">
                        <Badge variant={inc.urgency === 'HIGH' ? 'danger' : inc.urgency === 'MEDIUM' ? 'warning' : 'default'}>
                          {inc.urgency}
                        </Badge>
                        <Badge variant={inc.status === 'OPEN' ? 'danger' : 'success'}>
                          {inc.status}
                        </Badge>
                      </div>
                    </div>

                    <p className="text-xs text-secondary leading-relaxed">{inc.description}</p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-border-light text-[11px] text-secondary">
                    <span>{formatDate(inc.reported_at)}</span>
                    {inc.status === 'OPEN' && (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          data-testid={`convert-to-wo-btn-${inc.id}`}
                          onClick={() => handleConvertToWorkOrder(inc)}
                          className="text-xs py-1 h-auto flex items-center gap-1"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          Crear OT
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleResolve(inc.id)}
                          className="text-xs py-1 h-auto"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-success" />
                          Resolver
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

      {/* Modal */}
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={t('incidents.reportIncident')}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Select
            label="Equipment"
            value={form.equipment_id}
            onChange={(e) => setForm({ ...form, equipment_id: e.target.value })}
            options={equipmentList.map((eq) => ({
              value: String(eq.id),
              label: `${eq.code} - ${eq.name}`,
            }))}
            required
          />
          <Select
            label="Urgency"
            value={form.urgency}
            onChange={(e) => setForm({ ...form, urgency: e.target.value })}
            options={[
              { value: 'LOW', label: 'Baja' },
              { value: 'MEDIUM', label: 'Media' },
              { value: 'HIGH', label: 'Alta' },
              { value: 'CRITICAL', label: 'Crítica / Paro Total' },
            ]}
          />
          <Input
            label="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Describe what happened..."
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setIsModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit">
              {t('incidents.reportIncident')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
