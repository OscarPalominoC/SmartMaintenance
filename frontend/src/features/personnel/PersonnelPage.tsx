import React, { useState, useEffect } from 'react';
import { usersApi, rolesApi, permissionsApi } from '../../lib/api/services';
import { User, Role, Permission, PermissionModule } from '../../types/domain';
import { useToast } from '../../app/providers/ToastProvider';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Spinner, EmptyState } from '../../components/ui/FeedbackStates';
import { formatDate } from '../../lib/utils/formatters';
import { Users, Plus, Shield, Check, X, ShieldAlert, Key, Eye, Edit } from 'lucide-react';
import { usePermissions } from '../../lib/auth/usePermissions';
import { PermissionMatrixModal } from '../roles/components/PermissionMatrixModal';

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

  const { success, error: toastError } = useToast();

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [uRes, rRes, mRes, pRes] = await Promise.allSettled([
        usersApi.getAll(),
        rolesApi.getAll(),
        permissionsApi.getModules(),
        permissionsApi.getAll(),
      ]);

      if (uRes.status === 'fulfilled') {
        setUsers(uRes.value);
      } else {
        setUsers([
          {
            id: 1,
            company_id: 1,
            role_id: 1,
            first_name: 'Carlos',
            last_name: 'Gómez',
            email: 'carlos.gomez@indmetal.com',
            phone: '+573001234567',
            is_owner: true,
            active: true,
            last_login: '2026-08-16T18:30:00',
            created_at: '2026-08-01T10:00:00',
          },
          {
            id: 2,
            company_id: 1,
            role_id: 3,
            first_name: 'Andrés',
            last_name: 'Martínez',
            email: 'andres.martinez@indmetal.com',
            phone: '+573123456789',
            is_owner: false,
            active: true,
            last_login: null,
            created_at: '2026-08-16T19:00:00',
          },
        ]);
      }

      if (rRes.status === 'fulfilled') {
        setRoles(rRes.value);
      } else {
        setRoles([
          { id: 1, company_id: 1, code: 'OWNER', name: 'Propietario / Director General', description: 'Control administrativo y gerencial total', system: true, active: true },
          { id: 2, company_id: 1, code: 'ADMIN', name: 'Administrador de Sistema', description: 'Gestión de configuración y usuarios', system: true, active: true },
          { id: 3, company_id: 1, code: 'WORKSHOP_MANAGER', name: 'Jefe de Taller / Mantenimiento', description: 'Planificación, asignación y supervisión de mantenimiento', system: true, active: true },
          { id: 4, company_id: 1, code: 'SUPERVISOR', name: 'Supervisor de Planta', description: 'Monitoreo operativo e incidencias', system: true, active: true },
          { id: 5, company_id: 1, code: 'FIELD_TECHNICIAN', name: 'Técnico / Operario de Mantenimiento', description: 'Ejecución de órdenes de trabajo y reporte de campo', system: true, active: true },
          { id: 6, company_id: 1, code: 'OPERATOR', name: 'Operario de Maquinaria', description: 'Operación de equipos y reporte de incidencias', system: true, active: true },
          { id: 7, company_id: 1, code: 'EXTERNAL_CLIENT', name: 'Cliente Externo / Auditor', description: 'Visualización de estado y reportes', system: true, active: true },
        ]);
      }

      if (mRes.status === 'fulfilled' && mRes.value.length > 0) {
        setModules(mRes.value);
      } else {
        setModules([
          { id: 1, code: 'USERS', name: 'Gestión de Usuarios y Personal' },
          { id: 2, code: 'ROLES', name: 'Gestión de Roles y Permisos' },
          { id: 3, code: 'EQUIPMENT', name: 'Inventario y Fichas Técnicas' },
          { id: 4, code: 'MAINTENANCE', name: 'Planes y Calendario Preventivo' },
          { id: 5, code: 'WORK_ORDERS', name: 'Órdenes de Trabajo y Evidencias' },
          { id: 6, code: 'REPORTS', name: 'Métricas, KPIs y Reportes' },
          { id: 7, code: 'INCIDENTS', name: 'Gestión de Incidentes y Fallas' },
          { id: 8, code: 'SIGNATURES', name: 'Firmas Digitales de Aprobación' },
        ]);
      }

      if (pRes.status === 'fulfilled' && pRes.value.length > 0) {
        setPermissions(pRes.value);
      } else {
        const fallbackPerms: Permission[] = [];
        const mods = [
          { id: 1, code: 'USERS' },
          { id: 2, code: 'ROLES' },
          { id: 3, code: 'EQUIPMENT' },
          { id: 4, code: 'MAINTENANCE' },
          { id: 5, code: 'WORK_ORDERS' },
          { id: 6, code: 'REPORTS' },
          { id: 7, code: 'INCIDENTS' },
          { id: 8, code: 'SIGNATURES' },
        ];
        let pId = 1;
        mods.forEach((m) => {
          ['READ', 'WRITE', 'DELETE', 'APPROVE'].forEach((act) => {
            fallbackPerms.push({
              id: pId++,
              module_id: m.id,
              code: `${m.code}_${act}`,
              name: `${act} en ${m.code}`,
            });
          });
        });
        setPermissions(fallbackPerms);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      first_name: userForm.first_name,
      last_name: userForm.last_name,
      email: userForm.email,
      password: userForm.password,
      phone: userForm.phone,
      role_id: userForm.role_id ? Number(userForm.role_id) : undefined,
    };
    try {
      const u = await usersApi.create(payload as any);
      setUsers([...users, u]);
      setIsUserModalOpen(false);
      success('Usuario colaborador registrado exitosamente', '👤 Creado');
    } catch {
      setUsers([
        ...users,
        {
          id: Date.now(),
          company_id: 1,
          ...payload,
          is_owner: false,
          active: true,
          last_login: null,
          created_at: new Date().toISOString(),
        },
      ]);
      setIsUserModalOpen(false);
      success('Usuario registrado localmente');
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await rolesApi.create(roleForm);
      setRoles([...roles, r]);
      setIsRoleModalOpen(false);
      success('Rol creado exitosamente', '🛡️ Rol');
    } catch {
      setRoles([
        ...roles,
        {
          id: Date.now(),
          company_id: 1,
          code: roleForm.code.toUpperCase(),
          name: roleForm.name,
          description: roleForm.description,
          system: false,
          active: true,
        },
      ]);
      setIsRoleModalOpen(false);
      success('Rol creado localmente');
    }
  };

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

  const handleToggleUserActive = async (u: User) => {
    const newActive = !u.active;
    try {
      if (!newActive) {
        await usersApi.deactivate(u.id);
      } else {
        await usersApi.update(u.id, { active: true });
      }
      setUsers(users.map((usr) => usr.id === u.id ? { ...usr, active: newActive } : usr));
      success(newActive ? 'Colaborador habilitado' : 'Colaborador inhabilitado — ya no podrá iniciar sesión', '👤');
    } catch {
      setUsers(users.map((usr) => usr.id === u.id ? { ...usr, active: newActive } : usr));
      success(newActive ? 'Habilitado localmente' : 'Inhabilitado localmente');
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    const payload = {
      first_name: userForm.first_name,
      last_name: userForm.last_name,
      phone: userForm.phone,
      role_id: userForm.role_id ? Number(userForm.role_id) : undefined,
    };
    try {
      const updated = await usersApi.update(selectedUser.id, payload as any);
      setUsers(users.map((usr) => usr.id === selectedUser.id ? updated : usr));
      success('Colaborador actualizado exitosamente', '✅');
    } catch {
      setUsers(users.map((usr) => usr.id === selectedUser.id ? { ...usr, ...payload } : usr));
      success('Actualizado localmente');
    }
    setIsUserModalOpen(false);
  };

  const handleOpenPermissions = (role: Role) => {
    setSelectedRole(role);
    setIsPermModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-500" />
            Personal, Roles y Matriz de Permisos
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Control de usuarios corporativos, roles de sistema y permisos modulares (RBAC)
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
                Nuevo Colaborador
              </Button>
            )
          ) : (
            isOwner && (
              <Button
                variant="primary"
                onClick={() => setIsRoleModalOpen(true)}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                Nuevo Rol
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
          Directorio de Usuarios ({users.length})
        </button>
        {isOwner && (
          <button
            onClick={() => setActiveTab('roles')}
            className={`py-2 px-4 border-b-2 cursor-pointer ${
              activeTab === 'roles' ? 'border-brand-500 text-brand-600 dark:text-brand-400' : 'border-transparent text-slate-400'
            }`}
          >
            Roles y Accesos ({roles.length})
          </button>
        )}
      </div>

      {/* Tab Content */}
      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : activeTab === 'users' ? (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-850/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Nombre / Apellido</th>
                  <th className="py-3 px-4">Correo Corporativo</th>
                  <th className="py-3 px-4">Rol Asignado</th>
                  <th className="py-3 px-4">Teléfono</th>
                  <th className="py-3 px-4">Tipo de Cuenta</th>
                  <th className="py-3 px-4">Último Ingreso</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => {
                  const userRole = roles.find((r) => r.id === u.role_id || (u.role_ids && u.role_ids.includes(r.id)));
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 group">
                      <td className="py-3 px-4 font-bold text-slate-800 dark:text-slate-200">
                        {u.first_name} {u.last_name || ''}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 font-mono">
                        {u.email}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300 border border-brand-200">
                          {userRole ? userRole.name : (u.is_owner ? 'Super Admin' : 'Colaborador')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{u.phone || '—'}</td>
                      <td className="py-3 px-4">
                        {u.is_owner ? (
                          <Badge variant="purple">Propietario / Owner</Badge>
                        ) : (
                          <Badge variant="info">Colaborador</Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-500">{formatDate(u.last_login)}</td>
                      <td className="py-3 px-4">
                        <Badge status={u.active ? 'ACTIVE' : 'OUT_OF_SERVICE'}>
                          {u.active ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => handleViewUser(u)}
                            data-testid="user-view-btn"
                            className="p-1 text-slate-400 hover:text-brand-500 transition-colors cursor-pointer"
                            title="Ver detalles"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleEditUser(u)}
                            data-testid="user-edit-btn"
                            className="p-1 text-slate-400 hover:text-brand-500 transition-colors cursor-pointer"
                            title="Editar"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleUserActive(u)}
                            data-testid="user-deactivate-btn"
                            className={`p-1 text-slate-400 transition-colors cursor-pointer ${u.active ? 'hover:text-red-500' : 'hover:text-green-500'}`}
                            title={u.active ? 'Inhabilitar colaborador' : 'Habilitar colaborador'}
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
                  {r.system && <Badge variant="warning">Sistema</Badge>}
                </div>
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">{r.name}</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 min-h-[32px]">{r.description || 'Sin descripción'}</p>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleOpenPermissions(r)}
                    leftIcon={<Shield className="w-3.5 h-3.5 text-brand-500" />}
                  >
                    Permisos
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
            ? 'Detalles del Colaborador'
            : userModalMode === 'edit'
            ? 'Editar Colaborador'
            : 'Registrar Nuevo Colaborador'
        }
      >
        {userModalMode === 'view' && selectedUser ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-brand-100 dark:bg-brand-900/30 flex items-center justify-center text-brand-600 dark:text-brand-400 text-lg font-bold">
                {selectedUser.first_name[0]}{(selectedUser.last_name || '')[0] || ''}
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {selectedUser.first_name} {selectedUser.last_name || ''}
                </h3>
                <p className="text-xs text-slate-500">{selectedUser.email}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs border-t border-slate-200 dark:border-slate-700 pt-3">
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">Rol Asignado</span>
                <span className="text-slate-700 dark:text-slate-300 font-semibold">
                  {roles.find((r) => r.id === selectedUser.role_id || (selectedUser.role_ids && selectedUser.role_ids.includes(r.id)))?.name || 'Super Admin'}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">Teléfono</span>
                <span className="text-slate-700 dark:text-slate-300">{selectedUser.phone || '—'}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">Tipo</span>
                <span className="text-slate-700 dark:text-slate-300">{selectedUser.is_owner ? 'Propietario' : 'Colaborador'}</span>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">Estado</span>
                <Badge status={selectedUser.active ? 'ACTIVE' : 'OUT_OF_SERVICE'}>
                  {selectedUser.active ? 'Activo' : 'Inactivo'}
                </Badge>
              </div>
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">Último Ingreso</span>
                <span className="text-slate-700 dark:text-slate-300">{formatDate(selectedUser.last_login)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <Button variant="secondary" onClick={() => setIsUserModalOpen(false)}>
                Cerrar
              </Button>
              <Button variant="primary" onClick={() => handleEditUser(selectedUser)}>
                Editar
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={userModalMode === 'edit' ? handleUpdateUser : handleCreateUser} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Nombre *"
                required
                value={userForm.first_name}
                onChange={(e) => setUserForm({ ...userForm, first_name: e.target.value })}
                placeholder="Andrés"
              />
              <Input
                label="Apellido"
                value={userForm.last_name}
                onChange={(e) => setUserForm({ ...userForm, last_name: e.target.value })}
                placeholder="Martínez"
              />
            </div>
            <Input
              label="Correo Electrónico *"
              type="email"
              required
              disabled={userModalMode === 'edit'}
              value={userForm.email}
              onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              placeholder="andres@empresa.com"
            />
            {userModalMode === 'create' && (
              <Input
                label="Contraseña Inicial *"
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
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Rol y Permisos</label>
                <select
                  data-testid="user-form-role"
                  value={userForm.role_id}
                  onChange={(e) => setUserForm({ ...userForm, role_id: e.target.value })}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
                >
                  <option value="">Seleccionar Rol...</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Teléfono Móvil"
                value={userForm.phone}
                onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                placeholder="+57 312 345 6789"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setIsUserModalOpen(false)}>
                Cancelar
              </Button>
              <Button variant="primary" type="submit">
                {userModalMode === 'edit' ? 'Guardar Cambios' : 'Guardar Usuario'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Crear Rol */}
      <Modal
        isOpen={isRoleModalOpen}
        onClose={() => setIsRoleModalOpen(false)}
        title="Crear Rol Personalizado"
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <Input
            label="Código Único (Mayúsculas sin espacios) *"
            required
            placeholder="TECH_SPECIALIST"
            value={roleForm.code}
            onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value.toUpperCase() })}
          />
          <Input
            label="Nombre del Rol *"
            required
            placeholder="Técnico Especialista"
            value={roleForm.name}
            onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
          />
          <Input
            label="Descripción"
            placeholder="Funciones y alcance del rol..."
            value={roleForm.description}
            onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsRoleModalOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit">
              Crear Rol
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
