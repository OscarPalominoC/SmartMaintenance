import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Shield, CheckSquare, Square, Loader2, X, Check } from 'lucide-react';
import { Role, PermissionModule, Permission } from '../../../types/domain';
import { rolesApi, permissionsApi } from '../../../lib/api/services';
import { useToast } from '../../../app/providers/ToastProvider';
import { apiErrorMessage } from '../../../lib/api/apiErrors';

type MatrixAction = 'READ' | 'WRITE' | 'DELETE' | 'APPROVE';
const MATRIX_ACTIONS: MatrixAction[] = ['READ', 'WRITE', 'DELETE', 'APPROVE'];

interface PermissionMatrixModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: Role | null;
  onSaveSuccess?: () => void;
}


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

  const [modules, setModules] = useState<PermissionModule[]>([]);
  // Saving is only allowed when the real catalog AND the role's real assignment loaded (C-05).
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selectedPermIds, setSelectedPermIds] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen || !role) return;
    // Responses for a previous role (modal reopened for another one) must be ignored:
    // they would let one role's permissions be saved onto another.
    let cancelled = false;

    const loadCatalogAndRolePermissions = async () => {
      try {
        setIsLoading(true);
        setLoadFailed(false);
        const [modRes, permRes, assignedRes] = await Promise.allSettled([
          permissionsApi.getModules(),
          permissionsApi.getAll(),
          rolesApi.getPermissions(role.id),
        ]);
        if (cancelled) return;

        if (modRes.status !== 'fulfilled' || permRes.status !== 'fulfilled' || assignedRes.status !== 'fulfilled') {
          // Never invent modules/permission ids or pre-select defaults: a save from
          // that state would grant or wipe real permissions.
          setLoadFailed(true);
          return;
        }
        setModules(modRes.value);
        setPermissions(permRes.value);
        // The real assignment, even when empty.
        setSelectedPermIds(assignedRes.value.map((p: Permission) => p.id));
      } catch {
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    loadCatalogAndRolePermissions();
    return () => {
      cancelled = true;
    };
  }, [isOpen, role]);

  if (!isOpen || !role) return null;

  // Resolve permission for a given module and action safely
  const getModulePermission = (mod: PermissionModule, action: 'READ' | 'WRITE' | 'DELETE' | 'APPROVE'): Permission | null => {
    // 1. Check in all permissions by code pattern or flags
    const matched =
      permissions.find((p) => p.code === `${mod.code}_${action}`) ||
      permissions.find((p) => p.code.toUpperCase().endsWith(`_${action}`) && (p.module_id === mod.id || p.code.startsWith(mod.code))) ||
      permissions.find((p) => p.module_id === mod.id && (action === 'READ' ? p.read : action === 'WRITE' ? p.write : action === 'DELETE' ? p.delete : p.approve));

    // No synthesized "virtual" permission: a missing catalog entry is a disabled cell,
    // never an invented id that could be saved (C-05).
    return matched ?? null;
  };

  /** The module's catch-all permission (e.g. USERS_ALL, seeded for OWNER/ADMIN). */
  const getAllPermission = (mod: PermissionModule): Permission | null =>
    permissions.find((p) => p.code === `${mod.code}_ALL`) ?? null;

  /**
   * Server-side permissions are cumulative (X_WRITE also grants read, X_DELETE and
   * X_APPROVE also grant read+write): an action is granted by itself, by any action
   * that implies it, or by the module's *_ALL.
   */
  const IMPLIED_BY: Record<MatrixAction, MatrixAction[]> = {
    READ: ['READ', 'WRITE', 'DELETE', 'APPROVE'],
    WRITE: ['WRITE', 'DELETE', 'APPROVE'],
    DELETE: ['DELETE'],
    APPROVE: ['APPROVE'],
  };

  const isSelected = (perm: Permission | null): boolean => !!perm && selectedPermIds.includes(perm.id);

  const isCellChecked = (mod: PermissionModule, action: MatrixAction): boolean =>
    isSelected(getAllPermission(mod)) || IMPLIED_BY[action].some((a) => isSelected(getModulePermission(mod, a)));

  /**
   * Toggle one cell. Removing an action also removes every grant that implies it
   * (and *_ALL), so the saved selection really revokes the access shown as revoked.
   */
  const toggleCell = (mod: PermissionModule, action: MatrixAction) => {
    const modulePerms = MATRIX_ACTIONS.map((a) => getModulePermission(mod, a)).filter((p): p is Permission => !!p);
    const allPerm = getAllPermission(mod);
    const moduleIds = new Set([...modulePerms.map((p) => p.id), ...(allPerm ? [allPerm.id] : [])]);
    if (isCellChecked(mod, action)) {
      const remaining = MATRIX_ACTIONS.filter((a) => isCellChecked(mod, a) && !IMPLIED_BY[action].includes(a));
      const remainingIds = remaining
        .map((a) => getModulePermission(mod, a)?.id)
        .filter((id): id is number => id !== undefined);
      setSelectedPermIds((prev) => [...prev.filter((id) => !moduleIds.has(id)), ...remainingIds]);
      return;
    }
    const perm = getModulePermission(mod, action);
    if (perm) setSelectedPermIds((prev) => Array.from(new Set([...prev, perm.id])));
  };

  const handleSelectAll = () => {
    // Keep existing *_ALL grants so "select all" does not silently rewrite them.
    const allIds: number[] = selectedPermIds.filter((id) =>
      permissions.some((p) => p.id === id && p.code.endsWith('_ALL'))
    );
    modules.forEach((mod) => {
      (['READ', 'WRITE', 'DELETE', 'APPROVE'] as const).forEach((act) => {
        const p = getModulePermission(mod, act);
        if (p) allIds.push(p.id);
      });
    });
    setSelectedPermIds(Array.from(new Set(allIds)));
  };

  const handleDeselectAll = () => {
    setSelectedPermIds([]);
  };

  const handleToggleModuleAll = (mod: PermissionModule) => {
    const modPermIds = (['READ', 'WRITE', 'DELETE', 'APPROVE'] as const)
      .map((act) => getModulePermission(mod, act)?.id)
      .filter((id): id is number => id !== undefined);
    const allPerm = getAllPermission(mod);
    const allSelected = MATRIX_ACTIONS.every((a) => !getModulePermission(mod, a) || isCellChecked(mod, a));

    if (allSelected) {
      // Removing the module also removes its *_ALL grant.
      setSelectedPermIds((prev) => prev.filter((id) => !modPermIds.includes(id) && id !== allPerm?.id));
    } else {
      setSelectedPermIds((prev) => Array.from(new Set([...prev, ...modPermIds])));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadFailed) return;
    try {
      setIsSaving(true);
      await rolesApi.assignPermissions(role.id, selectedPermIds);
      success(t('rolesPage.matrix.saveSuccess', { name: role.name, defaultValue: `Matriz de permisos para "${role.name}" guardada exitosamente` }));
      if (onSaveSuccess) onSaveSuccess();
      onClose();
    } catch (err) {
      toastError(apiErrorMessage(err, t));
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
          ) : loadFailed ? (
            <p role="alert" className="py-8 text-center text-sm text-rose-700 dark:text-rose-300">
              {t('rolesPage.matrix.loadError')}
            </p>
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

                      const isReadChecked = isCellChecked(mod, 'READ');
                      const isWriteChecked = isCellChecked(mod, 'WRITE');
                      const isDeleteChecked = isCellChecked(mod, 'DELETE');
                      const isApproveChecked = isCellChecked(mod, 'APPROVE');

                      const allModIds = [readPerm, writePerm, deletePerm, approvePerm].filter((p): p is Permission => !!p).map((p) => p.id);
                      const isModAllChecked = allModIds.length > 0 && MATRIX_ACTIONS.every((a) => !getModulePermission(mod, a) || isCellChecked(mod, a));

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
                              onClick={() => readPerm && toggleCell(mod, 'READ')}
                              disabled={!readPerm}
                              aria-pressed={isReadChecked}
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
                              onClick={() => writePerm && toggleCell(mod, 'WRITE')}
                              disabled={!writePerm}
                              aria-pressed={isWriteChecked}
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
                              onClick={() => deletePerm && toggleCell(mod, 'DELETE')}
                              disabled={!deletePerm}
                              aria-pressed={isDeleteChecked}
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
                              onClick={() => approvePerm && toggleCell(mod, 'APPROVE')}
                              disabled={!approvePerm}
                              aria-pressed={isApproveChecked}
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
              disabled={isSaving || isLoading || loadFailed}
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
