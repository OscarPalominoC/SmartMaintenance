import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { workOrdersApi, equipmentApi, usersApi } from '../../lib/api/services';
import { WorkOrder, Equipment, User, Priority, WorkOrderStatus } from '../../types/domain';
import { Filter, Download, Plus, Eye, Edit, Archive, ChevronLeft, ChevronRight } from 'lucide-react';
import { Spinner } from '../../components/ui/FeedbackStates';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';

const priorityColors: Record<string, string> = {
  CRITICAL: 'bg-red-100 text-red-900',
  Critical: 'bg-red-100 text-red-900',
  HIGH:     'bg-orange-100 text-orange-900',
  High:     'bg-orange-100 text-orange-900',
  MEDIUM:   'bg-surface-container-high text-on-surface',
  Medium:   'bg-surface-container-high text-on-surface',
  LOW:      'bg-gray-100 text-gray-700',
  Low:      'bg-gray-100 text-gray-700',
};

const statusColors: Record<string, string> = {
  IN_PROGRESS: 'bg-green-100 text-green-800',
  'In Progress': 'bg-green-100 text-green-800',
  ASSIGNED: 'bg-yellow-100 text-yellow-800',
  Assigned: 'bg-yellow-100 text-yellow-800',
  OPEN: 'bg-blue-100 text-blue-800',
  Open: 'bg-blue-100 text-blue-800',
  Pending: 'bg-blue-100 text-blue-800',
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  Completed: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-gray-100 text-gray-600',
  Cancelled: 'bg-gray-100 text-gray-600',
};

export const WorkOrdersPage: React.FC = () => {
  const { t } = useTranslation();
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [technicians, setTechnicians] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      try {
        const [woRes, eqRes, techRes] = await Promise.allSettled([
          workOrdersApi.getAll(),
          equipmentApi.getAll(),
          usersApi.getAll(),
        ]);

        if (woRes.status === 'fulfilled' && woRes.value.length > 0) {
          setWorkOrders(woRes.value);
        } else {
          setWorkOrders([
            { id: 1, company_id: 1, equipment_id: 1, technician_id: 4, priority: 'HIGH', status: 'IN_PROGRESS', description: 'Reemplazo preventivo de filtros y verificación de ejes', created_at: '', scheduled_date: '2026-08-20' },
            { id: 2, company_id: 1, equipment_id: 2, technician_id: 4, priority: 'CRITICAL', status: 'ASSIGNED', description: 'Sobrecalentamiento excesivo de motor y vibración', created_at: '', scheduled_date: '2026-08-18' },
            { id: 3, company_id: 1, equipment_id: 3, priority: 'HIGH', status: 'OPEN', description: 'Fuga de refrigerante detectada en torre', created_at: '', scheduled_date: '2026-08-19' },
          ]);
        }

        if (eqRes.status === 'fulfilled') setEquipmentList(eqRes.value);
        if (techRes.status === 'fulfilled') setTechnicians(techRes.value);
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, []);

  const filtered = workOrders.filter((wo) => {
    if (statusFilter && wo.status !== statusFilter) return false;
    if (priorityFilter && wo.priority !== priorityFilter) return false;
    return true;
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [selectedWo, setSelectedWo] = useState<WorkOrder | null>(null);
  const [woForm, setWoForm] = useState({
    equipment_id: '',
    technician_id: '',
    priority: 'MEDIUM' as Priority,
    status: 'OPEN' as WorkOrderStatus,
    description: '',
    scheduled_date: '',
  });

  const openCreateModal = () => {
    setModalMode('create');
    setSelectedWo(null);
    setWoForm({
      equipment_id: equipmentList[0]?.id ? String(equipmentList[0].id) : '',
      technician_id: technicians[0]?.id ? String(technicians[0].id) : '',
      priority: 'MEDIUM',
      status: 'OPEN',
      description: '',
      scheduled_date: new Date().toISOString().split('T')[0],
    });
    setIsModalOpen(true);
  };

  const openViewModal = (wo: WorkOrder) => {
    setModalMode('view');
    setSelectedWo(wo);
    setIsModalOpen(true);
  };

  const openEditModal = (wo: WorkOrder) => {
    setModalMode('edit');
    setSelectedWo(wo);
    setWoForm({
      equipment_id: String(wo.equipment_id),
      technician_id: wo.technician_id ? String(wo.technician_id) : '',
      priority: wo.priority as Priority,
      status: wo.status as WorkOrderStatus,
      description: wo.description || '',
      scheduled_date: wo.scheduled_date || '',
    });
    setIsModalOpen(true);
  };

  const handleSaveWorkOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      equipment_id: parseInt(woForm.equipment_id),
      technician_id: woForm.technician_id ? parseInt(woForm.technician_id) : undefined,
      priority: woForm.priority,
      status: woForm.status,
      description: woForm.description,
      scheduled_date: woForm.scheduled_date,
    };

    if (modalMode === 'create') {
      try {
        const fresh = await workOrdersApi.create(payload);
        setWorkOrders([fresh, ...workOrders]);
      } catch {
        const mock: WorkOrder = {
          id: Date.now(),
          company_id: 1,
          ...payload,
          created_at: new Date().toISOString(),
        };
        setWorkOrders([mock, ...workOrders]);
      }
    } else if (modalMode === 'edit' && selectedWo) {
      try {
        const updated = await workOrdersApi.update(selectedWo.id, payload);
        setWorkOrders(workOrders.map((w) => w.id === selectedWo.id ? updated : w));
      } catch {
        setWorkOrders(workOrders.map((w) => w.id === selectedWo.id ? { ...w, ...payload } : w));
      }
    }
    setIsModalOpen(false);
  };

  const handleToggleArchive = async (wo: WorkOrder) => {
    const nextStatus: WorkOrderStatus = wo.status === 'CANCELLED' ? 'OPEN' : 'CANCELLED';
    try {
      const updated = await workOrdersApi.update(wo.id, { status: nextStatus });
      setWorkOrders(workOrders.map((w) => w.id === wo.id ? updated : w));
    } catch {
      setWorkOrders(workOrders.map((w) => w.id === wo.id ? { ...w, status: nextStatus } : w));
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* ─── Page Header (exact from screen) ─── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-white">{t('workOrders.title')}</h1>
          <p className="text-xs text-on-surface-variant mt-1">{t('workOrders.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button className="flex-1 sm:flex-none border border-border-light text-on-surface bg-white dark:bg-card-dark py-2 px-4 rounded-lg text-xs font-semibold hover:bg-surface-container-low transition-colors flex items-center justify-center gap-2 shadow-sm cursor-pointer">
            <Filter className="w-4 h-4" />
            {t('workOrders.filter')}
          </button>
          <button className="flex-1 sm:flex-none border border-border-light text-on-surface bg-white dark:bg-card-dark py-2 px-4 rounded-lg text-xs font-semibold hover:bg-surface-container-low transition-colors flex items-center justify-center gap-2 shadow-sm cursor-pointer">
            <Download className="w-4 h-4" />
            {t('workOrders.export')}
          </button>
          <button
            onClick={openCreateModal}
            className="flex-1 sm:flex-none bg-primary-container text-white py-2 px-4 rounded-lg text-xs font-semibold hover:bg-primary-dark transition-colors flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t('workOrders.new')}
          </button>
        </div>
      </div>

      {/* ─── Table Container (exact from screen) ─── */}
      <div className="bg-white dark:bg-card-dark rounded-xl border border-border-light dark:border-border-dark shadow-soft overflow-hidden">
        {/* Filters Bar */}
        <div className="p-4 border-b border-border-light flex flex-wrap gap-4 items-center bg-bg-light dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">{t('workOrders.filters.statusLabel')}</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border-border-light rounded-md py-1 pl-2 pr-8 text-xs focus:ring-primary-container focus:border-primary-container cursor-pointer"
            >
              <option value="">{t('workOrders.filters.allStatuses')}</option>
              <option value="Open">{t('workOrders.filters.open')}</option>
              <option value="In Progress">{t('workOrders.filters.inProgress')}</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">{t('workOrders.filters.priorityLabel')}</span>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="border-border-light rounded-md py-1 pl-2 pr-8 text-xs focus:ring-primary-container focus:border-primary-container cursor-pointer"
            >
              <option value="">{t('workOrders.filters.allPriorities')}</option>
              <option value="High">{t('workOrders.filters.high')}</option>
              <option value="Critical">{t('workOrders.filters.critical')}</option>
            </select>
          </div>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-bg-light dark:bg-slate-900 border-b border-border-light">
                <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.orderId')}</th>
                <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.equipment')}</th>
                <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider min-w-[200px]">{t('workOrders.table.description')}</th>
                <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.assignedTech')}</th>
                <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.priority')}</th>
                <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.status')}</th>
                <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.dueDate')}</th>
                <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-light">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center">
                    <Spinner size="md" />
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-on-surface-variant text-xs">
                    {t('common.noData')}
                  </td>
                </tr>
              ) : (
                filtered.map((wo) => {
                  const eq = equipmentList.find((e) => e.id === wo.equipment_id);
                  const tech = technicians.find((u) => u.id === wo.technician_id);
                  return (
                    <tr key={wo.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors group">
                      <td className="py-3 px-4 text-xs font-semibold text-primary-dark whitespace-nowrap">
                        WO-{String(wo.id).padStart(4, '0')}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-semibold text-on-surface dark:text-white">
                          {eq ? eq.name : `Equipo #${wo.equipment_id}`}
                        </div>
                        <div className="text-[11px] text-on-surface-variant">
                          {eq ? eq.location || eq.code : `ID: ${wo.equipment_id}`}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-on-surface-variant truncate max-w-[250px]">{wo.description}</td>
                      <td className={`py-3 px-4 text-xs whitespace-nowrap ${tech ? 'text-on-surface' : 'text-outline italic'}`}>
                        {tech ? `${tech.first_name} ${tech.last_name || ''}`.trim() : t('workOrders.unassigned')}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${priorityColors[wo.priority] ?? 'bg-gray-100 text-gray-700'}`}>
                          {wo.priority}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${statusColors[wo.status] ?? 'bg-gray-100 text-gray-700'}`}>
                          {wo.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap text-on-surface">
                        {wo.scheduled_date || 'Sin programar'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openViewModal(wo)}
                            className="text-outline hover:text-primary transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                            title={t('common.viewDetails')}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openEditModal(wo)}
                            className="text-outline hover:text-primary transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                            title={t('common.edit')}
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleArchive(wo)}
                            className={`text-outline transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer ${wo.status === 'CANCELLED' ? 'hover:text-success' : 'hover:text-danger'}`}
                            title={wo.status === 'CANCELLED' ? 'Reabrir' : 'Cancelar'}
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination (exact from screen) */}
        <div className="p-4 border-t border-border-light flex items-center justify-between bg-white dark:bg-card-dark">
          <span className="text-xs text-on-surface-variant">{t('workOrders.pagination.showing')}</span>
          <div className="flex items-center gap-2">
            <button className="p-1 border border-border-light rounded hover:bg-surface-container-low text-on-surface-variant disabled:opacity-50 cursor-pointer">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button className="p-1 border border-border-light rounded hover:bg-surface-container-low text-on-surface-variant cursor-pointer">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Work Order CRUD Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={
          modalMode === 'view'
            ? 'Detalles de Orden de Trabajo'
            : modalMode === 'edit'
            ? 'Editar Orden de Trabajo'
            : 'Crear Nueva Orden de Trabajo'
        }
      >
        {modalMode === 'view' && selectedWo ? (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className={`px-2 py-1 rounded text-xs font-bold ${statusColors[selectedWo.status]}`}>
                {selectedWo.status}
              </span>
              <span className="text-xs text-secondary font-mono">WO-{String(selectedWo.id).padStart(4, '0')}</span>
            </div>
            <div>
              <h4 className="text-[11px] font-bold text-secondary uppercase">Equipo Relacionado</h4>
              <p className="text-xs font-semibold text-on-surface dark:text-white">
                {equipmentList.find((e) => e.id === selectedWo.equipment_id)?.name || `Equipo #${selectedWo.equipment_id}`}
              </p>
            </div>
            <div>
              <h4 className="text-[11px] font-bold text-secondary uppercase">Técnico Asignado</h4>
              <p className="text-xs font-semibold text-on-surface dark:text-white">
                {technicians.find((u) => u.id === selectedWo.technician_id)
                  ? `${technicians.find((u) => u.id === selectedWo.technician_id)?.first_name} ${technicians.find((u) => u.id === selectedWo.technician_id)?.last_name || ''}`.trim()
                  : 'Sin asignar'}
              </p>
            </div>
            <div>
              <h4 className="text-[11px] font-bold text-secondary uppercase">Descripción y Alcance</h4>
              <div className="p-3 bg-surface-container-low rounded-lg text-xs text-on-surface-variant leading-relaxed">
                {selectedWo.description}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs border-t border-border-light pt-3">
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">Prioridad</span>
                <span className="font-semibold">{selectedWo.priority}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">Fecha Programada</span>
                <span className="font-semibold">{selectedWo.scheduled_date || 'Sin programar'}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <Button variant="outline" onClick={() => setIsModalOpen(false)}>
                Cerrar
              </Button>
              <Button variant="primary" onClick={() => openEditModal(selectedWo)}>
                Editar Orden
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveWorkOrder} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Equipo *"
                required
                value={woForm.equipment_id}
                onChange={(e) => setWoForm({ ...woForm, equipment_id: e.target.value })}
                options={equipmentList.map((eq) => ({ value: eq.id, label: `${eq.code} - ${eq.name}` }))}
                placeholder="Seleccionar equipo..."
              />
              <Select
                label="Técnico de Mantenimiento"
                value={woForm.technician_id}
                onChange={(e) => setWoForm({ ...woForm, technician_id: e.target.value })}
                options={technicians.map((t) => ({ value: t.id, label: `${t.first_name} ${t.last_name || ''}` }))}
                placeholder="Seleccionar técnico..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Prioridad</label>
                <select
                  value={woForm.priority}
                  onChange={(e) => setWoForm({ ...woForm, priority: e.target.value as Priority })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="LOW">BAJA</option>
                  <option value="MEDIUM">MEDIA</option>
                  <option value="HIGH">ALTA</option>
                  <option value="CRITICAL">CRÍTICA</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Estado</label>
                <select
                  value={woForm.status}
                  onChange={(e) => setWoForm({ ...woForm, status: e.target.value as WorkOrderStatus })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="OPEN">ABIERTO</option>
                  <option value="ASSIGNED">ASIGNADO</option>
                  <option value="IN_PROGRESS">EN PROGRESO</option>
                  <option value="COMPLETED">COMPLETADO</option>
                  <option value="CANCELLED">CANCELADO</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">Fecha Programada *</label>
              <input
                type="date"
                required
                value={woForm.scheduled_date}
                onChange={(e) => setWoForm({ ...woForm, scheduled_date: e.target.value })}
                className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">Descripción y Alcance *</label>
              <textarea
                required
                value={woForm.description}
                onChange={(e) => setWoForm({ ...woForm, description: e.target.value })}
                placeholder="Inspección detallada de rodamientos..."
                rows={3}
                className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" type="button" onClick={() => setIsModalOpen(false)}>
                Cancelar
              </Button>
              <Button variant="primary" type="submit">
                {modalMode === 'edit' ? 'Guardar Cambios' : 'Crear Orden'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
