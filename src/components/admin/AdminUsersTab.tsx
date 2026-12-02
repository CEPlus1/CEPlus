import {
  Building2,
  KeyRound,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  Wrench,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { ManagedUserRecord, UserRole } from '../../types';

interface AdminUsersTabProps {
  users: ManagedUserRecord[];
  currentAdminEmail: string;
  onToggleUserActive: (userId: string) => void;
  onToggleUserRole: (userId: string) => void;
  onResetUserPassword: (user: ManagedUserRecord) => Promise<{ ok: boolean; message: string }>;
  onDeleteUser: (userId: string) => void;
  onAddManagedUser: (payload: {
    fullName: string;
    email: string;
    role: UserRole;
    initialSchoolName?: string;
  }) => { ok: boolean; error?: string };
  onEnterSupportMode: (user: ManagedUserRecord, schoolId?: string) => void;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function AdminUsersTab({
  users,
  currentAdminEmail,
  onToggleUserActive,
  onToggleUserRole,
  onResetUserPassword,
  onDeleteUser,
  onAddManagedUser,
  onEnterSupportMode,
}: AdminUsersTabProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);

  // Modal para dar de alta / pre-registrar un usuario gestionado
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('user');
  const [newSchool, setNewSchool] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const totalUsers = users.length;
    const admins = users.filter((u) => u.role === 'admin').length;
    const active = users.filter((u) => u.active).length;
    const totalSchools = users.reduce((acc, u) => acc + u.schools.length, 0);
    return { totalUsers, admins, active, totalSchools };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'inactive' && u.active) return false;
      if (!q) return true;
      const schoolsText = u.schools.map((s) => `${s.name} ${s.city}`).join(' ');
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        schoolsText.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const handleResetPassword = async (user: ManagedUserRecord) => {
    setResettingId(user.id);
    setActionNotice(null);
    try {
      const res = await onResetUserPassword(user);
      setActionNotice({
        tone: res.ok ? 'ok' : 'error',
        text: res.message,
      });
    } finally {
      setResettingId(null);
    }
  };

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAddError(null);
    const res = onAddManagedUser({
      fullName: newName,
      email: newEmail,
      role: newRole,
      initialSchoolName: newSchool.trim() || undefined,
    });
    if (!res.ok) {
      setAddError(res.error || 'No se pudo registrar el usuario.');
      return;
    }
    setNewName('');
    setNewEmail('');
    setNewRole('user');
    setNewSchool('');
    setIsAddModalOpen(false);
    setActionNotice({
      tone: 'ok',
      text: 'Usuario registrado en el directorio global con su espacio listo para soporte.',
    });
  };

  return (
    <div className="space-y-5">
      {/* Resumen numérico plano de 4 columnas */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">Usuarios registrados</div>
          <div
            data-testid="admin-kpi-users"
            className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900"
          >
            {metrics.totalUsers}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">Cuentas activas</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-900">
            {metrics.active}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">Administradores</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F2942]">
            {metrics.admins}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs text-slate-500">Colegios registrados</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {metrics.totalSchools}
          </div>
        </div>
      </div>

      {actionNotice && (
        <div
          role={actionNotice.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-md border px-4 py-2.5 text-xs font-medium ${
            actionNotice.tone === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-amber-200 bg-amber-50 text-amber-950'
          }`}
        >
          <span>{actionNotice.text}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            aria-label="Cerrar notificación"
            className="rounded p-1 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Barra de búsqueda y filtros */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Buscar usuarios o centros"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, correo o colegio..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filtrar por rol"
            className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-1 self-start"
          >
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'admin', label: 'Admin' },
                { id: 'user', label: 'Estándar' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={roleFilter === opt.id}
                onClick={() => setRoleFilter(opt.id)}
                className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  roleFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filtrar por estado de cuenta"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
            }
            className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-emerald-800 focus:outline-none"
          >
            <option value="all">Estado: Todos</option>
            <option value="active">Solo activas</option>
            <option value="inactive">Solo desactivadas</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setAddError(null);
            setIsAddModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Registrar usuario
        </button>
      </div>

      {/* Tabla principal de usuarios y centros */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500">
                <th className="py-3 pl-4 pr-3 font-semibold">Usuario</th>
                <th className="px-3 py-3 font-semibold">Rol</th>
                <th className="px-3 py-3 font-semibold">Estado</th>
                <th className="px-3 py-3 font-semibold">Alta / Acceso</th>
                <th className="px-3 py-3 font-semibold">Centros escolares</th>
                <th className="py-3 pl-3 pr-4 text-right font-semibold">
                  Acciones y soporte
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No se encontraron cuentas con los criterios aplicados.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const isProtectedAdmin =
                    Boolean(user.isBaseAdmin) ||
                    user.email.toLowerCase() === currentAdminEmail.toLowerCase();
                  const isConfirmingDelete = confirmDeleteId === user.id;

                  return (
                    <tr
                      key={user.id}
                      data-testid={`admin-user-row-${user.email}`}
                      className={`transition-colors hover:bg-slate-50/70 ${
                        !user.active ? 'bg-slate-50/60 text-slate-500' : ''
                      }`}
                    >
                      <td className="py-3.5 pl-4 pr-3">
                        <div className="font-semibold text-slate-900">
                          {user.fullName}
                          {user.isBaseAdmin && (
                            <span className="ml-2 text-[11px] font-medium text-[#0F2942]">
                              · Cuenta base
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {user.email}
                        </div>
                      </td>

                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            user.role === 'admin'
                              ? 'text-[#0F2942]'
                              : 'text-slate-600'
                          }`}
                        >
                          {user.role === 'admin' && (
                            <Shield className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                          )}
                          {user.role === 'admin' ? 'Superadmin' : 'Usuario'}
                        </span>
                      </td>

                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            user.active ? 'text-emerald-800' : 'text-red-700'
                          }`}
                        >
                          {user.active ? 'Activa' : 'Desactivada'}
                        </span>
                      </td>

                      <td className="px-3 py-3.5 font-mono text-[11px] tabular-nums text-slate-600 whitespace-nowrap">
                        <div>Alta: {formatShortDate(user.createdAt)}</div>
                        <div className="text-slate-400">
                          Últ.: {formatShortDate(user.lastLoginAt)}
                        </div>
                      </td>

                      <td className="px-3 py-3.5">
                        {user.schools.length === 0 ? (
                          <span className="text-slate-400">Sin centros aún</span>
                        ) : (
                          <div className="space-y-1">
                            {user.schools.slice(0, 3).map((school) => (
                              <div
                                key={school.id}
                                className="flex items-center gap-1.5 text-slate-700"
                              >
                                <Building2
                                  className="h-3 w-3 text-slate-400 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate max-w-[180px] font-medium">
                                  {school.name}
                                </span>
                                {school.totalDiners > 0 && (
                                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                                    ({school.totalDiners})
                                  </span>
                                )}
                              </div>
                            ))}
                            {user.schools.length > 3 && (
                              <div className="text-[11px] text-slate-400">
                                +{user.schools.length - 3} centro(s) más
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            data-testid={`support-btn-${user.email}`}
                            onClick={() =>
                              onEnterSupportMode(user, user.schools[0]?.id)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-700 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-950 hover:bg-emerald-100 whitespace-nowrap"
                          >
                            <Wrench className="h-3 w-3" aria-hidden="true" />
                            Entrar como soporte
                          </button>

                          <button
                            type="button"
                            disabled={isProtectedAdmin}
                            onClick={() => onToggleUserRole(user.id)}
                            title={
                              isProtectedAdmin
                                ? 'La cuenta base de administrador no puede cambiar de rol'
                                : user.role === 'admin'
                                  ? 'Cambiar a Usuario estándar'
                                  : 'Promover a Administrador'
                            }
                            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                          >
                            {user.role === 'admin' ? 'Pasar a usuario' : 'Hacer admin'}
                          </button>

                          <button
                            type="button"
                            disabled={isProtectedAdmin}
                            onClick={() => onToggleUserActive(user.id)}
                            title={
                              isProtectedAdmin
                                ? 'La cuenta base de administrador no se puede desactivar'
                                : user.active
                                  ? 'Desactivar cuenta'
                                  : 'Activar cuenta'
                            }
                            aria-label={
                              user.active
                                ? `Desactivar cuenta ${user.email}`
                                : `Activar cuenta ${user.email}`
                            }
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap ${
                              user.active
                                ? 'border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                            }`}
                          >
                            {user.active ? (
                              <>
                                <UserX className="h-3 w-3" aria-hidden="true" />
                                Desactivar
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3 w-3" aria-hidden="true" />
                                Activar
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={resettingId === user.id}
                            onClick={() => void handleResetPassword(user)}
                            title="Enviar recuperación de contraseña"
                            aria-label={`Restablecer contraseña de ${user.email}`}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>

                          {isConfirmingDelete ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteUser(user.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded px-1.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isProtectedAdmin}
                              onClick={() => setConfirmDeleteId(user.id)}
                              title={
                                isProtectedAdmin
                                  ? 'No se puede eliminar la cuenta base de administrador'
                                  : `Eliminar cuenta ${user.email}`
                              }
                              aria-label={`Eliminar cuenta ${user.email}`}
                              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
      </div>

      {/* Modal para registrar un usuario gestionado en el directorio */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-add-user-title"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3
                id="admin-add-user-title"
                className="font-display text-base font-bold text-slate-900"
              >
                Registrar usuario en el directorio
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Cerrar modal"
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4 p-5">
              {addError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {addError}
                </div>
              )}

              <div>
                <label
                  htmlFor="adm-new-name"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Nombre completo *
                </label>
                <input
                  id="adm-new-name"
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Carlos Ruiz Navarro"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="adm-new-email"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Correo electrónico *
                </label>
                <input
                  id="adm-new-email"
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="responsable@centro.es"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="adm-new-role"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Rol inicial
                  </label>
                  <select
                    id="adm-new-role"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                  >
                    <option value="user">Usuario estándar</option>
                    <option value="admin">Administrador</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="adm-new-school"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Primer centro (opcional)
                  </label>
                  <input
                    id="adm-new-school"
                    type="text"
                    value={newSchool}
                    onChange={(e) => setNewSchool(e.target.value)}
                    placeholder="Ej. CEIP Cervantes"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Guardar usuario
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
