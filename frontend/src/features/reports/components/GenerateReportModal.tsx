import React, { useState, useEffect, useMemo, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate, formatNumber, enumLabel } from '../../../lib/utils/formatters';
import { equipmentApi, reportsApi, companyApi } from '../../../lib/api/services';
import { Equipment, ReportGenerateRequest, ReportPreviewData, ReportItem, Company } from '../../../types/domain';
import { useToast } from '../../../app/providers/ToastProvider';
import { useApiErrorToast } from '../../../lib/api/apiErrors';
import { useReportDownloadErrorToast } from '../downloadError';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Badge } from '../../../components/ui/Badge';
import { Spinner } from '../../../components/ui/FeedbackStates';
import {
  FileText,
  Calendar,
  Layers,
  CheckSquare,
  Search,
  Eye,
  Download,
  AlertTriangle,
  Building2,
  X,
} from 'lucide-react';
import { useDialog } from '../../../lib/ui/useDialog';

interface GenerateReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReportGenerated: (report: ReportItem) => void;
}

/** File formats: technical names, the same in every language. */
const EXPORT_FORMATS = ['PDF', 'XLSX', 'CSV'] as const;

/** Report sections; each label is reports.sections.<id>. */
const AVAILABLE_SECTIONS = [
  'summary',
  'equipment',
  'maintenance',
  'pending_maintenance',
  'technicians',
  'approvals_signatures',
  'evidence',
  'history',
  'metrics',
  'charts',
  'audit',
].map((id) => ({ id }));

export const GenerateReportModal: React.FC<GenerateReportModalProps> = ({
  isOpen,
  onClose,
  onReportGenerated,
}) => {
  const { t } = useTranslation();
  const { success } = useToast();
  const showApiError = useApiErrorToast();
  const showDownloadError = useReportDownloadErrorToast();

  const [company, setCompany] = useState<Company | null>(null);
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  // Form State
  const [selectedEqIds, setSelectedEqIds] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [criticalityFilter, setCriticalityFilter] = useState<string>('ALL');

  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().split('T')[0]);

  const [selectedSections, setSelectedSections] = useState<string[]>([
    'summary',
    'equipment',
    'maintenance',
    'technicians',
    'approvals_signatures',
    'charts',
    'metrics',
  ]);

  const [format, setFormat] = useState<'PDF' | 'XLSX' | 'CSV'>('PDF');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Preview State
  const [previewData, setPreviewData] = useState<ReportPreviewData | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const loadData = async () => {
      setIsLoading(true);
      try {
        const [comp, eqList] = await Promise.all([
          companyApi.getMyCompany().catch(() => null),
          equipmentApi.getAll().catch(() => []),
        ]);
        if (comp) setCompany(comp);
        setEquipments(eqList);
        setSelectedEqIds(eqList.map((e) => e.id));
      } catch (err) {
        showApiError(err);
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, [isOpen]);

  // Filtered equipments in UI
  const filteredEquipments = useMemo(() => {
    return equipments.filter((eq) => {
      const matchesSearch =
        eq.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        eq.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (eq.location && eq.location.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (eq.brand && eq.brand.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesStatus = statusFilter === 'ALL' || eq.status === statusFilter;
      const matchesCriticality = criticalityFilter === 'ALL' || eq.criticality === criticalityFilter;

      return matchesSearch && matchesStatus && matchesCriticality;
    });
  }, [equipments, searchQuery, statusFilter, criticalityFilter]);

  // Handlers for Selection
  const handleSelectAll = () => {
    setSelectedEqIds(equipments.map((e) => e.id));
    setValidationError(null);
  };

  const handleDeselectAll = () => {
    setSelectedEqIds([]);
  };

  const handleToggleEquipment = (id: number) => {
    setSelectedEqIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setValidationError(null);
  };

  const handleToggleSection = (sectionId: string) => {
    setSelectedSections((prev) =>
      prev.includes(sectionId) ? prev.filter((s) => s !== sectionId) : [...prev, sectionId]
    );
  };

  // Date Preset Handlers
  const handleApplyPreset = (days: number | 'year') => {
    const end = new Date();
    const start = new Date();
    if (days === 'year') {
      start.setMonth(0, 1);
    } else {
      start.setDate(end.getDate() - days);
    }
    setStartDate(start.toISOString().split('T')[0]);
    setEndDate(end.toISOString().split('T')[0]);
    setValidationError(null);
  };

  // Validation
  const validateForm = (): boolean => {
    if (selectedEqIds.length === 0) {
      setValidationError(t('reports.modal.errorNoEquipment'));
      return false;
    }
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      setValidationError(t('reports.modal.errorDates'));
      return false;
    }
    setValidationError(null);
    return true;
  };

  // Handle Preview Request
  const handlePreview = async () => {
    if (!validateForm()) return;
    setIsPreviewLoading(true);
    try {
      const payload: ReportGenerateRequest = {
        type: 'MAINTENANCE_REPORT',
        format,
        equipment_ids: selectedEqIds,
        // An empty date input means "no bound": omit it ("" is not a date, C-09).
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        sections: selectedSections,
      };
      const res = await reportsApi.preview(payload);
      setPreviewData(res);
      setShowPreviewModal(true);
    } catch (err) {
      showApiError(err);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  // Handle Report Generation
  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!validateForm()) return;

    setIsGenerating(true);
    let generated: ReportItem;
    try {
      const payload: ReportGenerateRequest = {
        type: 'MAINTENANCE_REPORT',
        format,
        equipment_ids: selectedEqIds,
        // An empty date input means "no bound": omit it ("" is not a date, C-09).
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        sections: selectedSections,
      };
      generated = await reportsApi.generate(payload);
    } catch (err) {
      showApiError(err);
      setIsGenerating(false);
      return;
    }

    onReportGenerated(generated);
    success(t('reports.generatedOk', { format }), t('reports.generatedTitle'));
    setShowPreviewModal(false);
    setIsGenerating(false);
    onClose();

    // The report already exists: the automatic download runs on its own, outside the
    // generating state, so a slow or failed download neither keeps the modal open
    // (pressing Generate again would duplicate the report) nor toggles the state of a
    // later generation. The user can retry from the list.
    reportsApi.download(generated.id).catch(showDownloadError);
  };

  // Escape, focus trap and focus return shared with every dialog (C-23).
  const dialogTitleId = useId();
  const dialogRef = useDialog<HTMLDivElement>(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={dialogTitleId} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto">
      <div className="bg-surface-container-lowest dark:bg-card-dark rounded-2xl shadow-2xl border border-border-light dark:border-slate-800 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden my-6">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border-light dark:border-slate-800 flex items-center justify-between bg-surface-bright dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary dark:text-brand-300">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h2 id={dialogTitleId} className="text-lg font-bold text-on-surface dark:text-bone">
                {t('reports.modal.title')}
              </h2>
              <p className="text-xs text-secondary flex items-center gap-2 mt-0.5">
                <Building2 className="w-3.5 h-3.5" />
                <span>{t('reports.modal.company')}: <strong>{company?.name ?? ''}</strong></span>
                {company?.nit && <span className="opacity-75">• NIT: {company.nit}</span>}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-secondary hover:text-on-surface dark:hover:text-bone hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Validation Alert */}
          {validationError && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-3 text-rose-800 dark:text-rose-300 text-xs font-semibold animate-in shake duration-200">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{validationError}</span>
            </div>
          )}

          {/* 1. SELECCIÓN DE EQUIPOS */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-primary dark:text-brand-300" />
                <h3 className="text-sm font-bold text-on-surface dark:text-bone">
                  {t('reports.modal.equipmentTitle')}
                </h3>
                <span
                  data-testid="selected-count-badge"
                  className={`text-xs px-2.5 py-0.5 rounded-full font-bold transition-colors ${
                    selectedEqIds.length > 0
                      ? 'bg-primary/10 text-primary dark:text-brand-300 border border-primary/20'
                      : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                  }`}
                >
                  {t('reports.modal.selectedCount', { count: selectedEqIds.length })}
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleSelectAll}
                  className="text-xs text-primary dark:text-brand-300 hover:text-primary-focus h-8 px-2"
                >
                  {t('reports.modal.selectAll')}
                </Button>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleDeselectAll}
                  className="text-xs text-secondary hover:text-on-surface h-8 px-2"
                >
                  {t('reports.modal.deselectAll')}
                </Button>
              </div>
            </div>

            {/* Equipment Filters Toolbar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-xl border border-border-light dark:border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-secondary" />
                <input
                  type="text"
                  placeholder={t('reports.modal.searchPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-surface dark:bg-card-dark border border-border-light dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="ALL">{t('reports.modal.allStatuses')}</option>
                <option value="ACTIVE">{t('common.status.ACTIVE')}</option>
                <option value="MAINTENANCE">{t('common.status.MAINTENANCE')}</option>
                <option value="OUT_OF_SERVICE">{t('common.status.OUT_OF_SERVICE')}</option>
              </select>

              <select
                value={criticalityFilter}
                onChange={(e) => setCriticalityFilter(e.target.value)}
                className="bg-surface dark:bg-card-dark border border-border-light dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="ALL">{t('reports.modal.allCriticalities')}</option>
                <option value="HIGH">{t('common.status.HIGH')}</option>
                <option value="MEDIUM">{t('common.status.MEDIUM')}</option>
                <option value="LOW">{t('common.status.LOW')}</option>
              </select>
            </div>

            {/* Equipment Scrollable List */}
            <div className="border border-border-light dark:border-slate-800 rounded-xl overflow-hidden max-h-56 overflow-y-auto divide-y divide-border-light dark:divide-slate-800/60 bg-surface dark:bg-slate-900/30">
              {isLoading ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2">
                  <Spinner size="md" />
                  <span className="text-xs text-secondary">{t('reports.modal.loadingEquipment')}</span>
                </div>
              ) : filteredEquipments.length === 0 ? (
                <div className="py-8 text-center text-xs text-secondary">
                  {t('reports.modal.noMatches')}
                </div>
              ) : (
                filteredEquipments.map((eq) => {
                  const isSelected = selectedEqIds.includes(eq.id);
                  return (
                    <label
                      key={eq.id}
                      className={`p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-primary/5 hover:bg-primary/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 opacity-75'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleEquipment(eq.id)}
                          className="w-4 h-4 rounded text-primary dark:text-brand-300 focus:ring-primary/20 cursor-pointer accent-primary"
                        />
                        <div className="truncate">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-on-surface dark:text-bone">
                              {eq.code}
                            </span>
                            <span className="text-xs text-secondary truncate">
                              {eq.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-secondary flex items-center gap-3 mt-0.5">
                            <span>{t('reports.modal.location')}: <strong>{eq.location || t('common.noLocation')}</strong></span>
                            {eq.brand && <span>{t('reports.modal.brand')}: {eq.brand}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            eq.criticality === 'HIGH'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                              : eq.criticality === 'MEDIUM'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-bone-300'
                          }`}
                        >
                          {enumLabel(eq.criticality)}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            eq.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                              : eq.status === 'MAINTENANCE'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                          }`}
                        >
                          {enumLabel(eq.status)}
                        </span>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* 2. FILTROS TEMPORALES */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary dark:text-brand-300" />
              <h3 className="text-sm font-bold text-on-surface dark:text-bone">
                {t('reports.modal.periodTitle')}
              </h3>
            </div>

            {/* Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-secondary font-medium mr-1">{t('reports.modal.quick')}:</span>
              <button
                type="button"
                onClick={() => handleApplyPreset(7)}
                className="text-xs px-2.5 py-1 rounded-lg border border-border-light dark:border-slate-800 bg-surface dark:bg-card-dark hover:border-primary text-secondary hover:text-primary dark:hover:text-brand-200 transition-colors"
              >
                {t('reports.modal.last7')}
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset(30)}
                className="text-xs px-2.5 py-1 rounded-lg border border-border-light dark:border-slate-800 bg-surface dark:bg-card-dark hover:border-primary text-secondary hover:text-primary dark:hover:text-brand-200 transition-colors"
              >
                {t('reports.modal.last30')}
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset(90)}
                className="text-xs px-2.5 py-1 rounded-lg border border-border-light dark:border-slate-800 bg-surface dark:bg-card-dark hover:border-primary text-secondary hover:text-primary dark:hover:text-brand-200 transition-colors"
              >
                {t('reports.modal.last3m')}
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset(180)}
                className="text-xs px-2.5 py-1 rounded-lg border border-border-light dark:border-slate-800 bg-surface dark:bg-card-dark hover:border-primary text-secondary hover:text-primary dark:hover:text-brand-200 transition-colors"
              >
                {t('reports.modal.last6m')}
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset('year')}
                className="text-xs px-2.5 py-1 rounded-lg border border-border-light dark:border-slate-800 bg-surface dark:bg-card-dark hover:border-primary text-secondary hover:text-primary dark:hover:text-brand-200 transition-colors"
              >
                {t('reports.modal.thisYear')}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label={t('reports.modal.startDate')}
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setValidationError(null);
                }}
              />
              <Input
                label={t('reports.modal.endDate')}
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setValidationError(null);
                }}
              />
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-on-surface dark:text-bone">
                  {t('reports.modal.format')}
                </label>
                <select
                  data-testid="report-format-select"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as 'PDF' | 'XLSX' | 'CSV')}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all cursor-pointer"
                >
                  {EXPORT_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 3. SECCIONES A INCLUIR */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-primary dark:text-brand-300" />
                <h3 className="text-sm font-bold text-on-surface dark:text-bone">
                  {t('reports.modal.sectionsTitle')}
                </h3>
              </div>
              <span className="text-xs text-secondary">
                {t('reports.modal.sectionsCount', { selected: selectedSections.length, total: AVAILABLE_SECTIONS.length })}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {AVAILABLE_SECTIONS.map((sec) => {
                const isChecked = selectedSections.includes(sec.id);
                return (
                  <label
                    key={sec.id}
                    className={`p-2.5 rounded-xl border flex items-center gap-2.5 cursor-pointer text-xs transition-all ${
                      isChecked
                        ? 'bg-primary/5 border-primary/30 text-on-surface dark:text-bone font-medium'
                        : 'bg-surface dark:bg-card-dark border-border-light dark:border-slate-800 text-secondary'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleSection(sec.id)}
                      className="w-3.5 h-3.5 rounded text-primary dark:text-brand-300 focus:ring-primary/20 cursor-pointer accent-primary"
                    />
                    <span>{t(`reports.sections.${sec.id}`)}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-border-light dark:border-slate-800 bg-surface-bright dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-secondary">
            {selectedEqIds.length > 0 ? (
              <span>{t('reports.modal.willProcess', { count: selectedEqIds.length })}</span>
            ) : (
              <span className="text-rose-500 font-semibold">{t('reports.modal.selectToContinue')}</span>
            )}
          </div>

          <div className="flex items-center gap-2.5 justify-end">
            <Button variant="outline" size="sm" onClick={onClose} disabled={isGenerating}>
              {t('common.cancel')}
            </Button>

            <Button
              data-testid="preview-report-btn"
              variant="outline"
              size="sm"
              onClick={handlePreview}
              isLoading={isPreviewLoading}
              disabled={isGenerating}
              className="flex items-center gap-1.5 border-primary/30 text-primary dark:text-brand-300 hover:bg-primary/5"
            >
              <Eye className="w-4 h-4" />
              <span>{t('reports.modal.preview')}</span>
            </Button>

            <Button
              data-testid="generate-report-submit-btn"
              variant="primary"
              size="sm"
              onClick={() => handleGenerate()}
              isLoading={isGenerating}
              className="flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>{t('reports.modal.generate', { format })}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* LIVE PREVIEW MODAL */}
      {showPreviewModal && previewData && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-surface-container-lowest dark:bg-card-dark rounded-2xl shadow-2xl border border-border-light dark:border-slate-800 w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-border-light dark:border-slate-800 flex items-center justify-between bg-surface-bright dark:bg-slate-900">
              <div className="flex items-center gap-2.5">
                <Eye className="w-5 h-5 text-primary dark:text-brand-300" />
                <h3 className="text-base font-bold text-on-surface dark:text-bone">
                  {t('reports.modal.previewTitle')}
                </h3>
              </div>
              <button
                onClick={() => setShowPreviewModal(false)}
                className="p-1 rounded-lg text-secondary hover:text-on-surface"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Top Banner */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-border-light dark:border-slate-800 flex flex-col sm:flex-row justify-between gap-4">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-secondary">{t('reports.modal.company')}</h4>
                  <div className="text-sm font-bold text-on-surface dark:text-bone">{previewData.company.name}</div>
                  <div className="text-xs text-secondary mt-0.5">NIT: {previewData.company.nit}</div>
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-secondary">{t('reports.modal.scope')}</h4>
                  <div className="text-sm font-bold text-primary dark:text-brand-300">{t('reports.modal.evaluated', { count: previewData.selected_equipment_count })}</div>
                  <div className="text-xs text-secondary mt-0.5">{previewData.period.start_date ? formatDate(previewData.period.start_date) : t('reports.openStart')} ~ {previewData.period.end_date ? formatDate(previewData.period.end_date) : t('reports.openEnd')}</div>
                </div>
              </div>

              {/* KPIs Grid */}
              <div>
                <h4 className="text-xs font-bold uppercase text-secondary tracking-wider mb-2">{t('reports.modal.kpis')}</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-surface border border-border-light dark:border-slate-800">
                    <span className="text-[11px] text-secondary">{t('reports.modal.totalOrders')}</span>
                    <div className="text-xl font-bold text-on-surface dark:text-bone">{previewData.summary_metrics.total_work_orders}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50">
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-300">{t('reports.modal.completedOrders')}</span>
                    <div className="text-xl font-bold text-emerald-800 dark:text-emerald-200">{previewData.summary_metrics.completed_work_orders}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50">
                    <span className="text-[11px] text-amber-700 dark:text-amber-300">{t('reports.modal.compliance')}</span>
                    <div className="text-xl font-bold text-amber-800 dark:text-amber-200">{previewData.summary_metrics.preventive_compliance_rate}%</div>
                  </div>
                  <div className="p-3 rounded-xl bg-surface border border-border-light dark:border-slate-800">
                    <span className="text-[11px] text-secondary">{t('reports.modal.mttr')}</span>
                    <div className="text-xl font-bold text-on-surface dark:text-bone">{previewData.summary_metrics.mttr_hours == null ? formatNumber(null) : t('supervisor.hoursValue', { value: formatNumber(previewData.summary_metrics.mttr_hours) })}</div>
                  </div>
                </div>
              </div>

              {/* Equipment Table Preview */}
              <div>
                <h4 className="text-xs font-bold uppercase text-secondary tracking-wider mb-2">{t('reports.modal.includedEquipment')}</h4>
                <div className="border border-border-light dark:border-slate-800 rounded-xl overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 dark:bg-slate-800/80 font-bold">
                      <tr>
                        <th className="p-2.5">{t('reports.modal.code')}</th>
                        <th className="p-2.5">{t('reports.modal.equipment')}</th>
                        <th className="p-2.5">{t('reports.modal.location')}</th>
                        <th className="p-2.5">{t('reports.modal.criticality')}</th>
                        <th className="p-2.5 text-center">{t('reports.modal.workOrders')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-light dark:divide-slate-800">
                      {previewData.equipment_summary.map((eq) => (
                        <tr key={eq.id}>
                          <td className="p-2.5 font-bold">{eq.code}</td>
                          <td className="p-2.5">{eq.name}</td>
                          <td className="p-2.5 text-secondary">{eq.location || t('common.noLocation')}</td>
                          <td className="p-2.5">
                            <Badge variant={eq.criticality === 'HIGH' ? 'danger' : 'default'}>{eq.criticality}</Badge>
                          </td>
                          <td className="p-2.5 text-center font-bold">{eq.work_orders_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-border-light dark:border-slate-800 bg-surface-bright dark:bg-slate-900 flex justify-end gap-2.5">
              <Button variant="outline" size="sm" onClick={() => setShowPreviewModal(false)}>
                {t('reports.modal.backToEdit')}
              </Button>
              <Button variant="primary" size="sm" onClick={() => handleGenerate()} isLoading={isGenerating}>
                <Download className="w-4 h-4 mr-1" />
                {t('reports.modal.confirmGenerate', { format })}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
