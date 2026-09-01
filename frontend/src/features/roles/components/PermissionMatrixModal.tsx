import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Shield, CheckSquare, Square, Loader2, X, Check } from 'lucide-react';
import { Role, PermissionModule, Permission } from '../../../types/domain';
import { rolesApi, permissionsApi } from '../../../lib/api/services';
import { useToast } from '../../../app/providers/ToastProvider';

interface PermissionMatrixModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: Role | null;
  onSaveSuccess?: () => void;
}

const DEFAULT_MODULES: PermissionModule[] = [
  { id: 1, code: 'USERS', name: 'Personal y Usuarios' },
  { id: 2, code: 'ROLES', name: 'Roles y Permisos' },
  { id: 3, code: 'EQUIPMENT', name: 'Inventario y Fichas Técnicas' },
  { id: 4, code: 'MAINTENANCE', name: 'Planes y Calendario Preventivo' },
  { id: 5, code: 'WORK_ORDERS', name: 'Órdenes de Trabajo' },
  { id: 6, code: 'REPORTS', name: 'Reportes y Métricas' },
  { id: 7, code: 'INCIDENTS', name: 'Gestión de Incidentes' },
  { id: 8, code: 'SIGNATURES', name: 'Firmas y Aprobaciones' },
];

export const PermissionMatrixModal: React.FC<PermissionMatrixModalProps> = ({
  isOpen,
  onClose,
  role,
  onSaveSuccess,
}) => {
  const { t } = useTranslation();
  let success = (_msg: string) => {};
  let toastError = (_msg: string) => {};
  try {
    const toast = useToast();
    success = toast.success;
    toastError = toast.error;
  } catch {
    // Fallback if rendered outside ToastProvider
  }

  const [modules, setModules] = useState<PermissionModule[]>(DEFAULT_MODULES);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selectedPermIds, setSelectedPermIds] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen || !role) return;

    const loadCatalogAndRolePermissions = async () => {
      try {
        setIsLoading(true);
        const [modRes, permRes, assignedRes] = await Promise.allSettled([
          permissionsApi.getModules(),
          permissionsApi.getAll(),
          rolesApi.getPermissions(role.id),
        ]);

        const loadedModules =
          modRes.status === 'fulfilled' && modRes.value.length > 0
            ? modRes.value
            : DEFAULT_MODULES;
        setModules(loadedModules);

        let allPerms: Permission[] = [];
        if (permRes.status === 'fulfilled' && permRes.value.length > 0) {
          allPerms = permRes.value;
        } else {
          // Generate fallback permissions list for all 8 modules
          let pid = 1;
          loadedModules.forEach((m) => {
            ['READ', 'WRITE', 'DELETE', 'APPROVE'].forEach((act) => {
              allPerms.push({
                id: pid++,
                module_id: m.id,
                code: `${m.code}_${act}`,
                read: act === 'READ',
                write: act === 'WRITE',
                delete: act === 'DELETE',
                approve: act === 'APPROVE',
              });
            });
          });
        }
        setPermissions(allPerms);

        if (assignedRes.status === 'fulfilled' && assignedRes.value.length > 0) {
          setSelectedPermIds(assignedRes.value.map((p: Permission) => p.id));
        } else {
          // Default selection based on role if no permissions currently assigned
          const defaultRolePermMap: Record<string, string[]> = {
            OWNER: ['USERS_ALL', 'ROLES_ALL', 'EQUIPMENT_ALL', 'MAINTENANCE_ALL', 'WORK_ORDERS_ALL', 'REPORTS_ALL', 'INCIDENTS_ALL', 'SIGNATURES_ALL'],
            ADMIN: ['USERS_ALL', 'ROLES_READ', 'EQUIPMENT_ALL', 'MAINTENANCE_ALL', 'WORK_ORDERS_ALL', 'REPORTS_ALL', 'INCIDENTS_ALL', 'SIGNATURES_ALL'],
            WORKSHOP_MANAGER: ['USERS_READ', 'ROLES_READ', 'EQUIPMENT_WRITE', 'MAINTENANCE_APPROVE', 'WORK_ORDERS_APPROVE', 'REPORTS_ALL', 'INCIDENTS_APPROVE', 'SIGNATURES_APPROVE'],
            SUPERVISOR: ['USERS_READ', 'EQUIPMENT_READ', 'MAINTENANCE_WRITE', 'WORK_ORDERS_APPROVE', 'REPORTS_READ', 'INCIDENTS_APPROVE', 'SIGNATURES_APPROVE'],
            FIELD_TECHNICIAN: ['EQUIPMENT_READ', 'MAINTENANCE_READ', 'WORK_ORDERS_WRITE', 'REPORTS_READ', 'INCIDENTS_WRITE', 'SIGNATURES_WRITE'],
            OPERATOR: ['EQUIPMENT_READ', 'MAINTENANCE_READ', 'WORK_ORDERS_READ', 'INCIDENTS_WRITE'],
            EXTERNAL_CLIENT: ['EQUIPMENT_READ', 'MAINTENANCE_READ', 'WORK_ORDERS_READ', 'REPORTS_READ', 'INCIDENTS_READ', 'SIGNATURES_READ'],
          };

          const matchedCodes = defaultRolePermMap[role.code] || [];
          const matchedIds = allPerms
            .filter((p) => matchedCodes.includes(p.code))
            .map((p) => p.id);

          setSelectedPermIds(matchedIds);
        }
      } catch (err: any) {
        console.warn('Fallback loading permissions catalog:', err);
      } finally {
        setIsLoading(false);
      }
    };

    loadCatalogAndRolePermissions();
  }, [isOpen, role]);

  if (!isOpen || !role) return null;

  // Resolve permission for a given module and action safely
  const getModulePermission = (mod: PermissionModule, action: 'READ' | 'WRITE' | 'DELETE' | 'APPROVE'): Permission => {
    // 1. Check in all permissions by code pattern or flags
    const matched =
      permissions.find((p) => p.code === `${mod.code}_${action}`) ||
      permissions.find((p) => p.code.toUpperCase().endsWith(`_${action}`) && (p.module_id === mod.id || p.code.startsWith(mod.code))) ||
      permissions.find((p) => p.module_id === mod.id && (action === 'READ' ? p.read : action === 'WRITE' ? p.write : action === 'DELETE' ? p.delete : p.approve));

    if (matched) return matched;

    // 2. Synthesize virtual permission entry
    return {
      id: mod.id * 100 + (action === 'READ' ? 1 : action === 'WRITE' ? 2 : action === 'DELETE' ? 3 : 4),
      module_id: mod.id,
      code: `${mod.code}_${action}`,
      read: action === 'READ',
      write: action === 'WRITE',
      delete: action === 'DELETE',
      approve: action === 'APPROVE',
    };
  };

  const togglePermission = (permId: number) => {
    setSelectedPermIds((prev) =>
      prev.includes(permId) ? prev.filter((id) => id !== permId) : [...prev, permId]
    );
  };

  const handleSelectAll = () => {
    const allIds: number[] = [];
    modules.forEach((mod) => {
      (['READ', 'WRITE', 'DELETE', 'APPROVE'] as const).forEach((act) => {
        const p = getModulePermission(mod, act);
        allIds.push(p.id);
      });
    });
    setSelectedPermIds(Array.from(new Set(allIds)));
  };

  const handleDeselectAll = () => {
    setSelectedPermIds([]);
  };

  const handleToggleModuleAll = (mod: PermissionModule) => {
    const modPermIds = (['READ', 'WRITE', 'DELETE', 'APPROVE'] as const).map(
      (act) => getModulePermission(mod, act).id
    );
    const allSelected = modPermIds.every((id) => selectedPermIds.includes(id));

    if (allSelected) {
      setSelectedPermIds((prev) => prev.filter((id) => !modPermIds.includes(id)));
    } else {
      setSelectedPermIds((prev) => Array.from(new Set([...prev, ...modPermIds])));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      await rolesApi.assignPermissions(role.id, selectedPermIds);
      success(t('rolesPage.matrix.saveSuccess', { name: role.name, defaultValue: `Matriz de permisos para "${role.name}" guardada exitosamente` }));
      if (onSaveSuccess) onSaveSuccess();
      onClose();
    } catch (err: any) {
      toastError(err?.message || t('rolesPage.messages.saveError', { defaultValue: 'Error al guardar los permisos del rol' }));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      data-testid="permission-matrix-modal"
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-4xl my-8 overflow-hidden font-sans">
        {/* Header */}
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  {t('rolesPage.matrix.title', { name: role.name, defaultValue: `Matriz de Permisos: ${role.name}` })}
                </h2>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 uppercase">
                  {role.code}
                </span>
                {role.system && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                    {t('rolesPage.table.system', { defaultValue: 'Sistema' })}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {role.description || t('rolesPage.matrix.subtitle', { defaultValue: 'Configura el acceso granular de lectura, escritura, eliminación y aprobación.' })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg transition cursor-pointer"
            data-testid="close-perm-matrix-modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-5">
          {/* Controls bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-700 dark:text-slate-300">
                {t('rolesPage.matrix.activePerms', { defaultValue: 'Permisos Activos:' })}
              </span>
              <span className="px-2 py-0.5 rounded-full font-black text-xs bg-blue-600 text-white" data-testid="active-perms-counter">
                {selectedPermIds.length}
              </span>
              <span className="text-slate-400 text-[11px]">
                {t('rolesPage.matrix.ofAvailable', { total: modules.length * 4, defaultValue: `de ${modules.length * 4} disponibles` })}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-xs cursor-pointer"
                data-testid="select-all-perms-btn"
              >
                {t('rolesPage.matrix.selectAll', { defaultValue: 'Seleccionar Todos' })}
              </button>
              <button
                type="button"
                onClick={handleDeselectAll}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-xs cursor-pointer"
                data-testid="deselect-all-perms-btn"
              >
                {t('rolesPage.matrix.deselectAll', { defaultValue: 'Deseleccionar Todos' })}
              </button>
            </div>
          </div>

          {/* Module Matrix Table */}
          {isLoading ? (
            <div className="py-12 flex justify-center items-center">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full text-xs text-left" data-testid="permission-matrix-table">
                  <thead className="bg-slate-100 dark:bg-slate-800/80 sticky top-0 z-10 text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wider text-[10px] border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-3.5 min-w-[200px]">{t('rolesPage.matrix.moduleResource', { defaultValue: 'Módulo / Recurso' })}</th>
                      <th className="p-3.5 text-center min-w-[100px]">{t('rolesPage.matrix.read', { defaultValue: 'Lectura' })}</th>
                      <th className="p-3.5 text-center min-w-[100px]">{t('rolesPage.matrix.write', { defaultValue: 'Escritura' })}</th>
                      <th className="p-3.5 text-center min-w-[100px]">{t('rolesPage.matrix.delete', { defaultValue: 'Eliminación' })}</th>
                      <th className="p-3.5 text-center min-w-[100px]">{t('rolesPage.matrix.approve', { defaultValue: 'Aprobación' })}</th>
                      <th className="p-3.5 text-center min-w-[90px]">{t('rolesPage.matrix.all', { defaultValue: 'Todo' })}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {modules.map((mod) => {
                      const readPerm = getModulePermission(mod, 'READ');
                      const writePerm = getModulePermission(mod, 'WRITE');
                      const deletePerm = getModulePermission(mod, 'DELETE');
                      const approvePerm = getModulePermission(mod, 'APPROVE');

                      const isReadChecked = selectedPermIds.includes(readPerm.id);
                      const isWriteChecked = selectedPermIds.includes(writePerm.id);
                      const isDeleteChecked = selectedPermIds.includes(deletePerm.id);
                      const isApproveChecked = selectedPermIds.includes(approvePerm.id);

                      const allModIds = [readPerm.id, writePerm.id, deletePerm.id, approvePerm.id];
                      const isModAllChecked = allModIds.every((id) => selectedPermIds.includes(id));

                      return (
                        <tr
                          key={mod.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                          data-testid={`module-perm-row-${mod.code.toLowerCase()}`}
                        >
                          <td className="p-3.5 font-bold text-slate-800 dark:text-slate-200">
                            <div>{mod.name}</div>
                            <span className="font-mono text-[9px] font-semibold text-slate-400">{mod.code}</span>
                          </td>

                          {/* READ Checkbox */}
                          <td className="p-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => togglePermission(readPerm.id)}
                              className={`inline-flex items-center justify-center p-2 rounded-xl border transition cursor-pointer ${
                                isReadChecked
                                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 dark:border-blue-700 text-blue-600 dark:text-blue-400 shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-300 hover:text-slate-500 hover:border-slate-300'
                              }`}
                              data-testid={`checkbox-${mod.code.toLowerCase()}-read`}
                              title={`${t('rolesPage.matrix.read', { defaultValue: 'Lectura' })} (${mod.code})`}
                            >
                              {isReadChecked ? <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" /> : <Square className="w-4 h-4 text-slate-400" />}
                            </button>
                          </td>

                          {/* WRITE Checkbox */}
                          <td className="p-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => togglePermission(writePerm.id)}
                              className={`inline-flex items-center justify-center p-2 rounded-xl border transition cursor-pointer ${
                                isWriteChecked
                                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 dark:border-blue-700 text-blue-600 dark:text-blue-400 shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-300 hover:text-slate-500 hover:border-slate-300'
                              }`}
                              data-testid={`checkbox-${mod.code.toLowerCase()}-write`}
                              title={`${t('rolesPage.matrix.write', { defaultValue: 'Escritura' })} (${mod.code})`}
                            >
                              {isWriteChecked ? <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" /> : <Square className="w-4 h-4 text-slate-400" />}
                            </button>
                          </td>

                          {/* DELETE Checkbox */}
                          <td className="p-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => togglePermission(deletePerm.id)}
                              className={`inline-flex items-center justify-center p-2 rounded-xl border transition cursor-pointer ${
                                isDeleteChecked
                                  ? 'bg-red-50 dark:bg-red-950/50 border-red-400 dark:border-red-700 text-red-600 dark:text-red-400 shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-300 hover:text-slate-500 hover:border-slate-300'
                              }`}
                              data-testid={`checkbox-${mod.code.toLowerCase()}-delete`}
                              title={`${t('rolesPage.matrix.delete', { defaultValue: 'Eliminación' })} (${mod.code})`}
                            >
                              {isDeleteChecked ? <CheckSquare className="w-4 h-4 text-red-600 dark:text-red-400" /> : <Square className="w-4 h-4 text-slate-400" />}
                            </button>
                          </td>

                          {/* APPROVE Checkbox */}
                          <td className="p-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => togglePermission(approvePerm.id)}
                              className={`inline-flex items-center justify-center p-2 rounded-xl border transition cursor-pointer ${
                                isApproveChecked
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-300 hover:text-slate-500 hover:border-slate-300'
                              }`}
                              data-testid={`checkbox-${mod.code.toLowerCase()}-approve`}
                              title={`${t('rolesPage.matrix.approve', { defaultValue: 'Aprobación' })} (${mod.code})`}
                            >
                              {isApproveChecked ? <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Square className="w-4 h-4 text-slate-400" />}
                            </button>
                          </td>

                          {/* TOGGLE ALL IN MODULE */}
                          <td className="p-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleModuleAll(mod)}
                              className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                                isModAllChecked
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                              }`}
                              data-testid={`btn-toggle-all-${mod.code.toLowerCase()}`}
                            >
                              {isModAllChecked ? t('rolesPage.matrix.allOn', { defaultValue: 'Todo ON' }) : t('rolesPage.matrix.allOff', { defaultValue: 'Todos' })}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              {t('rolesPage.matrix.cancel', { defaultValue: 'Cancelar' })}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl text-xs font-black bg-blue-600 hover:bg-blue-700 text-white shadow-md hover:shadow-lg transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              data-testid="save-permissions-matrix-btn"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {t('rolesPage.matrix.saveMatrix', { defaultValue: 'Guardar Matriz de Permisos' })}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
