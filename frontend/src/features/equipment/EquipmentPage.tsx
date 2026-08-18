import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { equipmentApi, categoriesApi } from '../../lib/api/services';
import { Equipment, Category, Criticality, EquipmentStatus } from '../../types/domain';
import { Download, Plus, List, LayoutGrid, Eye, Edit, Archive } from 'lucide-react';
import { Spinner } from '../../components/ui/FeedbackStates';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';

const statusStyles: Record<string, string> = {
  ACTIVE: 'bg-green-50 text-green-700 border border-green-200',
  Operational: 'bg-green-50 text-green-700 border border-green-200',
  MAINTENANCE: 'bg-amber-50 text-amber-700 border border-amber-200',
  Maintenance: 'bg-amber-50 text-amber-700 border border-amber-200',
  OUT_OF_SERVICE: 'bg-red-50 text-red-700 border border-red-200',
  'Out of Service': 'bg-red-50 text-red-700 border border-red-200',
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
  const navigate = useNavigate();
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [locationFilter, setLocationFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const [eqData, catData] = await Promise.allSettled([
          equipmentApi.getAll(),
          categoriesApi.getAll(),
        ]);

        if (eqData.status === 'fulfilled' && eqData.value.length > 0) {
          setEquipmentList(eqData.value);
        } else {
          setEquipmentList([
            { id: 1, company_id: 1, code: 'MAC-001', name: 'Haas VF-2SS', brand: 'Haas Automation', model: 'VF-2SS', location: 'Taller de Mecanizado', status: 'ACTIVE', criticality: 'HIGH', created_at: '' },
            { id: 2, company_id: 1, code: 'CNV-102', name: 'Banda Transportadora C2', brand: 'FlexLink', model: 'X45', location: 'Línea de Ensamble A', status: 'MAINTENANCE', criticality: 'HIGH', created_at: '' },
            { id: 3, company_id: 1, code: 'HVAC-004', name: 'Torre de Enfriamiento Unit 4', brand: 'Trane', model: 'CTA-500', location: 'Terraza Sector Este', status: 'OUT_OF_SERVICE', criticality: 'MEDIUM', created_at: '' },
            { id: 4, company_id: 1, code: 'VEH-041', name: 'Montacargas Eléctrico F-01', brand: 'Toyota', model: '8FBE20', location: 'Almacén Central', status: 'ACTIVE', criticality: 'MEDIUM', created_at: '' },
            { id: 5, company_id: 1, code: 'PMP-002', name: 'Bomba de Alta Presión P-2', brand: 'Grundfos', model: 'CRN 32-4', location: 'Sala de Calderas', status: 'DECOMMISSIONED', criticality: 'LOW', created_at: '' },
          ]);
        }

        if (catData.status === 'fulfilled') {
          setCategories(catData.value);
        }
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  const filtered = equipmentList.filter((eq) => {
    if (locationFilter && !eq.location?.toLowerCase().includes(locationFilter.toLowerCase())) return false;
    if (categoryFilter && eq.category_id !== Number(categoryFilter)) return false;
    if (statusFilter && eq.status !== statusFilter) return false;
    return true;
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [selectedEq, setSelectedEq] = useState<Equipment | null>(null);
  const [eqForm, setEqForm] = useState({
    code: '',
    name: '',
    brand: '',
    model: '',
    location: '',
    criticality: 'MEDIUM' as Criticality,
    status: 'ACTIVE' as EquipmentStatus,
  });

  const openCreateModal = () => {
    setModalMode('create');
    setSelectedEq(null);
    setEqForm({
      code: '',
      name: '',
      brand: '',
      model: '',
      location: '',
      criticality: 'MEDIUM' as Criticality,
      status: 'ACTIVE' as EquipmentStatus,
    });
    setIsModalOpen(true);
  };

  const openViewModal = (eq: Equipment) => {
    setModalMode('view');
    setSelectedEq(eq);
    setIsModalOpen(true);
  };

  const openEditModal = (eq: Equipment) => {
    setModalMode('edit');
    setSelectedEq(eq);
    setEqForm({
      code: eq.code || '',
      name: eq.name,
      brand: eq.brand || '',
      model: eq.model || '',
      location: eq.location || '',
      criticality: eq.criticality as Criticality,
      status: eq.status as EquipmentStatus,
    });
    setIsModalOpen(true);
  };

  const handleSaveEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalMode === 'create') {
      try {
        const fresh = await equipmentApi.create({
          code: eqForm.code,
          name: eqForm.name,
          brand: eqForm.brand,
          model: eqForm.model,
          location: eqForm.location,
          criticality: eqForm.criticality,
          status: eqForm.status,
        });
        setEquipmentList([fresh, ...equipmentList]);
      } catch {
        const mock: Equipment = {
          id: Date.now(),
          company_id: 1,
          code: eqForm.code,
          name: eqForm.name,
          brand: eqForm.brand,
          model: eqForm.model,
          location: eqForm.location,
          criticality: eqForm.criticality,
          status: eqForm.status,
          created_at: new Date().toISOString(),
        };
        setEquipmentList([mock, ...equipmentList]);
      }
    } else if (modalMode === 'edit' && selectedEq) {
      try {
        const updated = await equipmentApi.update(selectedEq.id, {
          code: eqForm.code,
          name: eqForm.name,
          brand: eqForm.brand,
          model: eqForm.model,
          location: eqForm.location,
          criticality: eqForm.criticality,
          status: eqForm.status,
        });
        setEquipmentList(equipmentList.map((e) => e.id === selectedEq.id ? updated : e));
      } catch {
        setEquipmentList(equipmentList.map((e) => e.id === selectedEq.id ? { ...e, ...eqForm } : e));
      }
    }
    setIsModalOpen(false);
  };

  const handleToggleActive = async (eq: Equipment) => {
    const nextStatus: EquipmentStatus = eq.status === 'DECOMMISSIONED' ? 'ACTIVE' : 'DECOMMISSIONED';
    try {
      const updated = await equipmentApi.update(eq.id, { status: nextStatus });
      setEquipmentList(equipmentList.map((e) => e.id === eq.id ? updated : e));
    } catch {
      setEquipmentList(equipmentList.map((e) => e.id === eq.id ? { ...e, status: nextStatus } : e));
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* ─── Page Header (exact from screen) ─── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-white">{t('equipment.title')}</h1>
          <p className="text-sm text-secondary dark:text-slate-400 mt-1">{t('equipment.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          <button className="px-4 py-2 border border-border-light bg-surface-container-lowest dark:bg-card-dark text-on-surface text-xs font-semibold rounded-lg flex items-center gap-2 hover:bg-surface-container-low transition-colors cursor-pointer">
            <Download className="w-4 h-4" />
            {t('equipment.export')}
          </button>
          <button
            onClick={openCreateModal}
            className="px-4 py-2 bg-primary-container text-white text-xs font-semibold rounded-lg flex items-center gap-2 hover:bg-primary-dark transition-colors shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t('equipment.addNew')}
          </button>
        </div>
      </div>

      {/* ─── Filters & Controls Bar (exact from screen) ─── */}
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
              <option value="assembly line a">{t('equipment.filters.lineA')}</option>
              <option value="assembly line b">{t('equipment.filters.lineB')}</option>
              <option value="main warehouse">{t('equipment.filters.warehouse')}</option>
              <option value="machine shop">{t('equipment.filters.machineShop')}</option>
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
              <option value="cnc">{t('equipment.filters.cnc')}</option>
              <option value="conveyor">{t('equipment.filters.conveyors')}</option>
              <option value="hvac">{t('equipment.filters.hvac')}</option>
              <option value="pumps">{t('equipment.filters.pumps')}</option>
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
              <option value="Operational">{t('equipment.filters.operational')}</option>
              <option value="Maintenance">{t('equipment.filters.maintenance')}</option>
              <option value="Out of Service">{t('equipment.filters.outOfService')}</option>
            </select>
          </div>
        </div>

        {/* View toggle */}
        <div className="flex items-center gap-2 w-full lg:w-auto justify-end border-t border-border-light lg:border-none pt-3 lg:pt-0">
          <span className="text-[11px] font-semibold text-secondary mr-1">{t('equipment.view')}</span>
          <button
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded transition-colors cursor-pointer ${viewMode === 'table' ? 'bg-surface-container-low text-primary border border-border-light' : 'text-outline-variant hover:bg-surface-container-low'}`}
          >
            <List className="w-5 h-5" />
          </button>
          <button
            onClick={() => setViewMode('grid')}
            className={`p-1.5 rounded transition-colors cursor-pointer ${viewMode === 'grid' ? 'bg-surface-container-low text-primary border border-border-light' : 'text-outline-variant hover:bg-surface-container-low'}`}
          >
            <LayoutGrid className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ─── Data Table (exact structure from screen) ─── */}
      {viewMode === 'table' ? (
        <div className="bg-surface-container-lowest dark:bg-card-dark border border-border-light dark:border-border-dark rounded-xl overflow-hidden shadow-soft">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[800px]">
              <thead>
                <tr className="bg-bg-light dark:bg-slate-900 border-b border-border-light">
                  <th className="py-3 px-4 text-[11px] font-bold text-secondary uppercase tracking-wider">{t('equipment.table.equipmentInfo')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-secondary uppercase tracking-wider">{t('equipment.table.code')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-secondary uppercase tracking-wider">{t('equipment.table.category')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-secondary uppercase tracking-wider">{t('equipment.table.location')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-secondary uppercase tracking-wider">{t('equipment.table.status')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-secondary uppercase tracking-wider text-right">{t('equipment.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="text-sm divide-y divide-border-light">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center">
                      <Spinner size="md" />
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-secondary text-xs">
                      {t('common.noData')}
                    </td>
                  </tr>
                ) : (
                  filtered.map((eq) => (
                    <tr
                      key={eq.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors group ${String(eq.status).toUpperCase() === 'DECOMMISSIONED' ? 'opacity-60 bg-slate-50/50 dark:bg-slate-900/20' : ''}`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-surface-container-low border border-border-light flex items-center justify-center shrink-0 text-lg">
                            ⚙️
                          </div>
                          <div>
                            <p className={`text-xs font-bold text-on-surface dark:text-white ${String(eq.status).toUpperCase() === 'DECOMMISSIONED' ? 'line-through' : ''}`}>
                              {eq.name}
                            </p>
                            <p className="text-secondary text-[11px] mt-0.5">Brand: {eq.brand || 'N/A'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-on-surface font-mono text-xs">{eq.code || `EQ-${eq.id}`}</td>
                      <td className="py-3 px-4 text-on-surface text-xs">
                        {categories.find((c) => c.id === eq.category_id)?.name || 'General'}
                      </td>
                      <td className="py-3 px-4 text-secondary text-xs">{eq.location || 'Planta Principal'}</td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-semibold ${statusStyles[eq.status] || 'bg-slate-100 text-slate-700'}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${StatusDot[eq.status] || 'bg-slate-400'}`} />
                          {t(getStatusLabelKey(eq.status))}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => openViewModal(eq)}
                            className="p-1.5 text-outline hover:text-primary transition-colors rounded hover:bg-surface-container-low cursor-pointer"
                            title={t('common.viewDetails')}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openEditModal(eq)}
                            className="p-1.5 text-outline hover:text-primary transition-colors rounded hover:bg-surface-container-low cursor-pointer"
                            title={t('common.edit')}
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleActive(eq)}
                            className={`p-1.5 text-outline transition-colors rounded hover:bg-surface-container-low cursor-pointer ${eq.status === 'DECOMMISSIONED' ? 'hover:text-success' : 'hover:text-danger'}`}
                            title={eq.status === 'DECOMMISSIONED' ? 'Activar' : 'Inactivar'}
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination — exact from screen */}
          <div className="px-4 py-3 border-t border-border-light flex items-center justify-between bg-surface-container-lowest dark:bg-card-dark">
            <p className="text-xs text-secondary">
              {t('equipment.pagination.showing')} 1 {t('equipment.pagination.to')} {filtered.length} {t('equipment.pagination.of')} {filtered.length} {t('equipment.pagination.results')}
            </p>
          </div>
        </div>
      ) : (
        // Grid view
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((eq) => (
            <div key={eq.id} className={`bg-surface-container-lowest dark:bg-card-dark rounded-xl border border-border-light dark:border-border-dark shadow-soft p-4 flex flex-col gap-3 ${String(eq.status).toUpperCase() === 'DECOMMISSIONED' ? 'opacity-60' : ''}`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-surface-container-low border border-border-light flex items-center justify-center text-xl">⚙️</div>
                <div>
                  <p className={`text-xs font-bold text-on-surface dark:text-white ${String(eq.status).toUpperCase() === 'DECOMMISSIONED' ? 'line-through' : ''}`}>{eq.name}</p>
                  <p className="text-[11px] text-secondary">Brand: {eq.brand || 'N/A'}</p>
                </div>
              </div>
              <div className="text-[11px] text-secondary space-y-1">
                <div className="flex justify-between"><span className="font-semibold text-on-surface-variant">Code:</span> <span className="font-mono">{eq.code || `EQ-${eq.id}`}</span></div>
                <div className="flex justify-between"><span className="font-semibold text-on-surface-variant">Location:</span> <span>{eq.location || 'Planta Principal'}</span></div>
              </div>
              <span className={`self-start inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] font-semibold ${statusStyles[eq.status] || 'bg-slate-100 text-slate-700'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${StatusDot[eq.status] || 'bg-slate-400'}`} />{t(getStatusLabelKey(eq.status))}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Footer */}
      <footer className="flex flex-col md:flex-row justify-between items-center py-6 border-t border-border-light text-secondary text-xs">
        <div className="font-semibold text-on-surface mb-2 md:mb-0">© 2026 SmartMaintenance Industrial Solutions. All rights reserved.</div>
        <div className="flex gap-6">
          <a href="#" className="hover:text-primary transition-colors underline">Privacy Policy</a>
          <a href="#" className="hover:text-primary transition-colors">Terms of Service</a>
          <a href="#" className="hover:text-primary transition-colors">Contact Support</a>
        </div>
      </footer>

      {/* Equipment View / Create / Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={
          modalMode === 'view'
            ? 'Detalles de Equipo'
            : modalMode === 'edit'
            ? 'Editar Equipo'
            : 'Registrar Nuevo Equipo'
        }
      >
        {modalMode === 'view' && selectedEq ? (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className={`px-2 py-1 rounded text-xs font-bold ${statusStyles[selectedEq.status]}`}>
                {selectedEq.status}
              </span>
              <span className="text-xs text-secondary font-mono">{selectedEq.code}</span>
            </div>
            <div>
              <h3 className="text-base font-bold text-on-surface dark:text-white">{selectedEq.name}</h3>
              <p className="text-xs text-secondary mt-1">Marca: {selectedEq.brand || '—'} • Modelo: {selectedEq.model || '—'}</p>
            </div>
            <div className="grid grid-cols-2 gap-4 text-xs pt-3 border-t border-border-light">
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">Ubicación</span>
                <span className="text-on-surface dark:text-white">{selectedEq.location || '—'}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-secondary">Criticidad</span>
                <span className={`font-semibold ${selectedEq.criticality === 'HIGH' ? 'text-danger' : 'text-on-surface'}`}>
                  {selectedEq.criticality}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <Button variant="outline" onClick={() => setIsModalOpen(false)}>
                Cerrar
              </Button>
              <Button variant="primary" onClick={() => openEditModal(selectedEq)}>
                Editar Equipo
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveEquipment} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Código Equipo *</label>
                <input
                  type="text"
                  required
                  value={eqForm.code}
                  onChange={(e) => setEqForm({ ...eqForm, code: e.target.value })}
                  placeholder="CNC-001"
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Nombre Equipo *</label>
                <input
                  type="text"
                  required
                  value={eqForm.name}
                  onChange={(e) => setEqForm({ ...eqForm, name: e.target.value })}
                  placeholder="Torno Haas"
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Marca</label>
                <input
                  type="text"
                  value={eqForm.brand}
                  onChange={(e) => setEqForm({ ...eqForm, brand: e.target.value })}
                  placeholder="Haas"
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Modelo</label>
                <input
                  type="text"
                  value={eqForm.model}
                  onChange={(e) => setEqForm({ ...eqForm, model: e.target.value })}
                  placeholder="VF-2"
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">Ubicación</label>
              <input
                type="text"
                value={eqForm.location}
                onChange={(e) => setEqForm({ ...eqForm, location: e.target.value })}
                placeholder="Planta A"
                className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Criticidad</label>
                <select
                  value={eqForm.criticality}
                  onChange={(e) => setEqForm({ ...eqForm, criticality: e.target.value as Criticality })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="LOW">BAJA</option>
                  <option value="MEDIUM">MEDIA</option>
                  <option value="HIGH">ALTA</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Estado</label>
                <select
                  value={eqForm.status}
                  onChange={(e) => setEqForm({ ...eqForm, status: e.target.value as EquipmentStatus })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="ACTIVE">OPERACIONAL</option>
                  <option value="MAINTENANCE">EN MANTENIMIENTO</option>
                  <option value="OUT_OF_SERVICE">FUERA DE SERVICIO</option>
                  <option value="DECOMMISSIONED">INACTIVO / DESMANTELADO</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" type="button" onClick={() => setIsModalOpen(false)}>
                Cancelar
              </Button>
              <Button variant="primary" type="submit">
                {modalMode === 'edit' ? 'Guardar Cambios' : 'Registrar Equipo'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
