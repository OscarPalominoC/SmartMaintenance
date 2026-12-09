import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { usersApi, rolesApi, permissionsApi } from '../../lib/api/services';
import { User, Role, Permission, PermissionModule, UserCreatePayload, UserUpdatePayload } from '../../types/domain';
import { useToast } from '../../app/providers/ToastProvider';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Spinner, EmptyState, ErrorState } from '../../components/ui/FeedbackStates';
import { firstRejection, useApiErrorToast } from '../../lib/api/apiErrors';
import { formatDate } from '../../lib/utils/formatters';
import { Users, Plus, Shield, Check, X, ShieldAlert, Key, Eye, Edit } from 'lucide-react';
import { usePermissions } from '../../lib/auth/usePermissions';
import { PermissionMatrixModal } from '../roles/components/PermissionMatrixModal';
import { useDirty } from '../../lib/ui/useDirty';
import { useRowGuard, useSubmitGuard } from '../../lib/ui/useSubmitGuard';

/** Example role code: a technical identifier, the same in every language. */
const ROLE_CODE_EXAMPLE = 'TECH_SPECIALIST';

export const PersonnelPage: React.FC = () => {
  const { canWrite, isOwner } = usePermissions();
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [modules, setModules] = useState<PermissionModule[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Tabs
  const [activeTab, setActiveTab] = useState<'users' | 'roles'>('users');

  // Modals
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [isPermModalOpen, setIsPermModalOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [userModalMode, setUserModalMode] = useState<'create' | 'view' | 'edit'>('create');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);

  // Form states
  const [userForm, setUserForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    password: '',
    phone: '',
    role_id: '',
  });

  const [roleForm, setRoleForm] = useState({
    code: '',
    name: '',
    description: '',
  });

  const { t } = useTranslation();
  // One request at a time: double clicks and repeated Enter are ignored (C-23).
  const { busy, guard } = useSubmitGuard();
  const rowGuard = useRowGuard<number>();
  const { success, error: toastError } = useToast();
  // One load error per tab (C-23): a failed request never hides the other tab's data.
  const [usersError, setUsersError] = useState(false);
  const [rolesError, setRolesError] = useState(false);
  const showApiError = useApiErrorToast();

  // No invented users/roles/permissions (C-05): real data or an error with retry.
  const loadData = useCallback(async () => {
    setIsLoading(true);
    setUsersError(false);
    setRolesError(false);
    const [uRes, rRes, mRes, pRes] = await Promise.allSettled([
      usersApi.getAll(),
      rolesApi.getAll(),
      permissionsApi.getModules(),
      permissionsApi.getAll(),
    ]);
    if (uRes.status === 'fulfilled') setUsers(uRes.value);
    else setUsersError(true);
    if (rRes.status === 'fulfilled') setRoles(rRes.value);
    else setRolesError(true);
    if (mRes.status === 'fulfilled') setModules(mRes.value);
    if (pRes.status === 'fulfilled') setPermissions(pRes.value);
    const failure = firstRejection([uRes, rRes, mRes, pRes]);
    if (failure) showApiError(failure); // one outage -> one toast
    setIsLoading(false);
  }, [showApiError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUser = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: UserCreatePayload = {
      first_name: userForm.first_name,
      last_name: userForm.last_name,
      email: userForm.email,
      password: userForm.password,
      phone: userForm.phone,
      role_id: userForm.role_id ? Number(userForm.role_id) : undefined,
    };
    try {
      const u = await usersApi.create(payload);
      setUsers([...users, u]);
      setIsUserModalOpen(false);
      success(t('personnel.toast.created'));
    } catch (err) {
      showApiError(err);
    }
  });

  const handleCreateRole = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await rolesApi.create(roleForm);
      setRoles([...roles, r]);
      setIsRoleModalOpen(false);
      success(t('personnel.toast.roleCreated'));
    } catch (err) {
      showApiError(err);
    }
  });

  const handleViewUser = (u: User) => {
    setUserModalMode('view');
    setSelectedUser(u);
    setUserForm({
      first_name: u.first_name,
      last_name: u.last_name || '',
      email: u.email,
      password: '',
      phone: u.phone || '',
      role_id: u.role_id ? String(u.role_id) : (u.role_ids && u.role_ids[0] ? String(u.role_ids[0]) : ''),
    });
    setIsUserModalOpen(true);
  };

  const handleEditUser = (u: User) => {
    setUserModalMode('edit');
    setSelectedUser(u);
    setUserForm({
      first_name: u.first_name,
      last_name: u.last_name || '',
      email: u.email,
      password: '',
      phone: u.phone || '',
      role_id: u.role_id ? String(u.role_id) : (u.role_ids && u.role_ids[0] ? String(u.role_ids[0]) : ''),
    });
    setIsUserModalOpen(true);
  };

  const handleToggleUserActive = rowGuard.guard((u) => u.id, async (u: User) => {
    const newActive = !u.active;
    try {
      if (!newActive) {
        await usersApi.deactivate(u.id);
      } else {
        await usersApi.update(u.id, { active: true });
      }
      setUsers(users.map((usr) => usr.id === u.id ? { ...usr, active: newActive } : usr));
      success(newActive ? t('personnel.toast.enabled') : t('personnel.toast.disabled'));
    } catch (err) {
      showApiError(err);
    }
  });

  const handleUpdateUser = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    const payload: UserUpdatePayload = {
      first_name: userForm.first_name,
      last_name: userForm.last_name,
      phone: userForm.phone,
      role_id: userForm.role_id ? Number(userForm.role_id) : undefined,
    };
    try {
      const updated = await usersApi.update(selectedUser.id, payload);
      setUsers(users.map((usr) => usr.id === selectedUser.id ? updated : usr));
      success(t('personnel.toast.updated'));
      setIsUserModalOpen(false);
    } catch (err) {
      showApiError(err); // keep the modal open with the user's input
    }
  });

  const handleOpenPermissions = (role: Role) => {
    setSelectedRole(role);
    setIsPermModalOpen(true);
  };

  // Closing a form with unsaved changes asks first (C-23).
  const userDirty = useDirty(userForm, isUserModalOpen && userModalMode !== 'view');
  const roleDirty = useDirty(roleForm, isRoleModalOpen);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-bone flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-500" />
            {t('personnel.pageTitle')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-bone-400">
            {t('personnel.pageSubtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {activeTab === 'users' ? (
            canWrite('USERS') && (
              <Button
                variant="primary"
                data-testid="create-user-btn"
                onClick={() => {
                  setUserModalMode('create');
                  setSelectedUser(null);
                  setUserForm({ first_name: '', last_name: '', email: '', password: '', phone: '', role_id: roles[0]?.id ? String(roles[0].id) : '' });
                  setIsUserModalOpen(true);
                }}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                {t('personnel.newMember')}
              </Button>
            )
          ) : (
            isOwner && (
              <Button
                variant="primary"
                onClick={() => setIsRoleModalOpen(true)}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                {t('personnel.newRole')}
              </Button>
            )
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-700 text-xs font-bold">
        <button
          onClick={() => setActiveTab('users')}
          className={`py-2 px-4 border-b-2 cursor-pointer ${
            activeTab === 'users' ? 'border-brand-500 text-brand-600 dark:text-brand-400' : 'border-transparent text-slate-400'
          }`}
        >
          {t('personnel.tabs.usersCount', { count: users.length })}
        </button>
        {isOwner && (
          <button
            onClick={() => setActiveTab('roles')}
            className={`py-2 px-4 border-b-2 cursor-pointer ${
              activeTab === 'roles' ? 'border-brand-500 text-brand-600 dark:text-brand-400' : 'border-transparent text-slate-400'
            }`}
          >
            {t('personnel.tabs.rolesCount', { count: roles.length })}
          </button>
        )}
      </div>

      {/* Tab Content */}
      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : (activeTab === 'users' ? usersError : rolesError) ? (
        <ErrorState onRetry={loadData} />
      ) : activeTab === 'users' ? (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-850/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-bone-400 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Nombre / Apellido</th>
                  <th className="py-3 px-4">{t('personnel.table.email')}</th>
                  <th className="py-3 px-4">{t('personnel.table.role')}</th>
                  <th className="py-3 px-4">{t('personnel.table.phone')}</th>
                  <th className="py-3 px-4">{t('personnel.table.accountType')}</th>
                  <th className="py-3 px-4">{t('personnel.table.lastLogin')}</th>
                  <th className="py-3 px-4">{t('personnel.table.status')}</th>
                  <th className="py-3 px-4 text-right">{t('personnel.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => {
                  const userRole = roles.find((r) => r.id === u.role_id || (u.role_ids && u.role_ids.includes(r.id)));
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 group">
                      <td className="py-3 px-4 font-bold text-slate-800 dark:text-bone-200">
                        {u.first_name} {u.last_name || ''}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-bone-400 font-mono">
                        {u.email}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300 border border-brand-200">
                          {userRole ? userRole.name : (u.is_owner ? t('personnel.owner') : t('personnel.member'))}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-bone-400">{u.phone || '—'}</td>
                      <td className="py-3 px-4">
                        {u.is_owner ? (
                          <Badge variant="purple">{t('personnel.owner')}</Badge>
                        ) : (
                          <Badge variant="info">{t('personnel.member')}</Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-500 dark:text-bone-400">{formatDate(u.last_login)}</td>
                      <td className="py-3 px-4">
                        <Badge status={u.active ? 'ACTIVE' : 'OUT_OF_SERVICE'}>
                          {u.active ? t('personnel.active') : t('personnel.inactive')}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => handleViewUser(u)}
                            data-testid="user-view-btn"
                            className="p-1 text-slate-400 hover:text-brand-500 transition-colors cursor-pointer"
                            title={t('common.viewDetails')}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleEditUser(u)}
                            data-testid="user-edit-btn"
                            className="p-1 text-slate-400 hover:text-brand-500 transition-colors cursor-pointer"
                            title={t('common.edit')}
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleUserActive(u)}
                              disabled={rowGuard.isBusy(u.id)}
                            data-testid="user-deactivate-btn"
                            className={`p-1 text-slate-400 transition-colors cursor-pointer ${u.active ? 'hover:text-red-500 dark:hover:text-red-200' : 'hover:text-green-500 dark:hover:text-green-200'}`}
                            title={u.active ? t('personnel.disable') : t('personnel.enable')}
                          >
                            {u.active ? <X className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {roles.map((r) => (
            <Card key={r.id} className="glass-card">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-brand-600 dark:text-brand-400">
                    {r.code}
                  </span>
                  {r.system && <Badge variant="warning">{t('personnel.systemRole')}</Badge>}
                </div>
                <h4 className="text-sm font-bold text-slate-800 dark:text-bone-200">{r.name}</h4>
                <p className="text-xs text-slate-500 dark:text-bone-400 min-h-[32px]">{r.description || t('dashboard.noDescription')}</p>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleOpenPermissions(r)}
                    leftIcon={<Shield className="w-3.5 h-3.5 text-brand-500" />}
                  >
                    {t('personnel.permissions')}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Crear Usuario */}
      <Modal
        isOpen={isUserModalOpen}
        dirty={userDirty}
        onClose={() => setIsUserModalOpen(false)}
        dataTestId={
          userModalMode === 'view'
            ? 'user-view-modal'
            : userModalMode === 'edit'
            ? 'user-edit-modal'
            : 'user-create-modal'
        }
        title={
          userModalMode === 'view'
            ? t('personnel.modal.view')
            : userModalMode === 'edit'
            ? t('personnel.modal.edit')
            : t('personnel.modal.create')
        }
      >
        {userModalMode === 'view' && selectedUser ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-brand-100 dark:bg-brand-900/30 flex items-center justify-center text-brand-600 dark:text-brand-400 text-lg font-bold">
                {selectedUser.first_name[0]}{(selectedUser.last_name || '')[0] || ''}
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-bone">
                  {selectedUser.first_name} {selectedUser.last_name || ''}
                </h3>
                <p className="text-xs text-slate-500 dark:text-bone-400">{selectedUser.email}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs border-t border-slate-200 dark:border-slate-700 pt-3">
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">{t('personnel.table.role')}</span>
                <span className="text-slate-700 dark:text-bone-300 font-semibold">
                  {roles.find((r) => r.id === selectedUser.role_id || (selectedUser.role_ids && selectedUser.role_ids.includes(r.id)))?.name || (selectedUser.is_owner ? t('personnel.owner') : t('personnel.member'))}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">{t('personnel.table.phone')}</span>
                <span className="text-slate-700 dark:text-bone-300">{selectedUser.phone || '—'}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">{t('personnel.table.accountType')}</span>
                <span className="text-slate-700 dark:text-bone-300">{selectedUser.is_owner ? t('personnel.owner') : t('personnel.member')}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">{t('personnel.table.status')}</span>
                <Badge status={selectedUser.active ? 'ACTIVE' : 'OUT_OF_SERVICE'}>
                  {selectedUser.active ? t('personnel.active') : t('personnel.inactive')}
                </Badge>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">{t('personnel.table.lastLogin')}</span>
                <span className="text-slate-700 dark:text-bone-300">{formatDate(selectedUser.last_login)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <Button variant="secondary" onClick={() => setIsUserModalOpen(false)}>
                {t('common.close')}
              </Button>
              <Button variant="primary" onClick={() => handleEditUser(selectedUser)}>
                {t('common.edit')}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={userModalMode === 'edit' ? handleUpdateUser : handleCreateUser} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={`${t('profile.firstName')} *`}
                required
                value={userForm.first_name}
                onChange={(e) => setUserForm({ ...userForm, first_name: e.target.value })}
                placeholder={t('personnel.form.firstNamePlaceholder')}
              />
              <Input
                label={t('profile.lastName')}
                value={userForm.last_name}
                onChange={(e) => setUserForm({ ...userForm, last_name: e.target.value })}
                placeholder={t('personnel.form.lastNamePlaceholder')}
              />
            </div>
            <Input
              label={`${t('personnel.form.email')} *`}
              type="email"
              required
              disabled={userModalMode === 'edit'}
              value={userForm.email}
              onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              placeholder="andres@empresa.com"
            />
            {userModalMode === 'create' && (
              <Input
                label={`${t('personnel.form.initialPassword')} *`}
                type="password"
                required
                minLength={8}
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                placeholder="••••••••"
              />
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-bone-300 mb-1.5">{t('personnel.form.role')}</label>
                <select
                  data-testid="user-form-role"
                  value={userForm.role_id}
                  onChange={(e) => setUserForm({ ...userForm, role_id: e.target.value })}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-bone-200 outline-none cursor-pointer"
                >
                  <option value="">{t('personnel.form.selectRole')}</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label={t('personnel.form.mobile')}
                value={userForm.phone}
                onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                placeholder="+57 312 345 6789"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setIsUserModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button variant="primary" type="submit" isLoading={busy}>
                {userModalMode === 'edit' ? t('personnel.form.saveChanges') : t('personnel.form.saveUser')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Crear Rol */}
      <Modal
        isOpen={isRoleModalOpen}
        dirty={roleDirty}
        onClose={() => setIsRoleModalOpen(false)}
        title={t('personnel.roleForm.title')}
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <Input
            label={`${t('personnel.roleForm.code')} *`}
            required
            placeholder={ROLE_CODE_EXAMPLE}
            value={roleForm.code}
            onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value.toUpperCase() })}
          />
          <Input
            label={`${t('personnel.roleForm.name')} *`}
            required
            placeholder={t('personnel.roleForm.namePlaceholder')}
            value={roleForm.name}
            onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
          />
          <Input
            label={t('personnel.roleForm.description')}
            placeholder={t('personnel.roleForm.descriptionPlaceholder')}
            value={roleForm.description}
            onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsRoleModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" isLoading={busy}>
              {t('personnel.roleForm.submit')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Matriz de Permisos del Rol */}
      <PermissionMatrixModal
        isOpen={isPermModalOpen}
        onClose={() => setIsPermModalOpen(false)}
        role={selectedRole}
        onSaveSuccess={loadData}
      />
    </div>
  );
};
