import React, { useState, useEffect, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Shield, Plus, Edit2, Trash2, CheckSquare, Square, Loader2, X } from 'lucide-react';
import { useToast } from '../../app/providers/ToastProvider';
import { firstRejection, useApiErrorToast } from '../../lib/api/apiErrors';
import { ErrorState } from '../../components/ui/FeedbackStates';
import { useDialog } from '../../lib/ui/useDialog';
import { rolesApi, permissionsApi } from '../../lib/api/services';
import { Role, Permission, PermissionModule } from '../../types/domain';
import { PermissionMatrixModal } from './components/PermissionMatrixModal';

export const RolesPage: React.FC = () => {
  const { t } = useTranslation();
  const { success, error: toastError } = useToast();
  const showApiError = useApiErrorToast();
  const [loadError, setLoadError] = useState(false);

  const [roles, setRoles] = useState<Role[]>([]);
  const [modules, setModules] = useState<PermissionModule[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Modal State
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [permMatrixOpen, setPermMatrixOpen] = useState<boolean>(false);
  const [selectedRoleForPerms, setSelectedRoleForPerms] = useState<Role | null>(null);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [roleForm, setRoleForm] = useState({
    code: '',
    name: '',
    description: '',
    active: true,
  });

  // Selected permission IDs for the modal role
  const [selectedPermIds, setSelectedPermIds] = useState<number[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Real catalog only (C-05): invented module/permission ids could be saved to a role.
  const loadData = async () => {
    setIsLoading(true);
    setLoadError(false);
    // Independent requests: a catalog failure must not hide roles that loaded.
    const [rolesRes, modulesRes, permsRes] = await Promise.allSettled([
      rolesApi.getAll(),
      permissionsApi.getModules(),
      permissionsApi.getAll(),
    ]);
    if (rolesRes.status === 'fulfilled') setRoles(rolesRes.value);
    else setLoadError(true);
    if (modulesRes.status === 'fulfilled') setModules(modulesRes.value);
    if (permsRes.status === 'fulfilled') setPermissions(permsRes.value);
    const failure = firstRejection([rolesRes, modulesRes, permsRes]);
    if (failure) showApiError(failure);
    setIsLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenPermMatrix = (role: Role) => {
    setSelectedRoleForPerms(role);
    setPermMatrixOpen(true);
  };

  const handleOpenCreateModal = () => {
    setEditingRole(null);
    setRoleForm({
      code: '',
      name: '',
      description: '',
      active: true,
    });
    setSelectedPermIds([]);
    setModalOpen(true);
  };

  const handleOpenEditModal = async (role: Role) => {
    setEditingRole(role);
    setRoleForm({
      code: role.code,
      name: role.name,
      description: role.description || '',
      active: role.active,
    });

    try {
      const assigned = await rolesApi.getPermissions(role.id);
      setSelectedPermIds(assigned.map((p: Permission) => p.id));
    } catch (err) {
      // Never open the editor with an empty selection: saving it would wipe the
      // role's real permissions (C-05).
      showApiError(err);
      return;
    }
    setModalOpen(true);
  };

  const handleDeleteRole = async (role: Role) => {
    if (role.system) {
      toastError(t('rolesPage.messages.systemRoleCannotDelete'));
      return;
    }
    if (!window.confirm(t('rolesPage.messages.confirmDelete', { name: role.name }))) {
      return;
    }

    try {
      await rolesApi.delete(role.id);
      success(t('rolesPage.messages.deleted'));
      loadData();
    } catch (err) {
      showApiError(err);
    }
  };

  const togglePermission = (permId: number) => {
    setSelectedPermIds((prev) =>
      prev.includes(permId) ? prev.filter((id) => id !== permId) : [...prev, permId]
    );
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleForm.name.trim()) {
      toastError(t('rolesPage.messages.nameRequired'));
      return;
    }

    try {
      setIsSaving(true);
      if (editingRole) {
        await rolesApi.update(editingRole.id, {
          name: roleForm.name,
          description: roleForm.description,
          active: roleForm.active,
        });
        await rolesApi.assignPermissions(editingRole.id, selectedPermIds);
      } else {
        // One request: the role and its permissions are saved together or not at all (C-23).
        await rolesApi.create({
          code: roleForm.code.toUpperCase().replace(/\s+/g, '_'),
          name: roleForm.name,
          description: roleForm.description,
          permission_ids: selectedPermIds,
        });
      }

      success(
        editingRole
          ? t('rolesPage.messages.updated')
          : t('rolesPage.messages.created')
      );
      setModalOpen(false);
      loadData();
    } catch (err) {
      showApiError(err);
    } finally {
      setIsSaving(false);
    }
  };

  // Escape, focus trap and focus return shared with every dialog (C-23).
  const roleDialogTitleId = useId();
  const roleDialogRef = useDialog<HTMLDivElement>(modalOpen, () => setModalOpen(false));

  return (
    <div className="space-y-6 font-sans" data-testid="roles-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 uppercase tracking-wide">
              {t('rolesPage.badge')}
            </span>
          </div>
          <h1 className="text-3xl font-black text-slate-900 dark:text-bone tracking-tight mt-1">
            {t('rolesPage.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-bone-400 mt-0.5">
            {t('rolesPage.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md hover:shadow-lg transition cursor-pointer"
          data-testid="create-role-btn"
        >
          <Plus className="w-4 h-4" />
          {t('rolesPage.createRole')}
        </button>
      </div>

      {/* Roles List */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex justify-center items-center">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600 dark:text-blue-300" />
          </div>
        ) : loadError ? (
          <div className="p-6">
            <ErrorState onRetry={loadData} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" data-testid="roles-table">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-bone-400 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="p-4">{t('rolesPage.table.role')}</th>
                  <th className="p-4">{t('rolesPage.table.code')}</th>
                  <th className="p-4">{t('rolesPage.table.description')}</th>
                  <th className="p-4">{t('rolesPage.table.type')}</th>
                  <th className="p-4">{t('rolesPage.table.status')}</th>
                  <th className="p-4 text-right">{t('rolesPage.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {roles.map((role) => (
                  <tr
                    key={role.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                    data-testid={`role-row-${role.code.toLowerCase()}`}
                  >
                    <td className="p-4 font-bold text-slate-900 dark:text-bone flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black">
                        <Shield className="w-3.5 h-3.5" />
                      </div>
                      {role.name}
                    </td>
                    <td className="p-4 font-mono font-bold text-slate-600 dark:text-bone-300">
                      {role.code}
                    </td>
                    <td className="p-4 text-slate-500 dark:text-bone-400 max-w-xs truncate">
                      {role.description || t('rolesPage.table.noDescription')}
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          role.system
                            ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                            : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {role.system ? t('rolesPage.table.system') : t('rolesPage.table.custom')}
                      </span>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          role.active
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-bone-400'
                        }`}
                      >
                        {role.active ? t('rolesPage.table.active') : t('rolesPage.table.inactive')}
                      </span>
                    </td>
                    <td className="p-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleOpenPermMatrix(role)}
                        className="p-1.5 rounded-lg text-slate-500 dark:text-bone-400 hover:text-blue-600 dark:hover:text-blue-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                        title={t('rolesPage.table.permMatrix')}
                        data-testid={`perm-matrix-btn-${role.code.toLowerCase()}`}
                      >
                        <Shield className="w-4 h-4 text-blue-500" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(role)}
                        className="p-1.5 rounded-lg text-slate-500 dark:text-bone-400 hover:text-blue-600 dark:hover:text-blue-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                        title={t('rolesPage.table.editRole')}
                        data-testid={`edit-role-btn-${role.code.toLowerCase()}`}
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {!role.system && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRole(role)}
                          className="p-1.5 rounded-lg text-slate-500 dark:text-bone-400 hover:text-red-600 dark:hover:text-red-200 hover:bg-red-50 dark:hover:bg-red-950/30 transition cursor-pointer"
                          title={t('rolesPage.table.deleteRole')}
                          data-testid={`delete-role-btn-${role.code.toLowerCase()}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Crear / Editar Rol con Matriz de Permisos */}
      {modalOpen && (
        <div
          ref={roleDialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={roleDialogTitleId}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          data-testid="role-modal"
        >
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-3xl my-8 overflow-hidden">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 id={roleDialogTitleId} className="text-lg font-black text-slate-900 dark:text-bone">
                  {editingRole
                    ? t('rolesPage.modal.editTitle', { name: editingRole.name })
                    : t('rolesPage.modal.createTitle')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-bone-400">
                  {t('rolesPage.modal.subtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-bone rounded-lg transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRole} className="p-6 space-y-6">
              {/* Basic Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-bone-300 mb-1">
                    {t('rolesPage.modal.roleCode')}
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!!editingRole}
                    value={roleForm.code}
                    onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value })}
                    placeholder={t('rolesPage.modal.roleCodePlaceholder')}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-900 dark:text-bone disabled:opacity-60 uppercase font-mono"
                    data-testid="role-code-input"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-bone-300 mb-1">
                    {t('rolesPage.modal.roleName')}
                  </label>
                  <input
                    type="text"
                    required
                    value={roleForm.name}
                    onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                    placeholder={t('rolesPage.modal.roleNamePlaceholder')}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-bone focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    data-testid="role-name-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-bone-300 mb-1">
                    {t('rolesPage.modal.description')}
                  </label>
                  <input
                    type="text"
                    value={roleForm.description}
                    onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                    placeholder={t('rolesPage.modal.descriptionPlaceholder')}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-bone"
                  />
                </div>
              </div>

              {/* Matriz de Permisos por Módulo */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-bone-300">
                    {t('rolesPage.modal.permMatrixTitle')}
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {t('rolesPage.modal.selectedCount', { count: selectedPermIds.length })}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-72 overflow-y-auto p-1">
                  {modules.map((mod) => {
                    const modPerms = permissions.filter((p) => p.module_id === mod.id);
                    return (
                      <div
                        key={mod.id}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-1.5">
                          <span className="text-xs font-bold text-slate-800 dark:text-bone-200">
                            {mod.name}
                          </span>
                          <span className="text-[9px] font-mono text-slate-400 font-semibold">
                            {mod.code}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          {modPerms.map((perm) => {
                            const isChecked = selectedPermIds.includes(perm.id);
                            const label = perm.code.replace(`${mod.code}_`, '');
                            const labelDisplay =
                              label === 'READ'
                                ? t('rolesPage.actions.read')
                                : label === 'WRITE'
                                ? t('rolesPage.actions.write')
                                : label === 'DELETE'
                                ? t('rolesPage.actions.delete')
                                : label === 'APPROVE'
                                ? t('rolesPage.actions.approve')
                                : label === 'ALL'
                                ? t('rolesPage.actions.all')
                                : label;

                            return (
                              <button
                                key={perm.id}
                                type="button"
                                onClick={() => togglePermission(perm.id)}
                                className={`flex items-center gap-1.5 p-1.5 rounded-lg text-left transition cursor-pointer ${
                                  isChecked
                                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold'
                                    : 'text-slate-600 dark:text-bone-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                                data-testid={`perm-checkbox-${perm.code.toLowerCase()}`}
                              >
                                {isChecked ? (
                                  <CheckSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-300 shrink-0" />
                                ) : (
                                  <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <span>{labelDisplay}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-bone-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  {t('rolesPage.modal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-md transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  data-testid="save-role-btn"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingRole ? t('rolesPage.modal.save') : t('rolesPage.modal.create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Matriz de Permisos */}
      <PermissionMatrixModal
        isOpen={permMatrixOpen}
        onClose={() => setPermMatrixOpen(false)}
        role={selectedRoleForPerms}
        onSaveSuccess={loadData}
      />
    </div>
  );
};
