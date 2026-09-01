import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { workOrdersApi, equipmentApi, usersApi, maintenanceApi } from '../../lib/api/services';
import {
  WorkOrder,
  Equipment,
  User,
  Priority,
  WorkOrderStatus,
  MaintenanceType,
  WorkOrderActivity,
  WorkOrderEvidence,
  WorkOrderSignature,
  SignatureType,
} from '../../types/domain';
import {
  Filter,
  Download,
  Plus,
  Eye,
  Edit,
  Archive,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  Camera,
  PenTool,
  CheckCircle2,
  Circle,
  FileText,
  Trash2,
  Kanban,
  List,
  RefreshCw,
} from 'lucide-react';
import { Spinner } from '../../components/ui/FeedbackStates';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { SignaturePad } from '../../components/forms/SignaturePad';
import { usePermissions } from '../../lib/auth/usePermissions';
import { CameraEvidenceCapture } from './components/CameraEvidenceCapture';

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

const isMaintenanceTechnician = (user: User): boolean => {
  if (!user.active || user.is_owner) return false;
  if (user.roles && user.roles.length > 0) {
    return user.roles.some((r) =>
      ['FIELD_TECHNICIAN', 'TECH', 'WORKSHOP_MANAGER', 'SUPERVISOR'].includes(r.code) ||
      r.code.toUpperCase().includes('TECH') ||
      r.name.toLowerCase().includes('técnico') ||
      r.name.toLowerCase().includes('tecnico') ||
      r.name.toLowerCase().includes('mantenimiento')
    );
  }
  return !user.is_owner;
};

export const WorkOrdersPage: React.FC = () => {
  const { t } = useTranslation();
  const { canWrite, canDelete, canApprove } = usePermissions();

  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [technicians, setTechnicians] = useState<User[]>([]);
  const [maintTypes, setMaintTypes] = useState<MaintenanceType[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  // Modal & Tab States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [selectedWo, setSelectedWo] = useState<WorkOrder | null>(null);
  const [viewTab, setViewTab] = useState<'details' | 'activities' | 'evidences' | 'signatures'>('details');

  // Checklist / Activities
  const [activities, setActivities] = useState<WorkOrderActivity[]>([]);
  const [newActivityDesc, setNewActivityDesc] = useState('');

  // Evidences
  const [evidences, setEvidences] = useState<WorkOrderEvidence[]>([]);
  const [newEvidenceUrl, setNewEvidenceUrl] = useState('');
  const [newEvidenceDesc, setNewEvidenceDesc] = useState('');

  // Signatures
  const [signatures, setSignatures] = useState<WorkOrderSignature[]>([]);
  const [isSigning, setIsSigning] = useState(false);
  const [signRole, setSignRole] = useState<SignatureType>('TECHNICIAN');

  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');

  // Reschedule state (HU-019)
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<WorkOrder | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTechId, setRescheduleTechId] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');

  const [woForm, setWoForm] = useState({
    equipment_id: '',
    maintenance_type_id: '',
    technician_id: '',
    priority: 'MEDIUM' as Priority,
    status: 'OPEN' as WorkOrderStatus,
    description: '',
    notes: '',
    estimated_hours: '',
    scheduled_date: '',
  });

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      try {
        const [woRes, eqRes, techRes, mtRes] = await Promise.allSettled([
          workOrdersApi.getAll(),
          equipmentApi.getAll(),
          usersApi.getAll(),
          maintenanceApi.getTypes(),
        ]);

        if (woRes.status === 'fulfilled' && woRes.value.length > 0) {
          setWorkOrders(woRes.value);
        } else {
          setWorkOrders([
            { id: 1, company_id: 1, equipment_id: 1, maintenance_type_id: 1, technician_id: 4, priority: 'HIGH', status: 'IN_PROGRESS', description: 'Reemplazo preventivo de filtros y verificación de ejes', notes: 'Revisión periódica requerida', created_at: '', scheduled_date: '2026-08-20' },
            { id: 2, company_id: 1, equipment_id: 2, maintenance_type_id: 2, technician_id: 4, priority: 'CRITICAL', status: 'ASSIGNED', description: 'Sobrecalentamiento excesivo de motor y vibración', notes: 'Posible daño en devanados', created_at: '', scheduled_date: '2026-08-18' },
            { id: 3, company_id: 1, equipment_id: 3, maintenance_type_id: 1, priority: 'HIGH', status: 'OPEN', description: 'Fuga de refrigerante detectada en torre', notes: 'Verificar sellos mecánicos', created_at: '', scheduled_date: '2026-08-19' },
          ]);
        }

        if (eqRes.status === 'fulfilled' && eqRes.value.length > 0) {
          setEquipmentList(eqRes.value);
        } else {
          setEquipmentList([
            { id: 1, code: 'MAC-001', name: 'Haas VF-2SS', status: 'ACTIVE', criticality: 'HIGH', company_id: 1, created_at: '' },
            { id: 2, code: 'CNV-102', name: 'Banda Transportadora Principal C2', status: 'MAINTENANCE', criticality: 'HIGH', company_id: 1, created_at: '' },
            { id: 3, code: 'HVAC-01', name: 'Torre de Enfriamiento Central', status: 'ACTIVE', criticality: 'MEDIUM', company_id: 1, created_at: '' },
          ]);
        }

        const allUsers: User[] = (techRes.status === 'fulfilled' && techRes.value.length > 0)
          ? techRes.value
          : [
            { id: 1, first_name: 'Carlos', last_name: 'Gómez', email: 'carlos.gomez@indmetal.com', is_owner: true, active: true, company_id: 1, created_at: '', last_login: null, roles: [{ id: 1, company_id: 1, code: 'OWNER', name: 'Propietario', system: true, active: true }] },
            { id: 2, first_name: 'Roberto', last_name: 'Sánchez', email: 'jefe.taller@indmetal.com', is_owner: false, active: true, company_id: 1, created_at: '', last_login: null, roles: [{ id: 3, company_id: 1, code: 'WORKSHOP_MANAGER', name: 'Jefe de Taller / Mantenimiento', system: true, active: true }] },
            { id: 3, first_name: 'Diana', last_name: 'Restrepo', email: 'supervisor@indmetal.com', is_owner: false, active: true, company_id: 1, created_at: '', last_login: null, roles: [{ id: 4, company_id: 1, code: 'SUPERVISOR', name: 'Supervisor de Planta', system: true, active: true }] },
            { id: 4, first_name: 'Mateo', last_name: 'Hernández', email: 'tecnico1@indmetal.com', is_owner: false, active: true, company_id: 1, created_at: '', last_login: null, roles: [{ id: 5, company_id: 1, code: 'FIELD_TECHNICIAN', name: 'Técnico de Mantenimiento', system: true, active: true }] },
            { id: 5, first_name: 'Juan', last_name: 'Pérez', email: 'operario1@indmetal.com', is_owner: false, active: true, company_id: 1, created_at: '', last_login: null, roles: [{ id: 6, company_id: 1, code: 'OPERATOR', name: 'Operario de Maquinaria', system: true, active: true }] },
          ];

        setUsersList(allUsers);
        const onlyTechs = allUsers.filter(isMaintenanceTechnician);
        setTechnicians(onlyTechs.length > 0 ? onlyTechs : allUsers);

        if (mtRes.status === 'fulfilled' && mtRes.value.length > 0) {
          setMaintTypes(mtRes.value);
        } else {
          setMaintTypes([
            { id: 1, code: 'PREV', name: 'Mantenimiento Preventivo' },
            { id: 2, code: 'CORR', name: 'Mantenimiento Correctivo' },
            { id: 3, code: 'PRED', name: 'Mantenimiento Predictivo' },
          ]);
        }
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

  const openCreateModal = () => {
    setModalMode('create');
    setSelectedWo(null);
    setWoForm({
      equipment_id: equipmentList[0]?.id ? String(equipmentList[0].id) : '',
      maintenance_type_id: maintTypes[0]?.id ? String(maintTypes[0].id) : '',
      technician_id: '',
      priority: 'MEDIUM',
      status: 'OPEN',
      description: '',
      notes: '',
      estimated_hours: '',
      scheduled_date: new Date().toISOString().split('T')[0],
    });
    setIsModalOpen(true);
  };

  const openViewModal = async (wo: WorkOrder) => {
    setModalMode('view');
    setSelectedWo(wo);
    setViewTab('details');
    setIsModalOpen(true);
    setIsSigning(false);

    // Fetch related activities, evidences and signatures
    try {
      const [acts, evs, sigs] = await Promise.allSettled([
        workOrdersApi.getActivities(wo.id),
        workOrdersApi.getEvidences(wo.id),
        workOrdersApi.getSignatures(wo.id),
      ]);
      if (acts.status === 'fulfilled') setActivities(acts.value);
      else setActivities([
        { id: 1, order_id: wo.id, description: 'Inspeccionar conexiones eléctricas y térmicas', completed: true, date: '2026-08-20' },
        { id: 2, order_id: wo.id, description: 'Limpiar filtros de admisión y sustituir junta tórica', completed: false, date: null },
      ]);

      if (evs.status === 'fulfilled') setEvidences(evs.value);
      else setEvidences([
        { id: 1, order_id: wo.id, user_id: 1, file_path: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80', description: 'Estado inicial del rotor', uploaded_at: '2026-08-20' },
      ]);

      if (sigs.status === 'fulfilled') setSignatures(sigs.value);
      else setSignatures([]);
    } catch {
      // Fallback defaults
    }
  };

  const openEditModal = (wo: WorkOrder) => {
    setModalMode('edit');
    setSelectedWo(wo);
    setWoForm({
      equipment_id: String(wo.equipment_id),
      maintenance_type_id: wo.maintenance_type_id ? String(wo.maintenance_type_id) : '',
      technician_id: wo.technician_id != null ? String(wo.technician_id) : '',
      priority: wo.priority as Priority,
      status: wo.status as WorkOrderStatus,
      description: wo.description || '',
      notes: wo.notes || '',
      estimated_hours: wo.estimated_hours ? String(wo.estimated_hours) : '',
      scheduled_date: wo.scheduled_date ? String(wo.scheduled_date).split('T')[0] : '',
    });
    setIsModalOpen(true);
  };

  const handleSaveWorkOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      equipment_id: parseInt(woForm.equipment_id),
      maintenance_type_id: woForm.maintenance_type_id ? parseInt(woForm.maintenance_type_id) : null,
      technician_id: woForm.technician_id ? parseInt(woForm.technician_id) : null,
      priority: woForm.priority,
      status: woForm.status,
      description: woForm.description,
      notes: woForm.notes,
      estimated_hours: woForm.estimated_hours ? parseFloat(woForm.estimated_hours) : null,
      scheduled_date: woForm.scheduled_date ? new Date(woForm.scheduled_date).toISOString() : null,
    };

    if (modalMode === 'create') {
      try {
        const fresh = await workOrdersApi.create(payload as any);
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
        const updated = await workOrdersApi.update(selectedWo.id, payload as any);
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

  // Activity handlers
  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWo || !newActivityDesc.trim()) return;
    try {
      const fresh = await workOrdersApi.addActivity(selectedWo.id, { description: newActivityDesc.trim() });
      setActivities([...activities, fresh]);
      setNewActivityDesc('');
    } catch {
      setActivities([...activities, { id: Date.now(), order_id: selectedWo.id, description: newActivityDesc.trim(), completed: false, date: null }]);
      setNewActivityDesc('');
    }
  };

  const handleToggleActivity = async (act: WorkOrderActivity) => {
    if (!selectedWo) return;
    const nextVal = !act.completed;
    try {
      await workOrdersApi.updateActivity(selectedWo.id, act.id, { completed: nextVal });
      setActivities(activities.map((a) => a.id === act.id ? { ...a, completed: nextVal } : a));
    } catch {
      setActivities(activities.map((a) => a.id === act.id ? { ...a, completed: nextVal } : a));
    }
  };

  // Capture Evidence via Camera / Gallery with Auto-compression
  const [isUploadingEvidence, setIsUploadingEvidence] = useState(false);
  const handleCaptureEvidence = async (evidence: { dataUrl: string; description: string; stage: string }) => {
    if (!selectedWo) return;
    try {
      setIsUploadingEvidence(true);
      const fresh = await workOrdersApi.uploadEvidence(selectedWo.id, {
        file_path: evidence.dataUrl,
        description: evidence.description,
      });
      setEvidences((prev) => [...prev, fresh]);
    } catch {
      setEvidences((prev) => [
        ...prev,
        {
          id: Date.now(),
          order_id: selectedWo.id,
          user_id: 1,
          file_path: evidence.dataUrl,
          description: evidence.description,
          uploaded_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsUploadingEvidence(false);
    }
  };

  // Evidence handlers (URL manual)
  const handleAddEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWo || !newEvidenceUrl.trim()) return;
    try {
      const fresh = await workOrdersApi.uploadEvidence(selectedWo.id, {
        file_path: newEvidenceUrl.trim(),
        description: newEvidenceDesc.trim() || undefined,
      });
      setEvidences([...evidences, fresh]);
      setNewEvidenceUrl('');
      setNewEvidenceDesc('');
    } catch {
      setEvidences([...evidences, {
        id: Date.now(),
        order_id: selectedWo.id,
        user_id: 1,
        file_path: newEvidenceUrl.trim(),
        description: newEvidenceDesc.trim(),
        uploaded_at: new Date().toISOString(),
      }]);
      setNewEvidenceUrl('');
      setNewEvidenceDesc('');
    }
  };

  // Signature handlers
  const handleSaveSignature = async (sigBase64: string) => {
    if (!selectedWo) return;
    try {
      const fresh = await workOrdersApi.addSignature(selectedWo.id, {
        type: signRole,
        signature: sigBase64,
      });
      setSignatures([...signatures, fresh]);
      setIsSigning(false);
    } catch {
      setSignatures([...signatures, {
        id: Date.now(),
        order_id: selectedWo.id,
        user_id: 1,
        type: signRole,
        signature: sigBase64,
        signed_at: new Date().toISOString(),
      }]);
      setIsSigning(false);
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* ─── Page Header ─── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-white">{t('workOrders.title')}</h1>
          <p className="text-xs text-on-surface-variant mt-1">{t('workOrders.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* View Mode Toggle (List vs Kanban) */}
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setViewMode('list')}
              data-testid="view-list-btn"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              {t('workshop.listView')}
            </button>
            <button
              onClick={() => setViewMode('kanban')}
              data-testid="view-kanban-btn"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                viewMode === 'kanban'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              {t('workshop.kanbanView')}
            </button>
          </div>

          <button className="flex-1 sm:flex-none border border-border-light text-on-surface bg-white dark:bg-card-dark py-2 px-3 rounded-xl text-xs font-semibold hover:bg-surface-container-low transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer">
            <Download className="w-3.5 h-3.5" />
            {t('workOrders.export')}
          </button>
          {canWrite('WORK_ORDERS') && (
            <button
              data-testid="create-wo-btn"
              onClick={openCreateModal}
              className="flex-1 sm:flex-none bg-blue-600 hover:bg-blue-500 text-white py-2 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {t('workOrders.new')}
            </button>
          )}
        </div>
      </div>

      {/* ─── List View / Table Container ─── */}
      {viewMode === 'list' ? (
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
                <option value="OPEN">{t('workOrders.filters.open')}</option>
                <option value="ASSIGNED">Asignada</option>
                <option value="IN_PROGRESS">{t('workOrders.filters.inProgress')}</option>
                <option value="IN_REVIEW">En Revisión</option>
                <option value="COMPLETED">Completada</option>
                <option value="CANCELLED">Cancelada</option>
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
                <option value="LOW">Baja</option>
                <option value="MEDIUM">Media</option>
                <option value="HIGH">{t('workOrders.filters.high')}</option>
                <option value="CRITICAL">{t('workOrders.filters.critical')}</option>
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
                    const tech = technicians.find((u) => u.id === wo.technician_id) || usersList.find((u) => u.id === wo.technician_id);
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
                            {eq?.code || `EQ-${wo.equipment_id}`}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-on-surface dark:text-slate-200">
                          {wo.description || 'Sin descripción'}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          {tech ? `${tech.first_name} ${tech.last_name || ''}`.trim() : <span className="text-slate-400 italic">Sin asignar</span>}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${priorityColors[wo.priority] || priorityColors.Medium}`}>
                            {wo.priority}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusColors[wo.status] || 'bg-slate-100 text-slate-800'}`}>
                            {wo.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                          {wo.scheduled_date ? new Date(wo.scheduled_date).toLocaleDateString() : 'N/A'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => openViewModal(wo)}
                              data-testid="wo-view-btn"
                              className="text-outline hover:text-primary transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                              title={t('common.viewDetails')}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => {
                                setRescheduleTarget(wo);
                                setRescheduleDate(wo.scheduled_date ? wo.scheduled_date.split('T')[0] : '');
                                setRescheduleTechId(wo.technician_id ? String(wo.technician_id) : '');
                                setRescheduleReason(wo.notes || '');
                                setRescheduleModalOpen(true);
                              }}
                              className="text-outline hover:text-blue-600 transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                              title={t('common.reschedule')}
                            >
                              <RefreshCw className="w-4 h-4" />
                            </button>
                            {canWrite('WORK_ORDERS') && (
                              <button
                                onClick={() => openEditModal(wo)}
                                data-testid="wo-edit-btn"
                                className="text-outline hover:text-primary transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                                title={t('common.edit')}
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete('WORK_ORDERS') && (
                              <button
                                onClick={() => handleToggleArchive(wo)}
                                data-testid="wo-archive-btn"
                                className={`text-outline transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer ${wo.status === 'CANCELLED' ? 'hover:text-success' : 'hover:text-danger'}`}
                                title={wo.status === 'CANCELLED' ? 'Reabrir' : 'Cancelar'}
                              >
                                <Archive className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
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
      ) : (
        /* ─── Interactive Kanban Board (HU-018) ─── */
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4" data-testid="kanban-board">
          {[
            { status: 'OPEN', label: 'Pendiente', bg: 'border-blue-200 dark:border-blue-900 bg-blue-50/30 dark:bg-blue-950/10' },
            { status: 'ASSIGNED', label: 'Asignada', bg: 'border-amber-200 dark:border-amber-900 bg-amber-50/30 dark:bg-amber-950/10' },
            { status: 'IN_PROGRESS', label: 'En Ejecución', bg: 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/10' },
            { status: 'IN_REVIEW', label: 'En Revisión', bg: 'border-purple-200 dark:border-purple-900 bg-purple-50/30 dark:bg-purple-950/10' },
            { status: 'COMPLETED', label: 'Completada', bg: 'border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/40' },
          ].map(col => {
            const colOrders = workOrders.filter(w => w.status === col.status);
            return (
              <div key={col.status} className={`rounded-2xl border ${col.bg} p-3 flex flex-col`}>
                <div className="flex items-center justify-between mb-3 px-1">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                    {col.label}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-white dark:bg-slate-800 shadow-xs">
                    {colOrders.length}
                  </span>
                </div>

                <div className="space-y-2.5 flex-1 overflow-y-auto max-h-[600px]">
                  {colOrders.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      Sin órdenes
                    </div>
                  ) : (
                    colOrders.map(wo => {
                      const eq = equipmentList.find(e => e.id === wo.equipment_id);
                      const tech = technicians.find(u => u.id === wo.technician_id) || usersList.find(u => u.id === wo.technician_id);
                      return (
                        <div
                          key={wo.id}
                          className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hover:shadow-md transition space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-blue-600 dark:text-blue-400">WO-{wo.id}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${priorityColors[wo.priority]}`}>
                              {wo.priority}
                            </span>
                          </div>

                          <div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">
                              {eq ? eq.name : `Equipo #${wo.equipment_id}`}
                            </p>
                            <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                              {wo.description || 'Sin descripción'}
                            </p>
                          </div>

                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                            <span className="text-slate-500 font-medium">
                              {tech ? `${tech.first_name} ${tech.last_name || ''}`.trim() : 'Sin asignar'}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => {
                                  setRescheduleTarget(wo);
                                  setRescheduleDate(wo.scheduled_date ? wo.scheduled_date.split('T')[0] : '');
                                  setRescheduleTechId(wo.technician_id ? String(wo.technician_id) : '');
                                  setRescheduleReason(wo.notes || '');
                                  setRescheduleModalOpen(true);
                                }}
                                className="p-1 text-slate-400 hover:text-blue-600 rounded"
                                title="Reprogramar"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => openViewModal(wo)}
                                className="p-1 text-slate-400 hover:text-blue-600 rounded"
                                title="Ver detalles"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Quick State Transition Actions */}
                          <div className="pt-1 flex gap-1">
                            {col.status === 'OPEN' && (
                              <button
                                onClick={async () => {
                                  await workOrdersApi.update(wo.id, { status: 'ASSIGNED' });
                                  setWorkOrders(workOrders.map(w => w.id === wo.id ? { ...w, status: 'ASSIGNED' } : w));
                                }}
                                className="w-full py-1 text-[10px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-700 rounded"
                              >
                                Asignar
                              </button>
                            )}
                            {col.status === 'ASSIGNED' && (
                              <button
                                onClick={async () => {
                                  await workOrdersApi.update(wo.id, { status: 'IN_PROGRESS', start_date: new Date().toISOString() });
                                  setWorkOrders(workOrders.map(w => w.id === wo.id ? { ...w, status: 'IN_PROGRESS' } : w));
                                }}
                                className="w-full py-1 text-[10px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded"
                              >
                                Iniciar
                              </button>
                            )}
                            {col.status === 'IN_PROGRESS' && (
                              <button
                                onClick={async () => {
                                  await workOrdersApi.update(wo.id, { status: 'IN_REVIEW' });
                                  setWorkOrders(workOrders.map(w => w.id === wo.id ? { ...w, status: 'IN_REVIEW' } : w));
                                }}
                                className="w-full py-1 text-[10px] font-semibold bg-purple-50 hover:bg-purple-100 text-purple-700 rounded"
                              >
                                A Revisión
                              </button>
                            )}
                            {col.status === 'IN_REVIEW' && (
                              <button
                                onClick={async () => {
                                  await workOrdersApi.update(wo.id, { status: 'COMPLETED', completion_date: new Date().toISOString() });
                                  setWorkOrders(workOrders.map(w => w.id === wo.id ? { ...w, status: 'COMPLETED' } : w));
                                }}
                                className="w-full py-1 text-[10px] font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded"
                              >
                                Aprobar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Reschedule Work Order Modal (HU-019) */}
      {rescheduleModalOpen && rescheduleTarget && (
        <Modal
          isOpen={rescheduleModalOpen}
          onClose={() => setRescheduleModalOpen(false)}
          title={`Reprogramar Orden WO-${rescheduleTarget.id}`}
        >
          <div className="space-y-4" data-testid="reschedule-modal">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                {t('workshop.newDate')} *
              </label>
              <input
                type="date"
                required
                value={rescheduleDate}
                onChange={e => setRescheduleDate(e.target.value)}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
                data-testid="reschedule-date-input"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Reasignar Técnico
              </label>
              <select
                value={rescheduleTechId}
                onChange={e => setRescheduleTechId(e.target.value)}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
              >
                <option value="">Sin asignar</option>
                {technicians.map(tech => (
                  <option key={tech.id} value={tech.id}>
                    {tech.first_name} {tech.last_name || ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                {t('workshop.reason')}
              </label>
              <textarea
                rows={2}
                value={rescheduleReason}
                onChange={e => setRescheduleReason(e.target.value)}
                placeholder="Indique el motivo del cambio de fecha o técnico..."
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button variant="outline" onClick={() => setRescheduleModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                data-testid="confirm-reschedule-btn"
                onClick={async () => {
                  try {
                    const updated = await workOrdersApi.update(rescheduleTarget.id, {
                      scheduled_date: rescheduleDate ? new Date(rescheduleDate).toISOString() : undefined,
                      technician_id: rescheduleTechId ? parseInt(rescheduleTechId) : undefined,
                      notes: rescheduleReason || rescheduleTarget.notes,
                    });
                    setWorkOrders(workOrders.map(w => w.id === rescheduleTarget.id ? updated : w));
                    setRescheduleModalOpen(false);
                  } catch (err) {
                    console.error('Failed to reschedule', err);
                    setRescheduleModalOpen(false);
                  }
                }}
              >
                Guardar Reprogramación
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Work Order CRUD / Extended Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        dataTestId={
          modalMode === 'view'
            ? 'wo-view-modal'
            : modalMode === 'edit'
            ? 'wo-edit-modal'
            : 'wo-create-modal'
        }
        title={
          modalMode === 'view'
            ? `Orden de Trabajo WO-${String(selectedWo?.id || 0).padStart(4, '0')}`
            : modalMode === 'edit'
            ? 'Editar Orden de Trabajo'
            : 'Crear Nueva Orden de Trabajo'
        }
      >
        {modalMode === 'view' && selectedWo ? (
          <div className="space-y-4">
            {/* Modal Tabs Navigation */}
            <div className="flex border-b border-border-light gap-3 text-xs font-bold">
              <button
                onClick={() => setViewTab('details')}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 cursor-pointer ${
                  viewTab === 'details' ? 'border-primary text-primary' : 'border-transparent text-secondary hover:text-on-surface'
                }`}
              >
                <FileText className="w-4 h-4" />
                Detalles
              </button>
              <button
                data-testid="wo-tab-activities"
                onClick={() => setViewTab('activities')}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 cursor-pointer ${
                  viewTab === 'activities' ? 'border-primary text-primary' : 'border-transparent text-secondary hover:text-on-surface'
                }`}
              >
                <ListTodo className="w-4 h-4" />
                Actividades ({activities.length})
              </button>
              <button
                data-testid="wo-tab-evidences"
                onClick={() => setViewTab('evidences')}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 cursor-pointer ${
                  viewTab === 'evidences' ? 'border-primary text-primary' : 'border-transparent text-secondary hover:text-on-surface'
                }`}
              >
                <Camera className="w-4 h-4" />
                Evidencias ({evidences.length})
              </button>
              <button
                data-testid="wo-tab-signatures"
                onClick={() => setViewTab('signatures')}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 cursor-pointer ${
                  viewTab === 'signatures' ? 'border-primary text-primary' : 'border-transparent text-secondary hover:text-on-surface'
                }`}
              >
                <PenTool className="w-4 h-4" />
                Firmas ({signatures.length})
              </button>
            </div>

            {/* Tab: Details */}
            {viewTab === 'details' && (
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className={`px-2 py-1 rounded text-xs font-bold ${statusColors[selectedWo.status]}`}>
                    {selectedWo.status}
                  </span>
                  <span className="text-xs text-secondary font-mono">ID: #{selectedWo.id}</span>
                </div>
                <div>
                  <h4 className="text-[11px] font-bold text-secondary uppercase">Equipo</h4>
                  <p className="text-xs font-semibold text-on-surface dark:text-white">
                    {equipmentList.find((e) => e.id === selectedWo.equipment_id)?.name || `Equipo #${selectedWo.equipment_id}`}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <h4 className="text-[11px] font-bold text-secondary uppercase">Técnico Asignado</h4>
                    <p className="font-semibold text-on-surface dark:text-white">
                      {(technicians.find((u) => u.id === selectedWo.technician_id) || usersList.find((u) => u.id === selectedWo.technician_id))
                        ? `${(technicians.find((u) => u.id === selectedWo.technician_id) || usersList.find((u) => u.id === selectedWo.technician_id))?.first_name} ${(technicians.find((u) => u.id === selectedWo.technician_id) || usersList.find((u) => u.id === selectedWo.technician_id))?.last_name || ''}`.trim()
                        : 'Sin asignar'}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-[11px] font-bold text-secondary uppercase">Tipo de Mantenimiento</h4>
                    <p className="font-semibold text-on-surface dark:text-white">
                      {maintTypes.find((m) => m.id === selectedWo.maintenance_type_id)?.name || 'General / Preventivo'}
                    </p>
                  </div>
                </div>
                <div>
                  <h4 className="text-[11px] font-bold text-secondary uppercase">Descripción y Alcance</h4>
                  <div className="p-2.5 bg-surface-container-low rounded text-xs text-on-surface leading-relaxed">
                    {selectedWo.description || 'Sin descripción'}
                  </div>
                </div>
                {selectedWo.notes && (
                  <div>
                    <h4 className="text-[11px] font-bold text-secondary uppercase">Observaciones</h4>
                    <div className="p-2.5 bg-surface-container-low rounded text-xs text-secondary leading-relaxed">
                      {selectedWo.notes}
                    </div>
                  </div>
                )}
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
              </div>
            )}

            {/* Tab: Activities / Checklist */}
            {viewTab === 'activities' && (
              <div className="space-y-3">
                <form onSubmit={handleAddActivity} className="flex gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Agregar tarea al checklist (ej: Cambiar junta tórica)..."
                    value={newActivityDesc}
                    onChange={(e) => setNewActivityDesc(e.target.value)}
                    className="flex-1 border border-border-light rounded px-2.5 py-1.5 text-xs outline-none"
                  />
                  <Button size="sm" variant="primary" type="submit">Agregar</Button>
                </form>

                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {activities.length === 0 ? (
                    <p className="text-xs text-secondary text-center py-4 italic">No hay actividades registradas en esta orden.</p>
                  ) : (
                    activities.map((act) => (
                      <div
                        key={act.id}
                        onClick={() => handleToggleActivity(act)}
                        className={`p-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          act.completed ? 'bg-emerald-50/60 border-emerald-200 dark:bg-emerald-950/20' : 'bg-surface-container-low border-border-light'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {act.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-outline shrink-0" />
                          )}
                          <span className={`${act.completed ? 'line-through text-secondary' : 'text-on-surface font-medium'}`}>
                            {act.description}
                          </span>
                        </div>
                        {act.completed && <span className="text-[10px] text-emerald-700 font-bold">Completada</span>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab: Evidences with Mobile Camera Capture & Compression */}
            {viewTab === 'evidences' && (
              <div className="space-y-4">
                {canWrite('WORK_ORDERS') && (
                  <CameraEvidenceCapture
                    onCapture={handleCaptureEvidence}
                    isLoading={isUploadingEvidence}
                  />
                )}

                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Evidencias Registradas ({evidences.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-60 overflow-y-auto p-1">
                    {evidences.length === 0 ? (
                      <p className="col-span-2 text-xs text-secondary text-center py-6 italic bg-slate-50 dark:bg-slate-800/30 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                        No hay evidencias fotográficas registradas en esta orden.
                      </p>
                    ) : (
                      evidences.map((ev) => (
                        <div
                          key={ev.id}
                          className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm flex flex-col"
                          data-testid="evidence-card-item"
                        >
                          <div className="h-32 bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <img
                              src={ev.file_path}
                              alt={ev.description || 'Evidencia'}
                              className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                            />
                          </div>
                          <div className="p-3 text-xs flex-1 flex flex-col justify-between">
                            <p className="font-semibold text-slate-800 dark:text-slate-200 line-clamp-2">
                              {ev.description || 'Fotografía de evidencia'}
                            </p>
                            <span className="text-[10px] text-slate-400 mt-2 block">
                              {ev.uploaded_at?.split('T')[0] || 'Fecha reciente'}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Signatures */}
            {viewTab === 'signatures' && (
              <div className="space-y-3 text-xs">
                {!isSigning ? (
                  <>
                    <div className="flex justify-between items-center">
                      <h4 className="font-bold text-on-surface">Firmas de Conformidad Registradas</h4>
                      <div className="flex gap-2 items-center">
                        <select
                          value={signRole}
                          onChange={(e) => setSignRole(e.target.value as SignatureType)}
                          className="border border-border-light rounded px-2 py-1 text-xs bg-surface"
                        >
                          <option value="TECHNICIAN">Firma Técnico</option>
                          <option value="SUPERVISOR">Firma Supervisor</option>
                          <option value="CLIENT">Firma Cliente</option>
                        </select>
                        <Button size="sm" variant="primary" onClick={() => setIsSigning(true)}>
                          Firmar en Pantalla
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                      {signatures.length === 0 ? (
                        <p className="col-span-3 text-xs text-secondary text-center py-6 italic">No hay firmas capturadas aún.</p>
                      ) : (
                        signatures.map((sig) => (
                          <div key={sig.id} className="border border-border-light rounded-lg p-2.5 bg-surface text-center space-y-1">
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-primary/10 text-primary">
                              {sig.type}
                            </span>
                            <div className="h-16 flex items-center justify-center border border-dashed border-border-light rounded bg-white">
                              {sig.signature.startsWith('data:image') ? (
                                <img src={sig.signature} alt="Firma" className="max-h-14 max-w-full" />
                              ) : (
                                <span className="font-mono text-[10px] text-secondary">Firma Digital Validada</span>
                              )}
                            </div>
                            <span className="text-[10px] text-secondary block">{sig.signed_at?.split('T')[0]}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                ) : (
                  <SignaturePad
                    title={`Firma de ${signRole}`}
                    onSave={handleSaveSignature}
                    onCancel={() => setIsSigning(false)}
                  />
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-border-light">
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
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Equipo *</label>
                <select
                  required
                  data-testid="wo-form-equipment"
                  value={woForm.equipment_id}
                  onChange={(e) => setWoForm({ ...woForm, equipment_id: e.target.value })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="">Seleccionar equipo...</option>
                  {equipmentList.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.code} - {eq.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Técnico de Mantenimiento</label>
                <select
                  data-testid="wo-form-technician"
                  value={woForm.technician_id}
                  onChange={(e) => setWoForm({ ...woForm, technician_id: e.target.value })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="">Sin asignar / Seleccionar técnico...</option>
                  {technicians.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.first_name} {t.last_name || ''} ({t.email})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Tipo de Mantenimiento</label>
                <select
                  data-testid="wo-form-maint-type"
                  value={woForm.maintenance_type_id}
                  onChange={(e) => setWoForm({ ...woForm, maintenance_type_id: e.target.value })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="">Seleccionar Tipo...</option>
                  {maintTypes.map((mt) => (
                    <option key={mt.id} value={mt.id}>
                      {mt.name} ({mt.code})
                    </option>
                  ))}
                </select>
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
              <label className="block text-xs font-semibold text-on-surface mb-1.5">Descripción y Alcance *</label>
              <textarea
                required
                value={woForm.description}
                onChange={(e) => setWoForm({ ...woForm, description: e.target.value })}
                placeholder="Inspección detallada de rodamientos..."
                rows={2}
                className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">Observaciones Técnicas</label>
              <textarea
                data-testid="wo-form-notes"
                value={woForm.notes}
                onChange={(e) => setWoForm({ ...woForm, notes: e.target.value })}
                placeholder="Herramientas especiales, repuestos necesarios..."
                rows={2}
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

