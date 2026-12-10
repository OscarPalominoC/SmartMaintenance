import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { equipmentApi, categoriesApi } from '../../lib/api/services';
import {
  Equipment,
  Category,
  Criticality,
  EquipmentCreatePayload,
  EquipmentStatus,
  EquipmentSpec,
  EquipmentUpdatePayload,
} from '../../types/domain';
import { Download, Plus, List, LayoutGrid, Eye, Edit, Archive, Cpu, Settings2, FileText, CheckCircle2, Wrench, History } from 'lucide-react';
import { Spinner, ErrorState } from '../../components/ui/FeedbackStates';
import { firstRejection, useApiErrorToast } from '../../lib/api/apiErrors';
import { ApiError } from '../../lib/api/client';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { useDirty } from '../../lib/ui/useDirty';
import { useRowGuard, useSubmitGuard } from '../../lib/ui/useSubmitGuard';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../lib/ui/usePagination';
import { enumLabel } from '../../lib/utils/formatters';
import { usePermissions } from '../../lib/auth/usePermissions';

const statusStyles: Record<string, string> = {
  ACTIVE: 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-800',
  Operational: 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-800',
  MAINTENANCE: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800',
  Maintenance: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800',
  OUT_OF_SERVICE: 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800',
  'Out of Service': 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800',
  DECOMMISSIONED: 'bg-surface-container-high text-secondary border border-border-light',
  Decommissioned: 'bg-surface-container-high text-secondary border border-border-light',
};

const StatusDot: Record<string, string> = {
  ACTIVE: 'bg-success',
  Operational: 'bg-success',
  MAINTENANCE: 'bg-warning',
  Maintenance: 'bg-warning',
  OUT_OF_SERVICE: 'bg-danger',
  'Out of Service': 'bg-danger',
  DECOMMISSIONED: 'bg-outline-variant',
  Decommissioned: 'bg-outline-variant',
};

const getStatusLabelKey = (status: string) => {
  switch (status) {
    case 'ACTIVE':
    case 'Operational':
      return 'equipment.statuses.operational';
    case 'MAINTENANCE':
    case 'Maintenance':
      return 'equipment.statuses.maintenance';
    case 'OUT_OF_SERVICE':
    case 'Out of Service':
      return 'equipment.statuses.outOfService';
    case 'DECOMMISSIONED':
    case 'Decommissioned':
      return 'equipment.statuses.decommissioned';
    default:
      return status;
  }
};

export const EquipmentPage: React.FC = () => {
  const { t } = useTranslation();
  // One request at a time: double clicks and repeated Enter are ignored (C-23).
  const { busy, guard } = useSubmitGuard();
  const rowGuard = useRowGuard<number>();
  const navigate = useNavigate();
  // Creating, editing, (de)activating, categories and the technical sheet all need
  // EQUIPMENT:write on the server; a read-only role only sees the data.
  const canEdit = usePermissions().canWrite('EQUIPMENT');
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const showApiError = useApiErrorToast();
  const specRequestRef = useRef<number | null>(null);

  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [locationFilter, setLocationFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Category management modal
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [catForm, setCatForm] = useState({ code: '', name: '', description: '' });

  // Tech spec modal
  const [isSpecModalOpen, setIsSpecModalOpen] = useState(false);
  const [currentSpec, setCurrentSpec] = useState<EquipmentSpec | null>(null);
  const [specForm, setSpecForm] = useState({
    manufacturer: '',
    power: '',
    voltage: '',
    current: '',
    capacity: '',
    weight: '',
    manual_url: '',
    notes: '',
  });

  // No invented data (C-05): show the real list, an empty state or an error with retry.
  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    const [eqData, catData] = await Promise.allSettled([equipmentApi.getAll(), categoriesApi.getAll()]);
    if (eqData.status === 'fulfilled') setEquipmentList(eqData.value);
    else setLoadError(true);
    if (catData.status === 'fulfilled') setCategories(catData.value);
    const failure = firstRejection([eqData, catData]);
    if (failure) showApiError(failure); // one outage -> one toast
    setIsLoading(false);
  }, [showApiError]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filtered = equipmentList.filter((eq) => {
    if (locationFilter && !eq.location?.toLowerCase().includes(locationFilter.toLowerCase())) return false;
    if (categoryFilter && eq.category_id !== Number(categoryFilter)) return false;
    if (statusFilter && eq.status !== statusFilter) return false;
    return true;
  });
  // 25 rows per page in both views (C-24).
  const { page, pages, pageItems, setPage } = usePagination(filtered);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [selectedEq, setSelectedEq] = useState<Equipment | null>(null);
  const [eqForm, setEqForm] = useState({
    category_id: '',
    code: '',
    name: '',
    brand: '',
    model: '',
    serial_number: '',
    location: '',
    acquisition_date: '',
    criticality: 'MEDIUM' as Criticality,
    status: 'ACTIVE' as EquipmentStatus,
  });

  const openCreateModal = () => {
    setModalMode('create');
    setSelectedEq(null);
    setEqForm({
      category_id: categories[0]?.id ? String(categories[0].id) : '',
      code: '',
      name: '',
      brand: '',
      model: '',
      serial_number: '',
      location: '',
      acquisition_date: new Date().toISOString().split('T')[0],
      criticality: 'MEDIUM' as Criticality,
      status: 'ACTIVE' as EquipmentStatus,
    });
    setIsModalOpen(true);
  };

  const openViewModal = async (eq: Equipment) => {
    setModalMode('view');
    setSelectedEq(eq);
    setIsModalOpen(true);
    setCurrentSpec(null);
    specRequestRef.current = eq.id;
    try {
      const spec = await equipmentApi.getSpec(eq.id);
      // Another equipment was opened meanwhile: never show this sheet in its modal.
      if (specRequestRef.current === eq.id) setCurrentSpec(spec);
    } catch (err) {
      if (specRequestRef.current !== eq.id) return;
      // 404 = no technical sheet yet: show the empty section instead of invented specs.
      if (!(err instanceof ApiError && err.status === 404)) showApiError(err);
    }
  };

  const openEditModal = (eq: Equipment) => {
    setModalMode('edit');
    setSelectedEq(eq);
    setEqForm({
      category_id: eq.category_id ? String(eq.category_id) : '',
      code: eq.code || '',
      name: eq.name,
      brand: eq.brand || '',
      model: eq.model || '',
      serial_number: eq.serial_number || '',
      location: eq.location || '',
      acquisition_date: eq.acquisition_date || '',
      criticality: eq.criticality as Criticality,
      status: eq.status as EquipmentStatus,
    });
    setIsModalOpen(true);
  };

  const handleOpenSpecModal = (eq: Equipment) => {
    setSelectedEq(eq);
    setSpecForm({
      manufacturer: currentSpec?.manufacturer || eq.brand || '',
      power: currentSpec?.power || '',
      voltage: currentSpec?.voltage || '',
      current: currentSpec?.current || '',
      capacity: currentSpec?.capacity || '',
      weight: currentSpec?.weight || '',
      manual_url: currentSpec?.manual_url || '',
      notes: currentSpec?.notes || '',
    });
    setIsSpecModalOpen(true);
  };

  const handleSaveSpec = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEq) return;
    try {
      const updated = await equipmentApi.upsertSpec(selectedEq.id, specForm);
      setCurrentSpec(updated);
      setIsSpecModalOpen(false);
    } catch (err) {
      showApiError(err); // keep the modal open with the user's input
    }
  });

  const handleCreateCategory = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const fresh = await categoriesApi.create(catForm);
      setCategories([...categories, fresh]);
      setCatForm({ code: '', name: '', description: '' });
      setIsCatModalOpen(false);
    } catch (err) {
      showApiError(err);
    }
  });

  const handleSaveEquipment = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    // Shared fields; the code is fixed once created, so the update never sends it
    // (C-09: an unknown field is a 422). An empty date is "no date", not "".
    const fields: EquipmentUpdatePayload = {
      category_id: eqForm.category_id ? Number(eqForm.category_id) : null,
      name: eqForm.name,
      brand: eqForm.brand,
      model: eqForm.model,
      serial_number: eqForm.serial_number,
      location: eqForm.location,
      acquisition_date: eqForm.acquisition_date || null,
      criticality: eqForm.criticality,
      status: eqForm.status,
    };

    try {
      if (modalMode === 'create') {
        const payload: EquipmentCreatePayload = { ...fields, code: eqForm.code, name: eqForm.name };
        const fresh = await equipmentApi.create(payload);
        setEquipmentList([fresh, ...equipmentList]);
      } else if (modalMode === 'edit' && selectedEq) {
        const updated = await equipmentApi.update(selectedEq.id, fields);
        setEquipmentList(equipmentList.map((e) => e.id === selectedEq.id ? updated : e));
      }
      setIsModalOpen(false);
    } catch (err) {
      showApiError(err); // keep the modal open so the user can fix the data
    }
  });

  const handleToggleActive = rowGuard.guard((eq) => eq.id, async (eq: Equipment) => {
    const nextStatus: EquipmentStatus = eq.status === 'DECOMMISSIONED' ? 'ACTIVE' : 'DECOMMISSIONED';
    try {
      const updated = await equipmentApi.update(eq.id, { status: nextStatus });
      setEquipmentList(equipmentList.map((e) => e.id === eq.id ? updated : e));
    } catch (err) {
      showApiError(err);
    }
  });

  // Closing a form with unsaved changes asks first (C-23).
  const catDirty = useDirty(catForm, isCatModalOpen);
  const specDirty = useDirty(specForm, isSpecModalOpen);
  const eqDirty = useDirty(eqForm, isModalOpen && modalMode !== 'view');

  return (
    <div className="space-y-6 font-sans">
      {/* ─── Page Header ─── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-bone">{t('equipment.title')}</h1>
          <p className="text-sm text-secondary dark:text-bone-400 mt-1">{t('equipment.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          {canEdit && (
            <button
              data-testid="manage-categories-btn"
              onClick={() => setIsCatModalOpen(true)}
              className="px-3 py-2 border border-border-light bg-surface-container-lowest dark:bg-card-dark text-on-surface text-xs font-semibold rounded-lg flex items-center gap-2 hover:bg-surface-container-low transition-colors cursor-pointer"
            >
              <Settings2 className="w-4 h-4 text-primary dark:text-brand-300" />
              {t('equipment.categories.button')}
            </button>
          )}
          <button className="px-4 py-2 border border-border-light bg-surface-container-lowest dark:bg-card-dark text-on-surface text-xs font-semibold rounded-lg flex items-center gap-2 hover:bg-surface-container-low transition-colors cursor-pointer">
            <Download className="w-4 h-4" />
            {t('equipment.export')}
          </button>
          {canEdit && (
            <button
              data-testid="eq-add-btn"
              onClick={openCreateModal}
              className="px-4 py-2 bg-primary-container text-white text-xs font-semibold rounded-lg flex items-center gap-2 hover:bg-primary-dark transition-colors shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {t('equipment.addNew')}
            </button>
          )}
        </div>
      </div>

      {/* ─── Filters & Controls Bar ─── */}
      <div className="bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark rounded-xl p-4 flex flex-col lg:flex-row gap-4 items-center justify-between shadow-soft">
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          {/* Location filter */}
          <div className="relative min-w-[160px] flex-1 lg:flex-none">
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="w-full appearance-none bg-surface-container-lowest dark:bg-card-dark border border-border-light rounded-lg pl-3 pr-8 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary cursor-pointer"
            >
              <option value="">{t('equipment.filters.allLocations')}</option>
              {Array.from(new Set(equipmentList.map((e) => e.location).filter(Boolean))).map((loc) => (
                <option key={loc as string} value={(loc as string).toLowerCase()}>
                  {loc as string}
                </option>
              ))}
            </select>
          </div>

          {/* Category filter */}
          <div className="relative min-w-[160px] flex-1 lg:flex-none">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full appearance-none bg-surface-container-lowest dark:bg-card-dark border border-border-light rounded-lg pl-3 pr-8 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary cursor-pointer"
            >
              <option value="">{t('equipment.filters.allCategories')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          {/* Status filter */}
          <div className="relative min-w-[160px] flex-1 lg:flex-none">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full appearance-none bg-surface-container-lowest dark:bg-card-dark border border-border-light rounded-lg pl-3 pr-8 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary cursor-pointer"
            >
              <option value="">{t('equipment.filters.statusAll')}</option>
              <option value="ACTIVE">{t('equipment.filters.operational')}</option>
              <option value="MAINTENANCE">{t('equipment.filters.maintenance')}</option>
              <option value="OUT_OF_SERVICE">{t('equipment.filters.outOfService')}</option>
              <option value="DECOMMISSIONED">{t('equipment.statuses.decommissioned')}</option>
            </select>
          </div>
        </div>

        {/* View toggle */}
        <div className="flex items-center gap-2 w-full lg:w-auto justify-end border-t border-border-light lg:border-none pt-3 lg:pt-0">
          <span className="text-[11px] font-semibold text-secondary mr-1">{t('equipment.view')}</span>
          <button
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded transition-colors cursor-pointer ${viewMode === 'table' ? 'bg-surface-container-low text-primary dark:text-brand-300 border border-border-light' : 'text-outline-variant hover:bg-surface-container-low'}`}
          >
            <List className="w-5 h-5" />
          </button>
          <button
            data-testid="eq-view-grid-btn"
            onClick={() => setViewMode('grid')}
            className={`p-1.5 rounded transition-colors cursor-pointer ${viewMode === 'grid' ? 'bg-surface-container-low text-primary dark:text-brand-300 border border-border-light' : 'text-outline-variant hover:bg-surface-container-low'}`}
          >
            <LayoutGrid className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ─── Data Table ─── */}
      {viewMode === 'table' ? (
        <div className="bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark rounded-xl shadow-soft overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-bright dark:bg-slate-900 border-b border-border-light text-[11px] font-bold text-secondary uppercase tracking-wider">
                  <th className="py-3 px-4">{t('equipment.table.equipmentInfo')}</th>
                  <th className="py-3 px-4">{t('equipment.table.category')}</th>
                  <th className="py-3 px-4">{t('equipment.table.location')}</th>
                  <th className="py-3 px-4">{t('equipment.table.serial')}</th>
                  <th className="py-3 px-4">{t('equipment.table.criticality')}</th>
                  <th className="py-3 px-4">{t('equipment.table.status')}</th>
                  <th className="py-3 px-4 text-right">{t('equipment.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light text-xs">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-secondary"><Spinner size="md" /></td>
                  </tr>
                ) : loadError ? (
                  <tr>
                    <td colSpan={7} className="py-6 px-4"><ErrorState onRetry={fetchData} /></td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-secondary">{t('equipment.empty')}</td>
                  </tr>
                ) : (
                  pageItems.map((eq) => {
                    const cat = categories.find((c) => c.id === eq.category_id);
                    return (
                      <tr key={eq.id} className="hover:bg-surface-container-low/50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-on-surface dark:text-bone flex items-center gap-2">
                            <span className="font-mono text-primary dark:text-brand-300 font-bold text-[11px]">{eq.code}</span>
                            {eq.name}
                          </div>
                          <div className="text-[11px] text-secondary">{eq.brand || '—'} {eq.model ? `• ${eq.model}` : ''}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] bg-surface-container-low text-on-surface font-medium">
                            {cat ? cat.name : 'General'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-secondary">{eq.location || '—'}</td>
                        <td className="py-3 px-4 font-mono text-secondary">{eq.serial_number || '—'}</td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${eq.criticality === 'HIGH'
                              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                              : eq.criticality === 'MEDIUM'
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            }`}>
                            {enumLabel(eq.criticality)}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusStyles[eq.status] || 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-bone-200'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${StatusDot[eq.status] || 'bg-slate-400'}`} />
                            {t(getStatusLabelKey(eq.status))}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              data-testid="eq-view-btn"
                              onClick={() => openViewModal(eq)}
                              className="text-outline hover:text-primary dark:hover:text-brand-200 transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                              title={t('equipment.actions.view')}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              data-testid="eq-history-btn"
                              onClick={() => navigate(`/equipment/${eq.id}/history`)}
                              className="text-outline hover:text-primary dark:hover:text-brand-200 transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                              title={t('equipment.history.open')}
                              aria-label={t('equipment.history.open')}
                            >
                              <History className="w-4 h-4" />
                            </button>
                            {canEdit && (<>
                            <button
                              data-testid="eq-edit-btn"
                              onClick={() => openEditModal(eq)}
                              className="text-outline hover:text-primary dark:hover:text-brand-200 transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                              title={t('common.edit')}
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              data-testid="eq-archive-btn"
                              onClick={() => handleToggleActive(eq)}
                              disabled={rowGuard.isBusy(eq.id)}
                              className={`text-outline transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer ${eq.status === 'DECOMMISSIONED' ? 'hover:text-success' : 'hover:text-danger'}`}
                              title={eq.status === 'DECOMMISSIONED' ? t('equipment.actions.reactivate') : t('equipment.actions.disable')}
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                            </>)}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : loadError ? (
        <ErrorState onRetry={fetchData} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {pageItems.map((eq) => (
            <div key={eq.id} className="bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark rounded-xl p-4 shadow-soft flex flex-col justify-between space-y-3">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[10px] font-mono font-bold text-primary dark:text-brand-300">{eq.code}</span>
                  <h3 className="text-sm font-bold text-on-surface dark:text-bone">{eq.name}</h3>
                  <p className="text-xs text-secondary">{eq.brand} • {eq.model}</p>
                </div>
                <div className="flex gap-1">
                  <button data-testid="eq-view-btn" onClick={() => openViewModal(eq)} className="p-1 text-outline hover:text-primary dark:hover:text-brand-200"><Eye className="w-4 h-4" /></button>
                  <button data-testid="eq-history-btn" onClick={() => navigate(`/equipment/${eq.id}/history`)} className="p-1 text-outline hover:text-primary dark:hover:text-brand-200" title={t('equipment.history.open')} aria-label={t('equipment.history.open')}><History className="w-4 h-4" /></button>
                  {canEdit && <button data-testid="eq-edit-btn" onClick={() => openEditModal(eq)} className="p-1 text-outline hover:text-primary dark:hover:text-brand-200" title={t('common.edit')} aria-label={t('common.edit')}><Edit className="w-4 h-4" /></button>}
                </div>
              </div>
              <div className="text-xs text-secondary space-y-1">
                <div>{t('equipment.table.location')}: <span className="font-semibold text-on-surface">{eq.location || '—'}</span></div>
                <div>{t('equipment.card.serial')}: <span className="font-mono text-on-surface">{eq.serial_number || '—'}</span></div>
              </div>
              <div className="pt-2 border-t border-border-light flex justify-between items-center">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${statusStyles[eq.status]}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${StatusDot[eq.status]}`} />
                  {enumLabel(eq.status)}
                </span>
                <span className="text-[10px] uppercase font-bold text-secondary">{eq.criticality}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      {!isLoading && !loadError && <Pagination page={page} pages={pages} onChange={setPage} />}

      {/* ─── Modal: Category Management ─── */}
      <Modal
        isOpen={isCatModalOpen}
        dirty={catDirty}
        onClose={() => setIsCatModalOpen(false)}
        title={t('equipment.categories.title')}
      >
        <div className="space-y-4">
          <form onSubmit={handleCreateCategory} className="p-3 bg-surface-container-low rounded-lg space-y-3">
            <h4 className="text-xs font-bold text-on-surface">{t('equipment.categories.addTitle')}</h4>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder={t('equipment.categories.codePlaceholder')}
                value={catForm.code}
                onChange={(e) => setCatForm({ ...catForm, code: e.target.value })}
                className="bg-surface border border-border-light rounded px-2.5 py-1.5 text-xs outline-none"
              />
              <input
                type="text"
                required
                placeholder={t('equipment.categories.namePlaceholder')}
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                className="bg-surface border border-border-light rounded px-2.5 py-1.5 text-xs outline-none"
              />
            </div>
            <textarea
              placeholder={t('equipment.categories.descriptionPlaceholder')}
              value={catForm.description}
              onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
              rows={2}
              className="w-full bg-surface border border-border-light rounded px-2.5 py-1.5 text-xs outline-none"
            />
            <Button size="sm" variant="primary" type="submit" isLoading={busy}>{t('equipment.categories.save')}</Button>
          </form>

          <div className="space-y-2">
            <h4 className="text-xs font-bold text-secondary uppercase">{t('equipment.categories.existing')}</h4>
            <div className="max-h-48 overflow-y-auto divide-y divide-border-light border border-border-light rounded-lg">
              {categories.map((c) => (
                <div key={c.id} className="p-2.5 flex justify-between items-center text-xs">
                  <div>
                    <span className="font-mono font-bold text-primary dark:text-brand-300 mr-2">[{c.code}]</span>
                    <span className="font-semibold text-on-surface">{c.name}</span>
                    {c.description && <p className="text-[11px] text-secondary">{c.description}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* ─── Modal: Technical Specs Editor ─── */}
      <Modal
        isOpen={isSpecModalOpen}
        dirty={specDirty}
        onClose={() => setIsSpecModalOpen(false)}
        title={t('equipment.spec.modalTitle', { name: selectedEq?.name ?? '' })}
      >
        <form onSubmit={handleSaveSpec} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold block mb-1">{t('equipment.spec.manufacturer')}</label>
              <input
                type="text"
                value={specForm.manufacturer}
                onChange={(e) => setSpecForm({ ...specForm, manufacturer: e.target.value })}
                className="w-full border border-border-light rounded px-2.5 py-1.5"
                placeholder={t('equipment.spec.manufacturerPlaceholder')}
              />
            </div>
            <div>
              <label className="font-bold block mb-1">{t('equipment.spec.power')}</label>
              <input
                type="text"
                value={specForm.power}
                onChange={(e) => setSpecForm({ ...specForm, power: e.target.value })}
                className="w-full border border-border-light rounded px-2.5 py-1.5"
                placeholder={t('equipment.spec.powerPlaceholder')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold block mb-1">{t('equipment.spec.voltage')}</label>
              <input
                type="text"
                value={specForm.voltage}
                onChange={(e) => setSpecForm({ ...specForm, voltage: e.target.value })}
                className="w-full border border-border-light rounded px-2.5 py-1.5"
                placeholder={t('equipment.spec.voltagePlaceholder')}
              />
            </div>
            <div>
              <label className="font-bold block mb-1">{t('equipment.spec.current')}</label>
              <input
                type="text"
                value={specForm.current}
                onChange={(e) => setSpecForm({ ...specForm, current: e.target.value })}
                className="w-full border border-border-light rounded px-2.5 py-1.5"
                placeholder={t('equipment.spec.currentPlaceholder')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold block mb-1">{t('equipment.spec.capacity')}</label>
              <input
                type="text"
                value={specForm.capacity}
                onChange={(e) => setSpecForm({ ...specForm, capacity: e.target.value })}
                className="w-full border border-border-light rounded px-2.5 py-1.5"
                placeholder={t('equipment.spec.capacityPlaceholder')}
              />
            </div>
            <div>
              <label className="font-bold block mb-1">{t('equipment.spec.weight')}</label>
              <input
                type="text"
                value={specForm.weight}
                onChange={(e) => setSpecForm({ ...specForm, weight: e.target.value })}
                className="w-full border border-border-light rounded px-2.5 py-1.5"
                placeholder={t('equipment.spec.weightPlaceholder')}
              />
            </div>
          </div>

          <div>
            <label htmlFor="spec-manual-url" className="font-bold block mb-1">{t('equipment.spec.manualUrl')}</label>
            <input
              id="spec-manual-url"
              type="url"
              value={specForm.manual_url}
              onChange={(e) => setSpecForm({ ...specForm, manual_url: e.target.value })}
              className="w-full border border-border-light rounded px-2.5 py-1.5"
              placeholder={t('equipment.spec.manualUrlPlaceholder')}
            />
          </div>

          <div>
            <label className="font-bold block mb-1">{t('equipment.spec.notes')}</label>
            <textarea
              rows={2}
              value={specForm.notes}
              onChange={(e) => setSpecForm({ ...specForm, notes: e.target.value })}
              className="w-full border border-border-light rounded px-2.5 py-1.5"
              placeholder={t('equipment.spec.notesPlaceholder')}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setIsSpecModalOpen(false)}>{t('common.cancel')}</Button>
            <Button variant="primary" type="submit" isLoading={busy}>{t('equipment.spec.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* ─── Modal: Equipment View / Create / Edit ─── */}
      <Modal
        isOpen={isModalOpen}
        dirty={eqDirty}
        onClose={() => setIsModalOpen(false)}
        dataTestId={
          modalMode === 'view'
            ? 'eq-view-modal'
            : modalMode === 'edit'
              ? 'eq-edit-modal'
              : 'eq-create-modal'
        }
        title={
          modalMode === 'view'
            ? t('equipment.modal.view')
            : modalMode === 'edit'
              ? t('equipment.modal.edit')
              : t('equipment.modal.create')
        }
      >
        {modalMode === 'view' && selectedEq ? (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className={`px-2 py-1 rounded text-xs font-bold ${statusStyles[selectedEq.status]}`}>
                {enumLabel(selectedEq.status)}
              </span>
              <span className="text-xs text-secondary font-mono">{selectedEq.code}</span>
            </div>
            <div>
              <h3 className="text-base font-bold text-on-surface dark:text-bone">{selectedEq.name}</h3>
              <p className="text-xs text-secondary mt-1">Marca: {selectedEq.brand || '—'} • Modelo: {selectedEq.model || '—'}</p>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs pt-3 border-t border-border-light">
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">{t('equipment.table.category')}</span>
                <span className="text-on-surface dark:text-bone">
                  {categories.find((c) => c.id === selectedEq.category_id)?.name || t('equipment.modal.noCategory')}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">Nº de Serie</span>
                <span className="font-mono text-on-surface dark:text-bone">{selectedEq.serial_number || '—'}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">{t('equipment.table.location')}</span>
                <span className="text-on-surface dark:text-bone">{selectedEq.location || '—'}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">{t('equipment.modal.acquisitionDate')}</span>
                <span className="text-on-surface dark:text-bone">{selectedEq.acquisition_date || '—'}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">{t('equipment.table.criticality')}</span>
                <span className={`font-semibold ${selectedEq.criticality === 'HIGH' ? 'text-danger' : 'text-on-surface'}`}>
                  {enumLabel(selectedEq.criticality)}
                </span>
              </div>
            </div>

            {/* Technical Specs Box */}
            <div data-testid="eq-spec-section" className="p-3 bg-surface-container-low rounded-lg border border-border-light space-y-2">
              <div className="flex justify-between items-center">
                <h4 className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-primary dark:text-brand-300" />
                  {t('equipment.spec.title')}
                </h4>
                {canEdit && (
                  <button
                    type="button"
                    data-testid="eq-spec-edit-btn"
                    onClick={() => handleOpenSpecModal(selectedEq)}
                    className="text-[11px] text-primary dark:text-brand-300 hover:underline font-semibold cursor-pointer"
                  >
                    {t('equipment.spec.edit')}
                  </button>
                )}
              </div>

              {currentSpec ? (
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div><span className="text-secondary">{t('equipment.spec.manufacturer')}:</span> <strong className="text-on-surface">{currentSpec.manufacturer || '—'}</strong></div>
                  <div><span className="text-secondary">{t('equipment.spec.power')}:</span> <strong className="text-on-surface">{currentSpec.power || '—'}</strong></div>
                  <div><span className="text-secondary">{t('equipment.spec.voltageShort')}:</span> <strong className="text-on-surface">{currentSpec.voltage || '—'}</strong></div>
                  <div><span className="text-secondary">{t('equipment.spec.currentShort')}:</span> <strong className="text-on-surface">{currentSpec.current || '—'}</strong></div>
                  <div><span className="text-secondary">{t('equipment.spec.capacityShort')}:</span> <strong className="text-on-surface">{currentSpec.capacity || '—'}</strong></div>
                  <div><span className="text-secondary">{t('equipment.spec.weightShort')}:</span> <strong className="text-on-surface">{currentSpec.weight || '—'}</strong></div>
                </div>
              ) : (
                <p className="text-[11px] text-secondary italic">{t('equipment.spec.empty')}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <Button variant="outline" onClick={() => setIsModalOpen(false)}>
                {t('common.close')}
              </Button>
              <Button variant="outline" onClick={() => navigate(`/equipment/${selectedEq.id}/history`)} data-testid="eq-history-link">
                {t('equipment.history.open')}
              </Button>
              {canEdit && (
                <Button variant="primary" onClick={() => openEditModal(selectedEq)} data-testid="eq-view-edit-btn">
                  {t('equipment.modal.edit')}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveEquipment} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.form.code')} *</label>
                <input
                  type="text"
                  required
                  value={eqForm.code}
                  onChange={(e) => setEqForm({ ...eqForm, code: e.target.value })}
                  placeholder={t('equipment.form.codePlaceholder')}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.form.name')} *</label>
                <input
                  type="text"
                  required
                  value={eqForm.name}
                  onChange={(e) => setEqForm({ ...eqForm, name: e.target.value })}
                  placeholder={t('equipment.form.namePlaceholder')}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.table.category')}</label>
                <select
                  data-testid="eq-form-category"
                  value={eqForm.category_id}
                  onChange={(e) => setEqForm({ ...eqForm, category_id: e.target.value })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="">{t('equipment.form.selectCategory')}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.table.serial')}</label>
                <input
                  type="text"
                  data-testid="eq-form-serial"
                  value={eqForm.serial_number}
                  onChange={(e) => setEqForm({ ...eqForm, serial_number: e.target.value })}
                  placeholder={t('equipment.form.serialPlaceholder')}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.form.brand')}</label>
                <input
                  type="text"
                  value={eqForm.brand}
                  onChange={(e) => setEqForm({ ...eqForm, brand: e.target.value })}
                  placeholder={t('equipment.form.brandPlaceholder')}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.form.model')}</label>
                <input
                  type="text"
                  value={eqForm.model}
                  onChange={(e) => setEqForm({ ...eqForm, model: e.target.value })}
                  placeholder={t('equipment.form.modelPlaceholder')}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.table.location')}</label>
                <input
                  type="text"
                  value={eqForm.location}
                  onChange={(e) => setEqForm({ ...eqForm, location: e.target.value })}
                  placeholder={t('equipment.form.locationPlaceholder')}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.modal.acquisitionDate')}</label>
                <input
                  type="date"
                  data-testid="eq-form-acquisition-date"
                  value={eqForm.acquisition_date}
                  onChange={(e) => setEqForm({ ...eqForm, acquisition_date: e.target.value })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.table.criticality')}</label>
                <select
                  value={eqForm.criticality}
                  onChange={(e) => setEqForm({ ...eqForm, criticality: e.target.value as Criticality })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="LOW">{t('common.status.LOW')}</option>
                  <option value="MEDIUM">{t('common.status.MEDIUM')}</option>
                  <option value="HIGH">{t('common.status.HIGH')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('equipment.table.status')}</label>
                <select
                  value={eqForm.status}
                  onChange={(e) => setEqForm({ ...eqForm, status: e.target.value as EquipmentStatus })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="ACTIVE">{t('common.status.ACTIVE')}</option>
                  <option value="MAINTENANCE">{t('common.status.MAINTENANCE')}</option>
                  <option value="OUT_OF_SERVICE">{t('common.status.OUT_OF_SERVICE')}</option>
                  <option value="DECOMMISSIONED">INACTIVO / DESMANTELADO</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" type="button" onClick={() => setIsModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button variant="primary" type="submit" isLoading={busy}>
                {modalMode === 'edit' ? t('equipment.form.saveChanges') : t('equipment.form.create')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
