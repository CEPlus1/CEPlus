import {
  Building2,
  CheckCircle2,
  Copy,
  ImageUp,
  KeyRound,
  LifeBuoy,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AuthUser,
  Ingredient,
  ManagedUserRecord,
  Recipe,
  School,
  SchoolMenuTemplate,
  SupportSessionState,
} from '../types';
import { formatEuro } from '../utils/calculations';
import { processSchoolLogoFile } from '../utils/imageUtils';
import { SchoolInitialMenuImportPayload } from '../utils/schoolInitialMenuImport';
import { SchoolMenuTemplateSection } from './SchoolMenuTemplateSection';

interface SchoolsViewProps {
  schools: School[];
  activeSchoolId: string | null;
  recipes: Recipe[];
  ingredients: Ingredient[];
  autoOpenModalSignal?: number;
  openEditActiveSchoolSignal?: number;
  currentAuthUser?: AuthUser;
  globalUsers?: ManagedUserRecord[];
  supportSession?: SupportSessionState | null;
  onSelectSchool: (id: string) => void;
  onEnterSupportMode?: (user: ManagedUserRecord, schoolId?: string) => void;
  onExitSupportMode?: () => void;
  onSaveSchool: (data: {
    id?: string;
    name: string;
    code: string;
    city: string;
    logoDataUrl?: string;
    menuTemplate?: SchoolMenuTemplate;
    initialMenuImport?: SchoolInitialMenuImportPayload | null;
    infantil: number;
    primaria1: number;
    primaria2: number;
    maxDailyBudget: number;
  }) => void;
  onDeleteSchool: (id: string) => void;
  onCloneCatalogForSchool: (schoolId: string) => void;
  onRevertCatalogToShared: (schoolId: string) => void;
}

interface SchoolFormState {
  id: string;
  name: string;
  code: string;
  city: string;
  logoDataUrl: string;
  menuTemplate?: SchoolMenuTemplate;
  initialMenuImport: SchoolInitialMenuImportPayload | null;
  infantil: string;
  primaria1: string;
  primaria2: string;
  maxDailyBudget: string;
}

function createEmptySchoolForm(): SchoolFormState {
  return {
    id: '',
    name: '',
    code: '',
    city: '',
    logoDataUrl: '',
    menuTemplate: undefined,
    initialMenuImport: null,
    infantil: '45',
    primaria1: '75',
    primaria2: '65',
    maxDailyBudget: '2.50',
  };
}

export function SchoolsView({
  schools,
  activeSchoolId,
  recipes,
  ingredients,
  autoOpenModalSignal = 0,
  openEditActiveSchoolSignal = 0,
  currentAuthUser,
  globalUsers = [],
  supportSession = null,
  onSelectSchool,
  onEnterSupportMode,
  onExitSupportMode,
  onSaveSchool,
  onDeleteSchool,
  onCloneCatalogForSchool,
  onRevertCatalogToShared,
}: SchoolsViewProps) {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const lastSignalRef = useRef<number>(0);
  const lastEditActiveSignalRef = useRef<number>(0);
  const [globalSearch, setGlobalSearch] = useState('');
  const [globalStatusFilter, setGlobalStatusFilter] = useState<
    'all' | 'active' | 'inactive'
  >('all');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const isAdmin = currentAuthUser?.role === 'admin';

  const globalDirectoryRows = useMemo(() => {
    if (!isAdmin) return [];
    const q = globalSearch.trim().toLowerCase();
    const rows: Array<{
      rowKey: string;
      user: ManagedUserRecord;
      schoolId?: string;
      schoolName: string;
      schoolCity?: string;
      totalDiners: number;
      isOwnAccount: boolean;
      isActiveRemote: boolean;
    }> = [];

    for (const user of globalUsers) {
      if (globalStatusFilter === 'active' && !user.active) continue;
      if (globalStatusFilter === 'inactive' && user.active) continue;

      const isOwnAccount = Boolean(
        currentAuthUser && user.id === currentAuthUser.id
      );

      if (user.schools && user.schools.length > 0) {
        for (const s of user.schools) {
          const matchesQuery =
            !q ||
            s.name.toLowerCase().includes(q) ||
            (s.city ?? '').toLowerCase().includes(q) ||
            user.fullName.toLowerCase().includes(q) ||
            user.email.toLowerCase().includes(q);
          if (!matchesQuery) continue;

          const isActiveRemote = Boolean(
            supportSession &&
              supportSession.targetUserId === user.id &&
              (!supportSession.targetSchoolId ||
                supportSession.targetSchoolId === s.id)
          );

          rows.push({
            rowKey: `${user.id}:${s.id}`,
            user,
            schoolId: s.id,
            schoolName: s.name,
            schoolCity: s.city,
            totalDiners: s.totalDiners ?? 0,
            isOwnAccount,
            isActiveRemote,
          });
        }
      } else {
        const matchesQuery =
          !q ||
          user.fullName.toLowerCase().includes(q) ||
          user.email.toLowerCase().includes(q);
        if (!matchesQuery) continue;

        const isActiveRemote = Boolean(
          supportSession && supportSession.targetUserId === user.id
        );

        rows.push({
          rowKey: `${user.id}:empty`,
          user,
          schoolId: undefined,
          schoolName: 'Sin centro configurado aún',
          schoolCity: undefined,
          totalDiners: 0,
          isOwnAccount,
          isActiveRemote,
        });
      }
    }
    return rows;
  }, [
    isAdmin,
    globalUsers,
    globalSearch,
    globalStatusFilter,
    currentAuthUser,
    supportSession,
  ]);
  const [form, setForm] = useState<SchoolFormState>(createEmptySchoolForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [logoProcessing, setLogoProcessing] = useState(false);
  const [menuAnalyzing, setMenuAnalyzing] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const openCreateModal = () => {
    setForm(createEmptySchoolForm());
    setFormError(null);
    setMenuAnalyzing(false);
    setIsModalOpen(true);
  };

  const openEditModal = (school: School) => {
    setForm({
      id: school.id,
      name: school.name,
      code: school.code === 'PENDIENTE' ? '' : school.code,
      city: school.city === 'Sin especificar' ? '' : school.city,
      logoDataUrl: school.logoDataUrl ?? '',
      menuTemplate: school.menuTemplate,
      initialMenuImport: null,
      infantil: String(school.diners.infantil),
      primaria1: String(school.diners.primaria1),
      primaria2: String(school.diners.primaria2),
      maxDailyBudget: String(school.maxDailyBudget),
    });
    setFormError(null);
    setMenuAnalyzing(false);
    setIsModalOpen(true);
  };

  useEffect(() => {
    if (autoOpenModalSignal > 0 && autoOpenModalSignal !== lastSignalRef.current) {
      lastSignalRef.current = autoOpenModalSignal;
      if (schools.length === 0) {
        openCreateModal();
      } else if (schools.length === 1) {
        openEditModal(schools[0]);
      } else {
        openCreateModal();
      }
    }
  }, [autoOpenModalSignal, schools]);

  useEffect(() => {
    if (
      openEditActiveSchoolSignal > 0 &&
      openEditActiveSchoolSignal !== lastEditActiveSignalRef.current
    ) {
      lastEditActiveSignalRef.current = openEditActiveSchoolSignal;
      const target =
        schools.find((s) => s.id === activeSchoolId) ?? schools[0] ?? null;
      if (target) {
        openEditModal(target);
      } else {
        openCreateModal();
      }
    }
  }, [openEditActiveSchoolSignal, schools, activeSchoolId]);

  const handleLogoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setLogoProcessing(true);

    try {
      const compressedDataUrl = await processSchoolLogoFile(file);
      setForm((prev) => ({ ...prev, logoDataUrl: compressedDataUrl }));
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar el logotipo seleccionado.'
      );
    } finally {
      setLogoProcessing(false);
      if (logoInputRef.current) {
        logoInputRef.current.value = '';
      }
    }
  };

  const handleRemoveLogo = () => {
    setForm((prev) => ({ ...prev, logoDataUrl: '' }));
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    const code = form.code.trim();
    const city = form.city.trim();
    const infantil = Math.max(0, Math.round(Number(form.infantil) || 0));
    const primaria1 = Math.max(0, Math.round(Number(form.primaria1) || 0));
    const primaria2 = Math.max(0, Math.round(Number(form.primaria2) || 0));
    const maxDailyBudget = parseFloat(form.maxDailyBudget.replace(',', '.'));

    if (!name) {
      setFormError('Introduce el nombre del colegio o centro escolar.');
      return;
    }
    if (!code) {
      setFormError('Introduce el código de centro.');
      return;
    }
    if (!city) {
      setFormError('Introduce la localidad del centro.');
      return;
    }
    if (!Number.isFinite(maxDailyBudget) || maxDailyBudget <= 0) {
      setFormError('El presupuesto máximo diario debe ser mayor que 0 €.');
      return;
    }

    if (menuAnalyzing) {
      return;
    }

    onSaveSchool({
      id: form.id || undefined,
      name,
      code,
      city,
      logoDataUrl: form.logoDataUrl || undefined,
      menuTemplate: form.menuTemplate,
      initialMenuImport: form.initialMenuImport,
      infantil,
      primaria1,
      primaria2,
      maxDailyBudget: Number(maxDailyBudget.toFixed(2)),
    });
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Control global exclusivo de Superadministrador</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            Colegios y centros escolares
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Supervisa todos los centros registrados en la plataforma, accede en soporte remoto para revisar menús, normativas o pedidos y gestiona tus propios colegios.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Nuevo colegio
        </button>
      </div>

      {/* Directorio global de centros registrados en toda la plataforma (Superadministrador) */}
      {isAdmin && globalUsers.length > 0 && (
        <section
          data-testid="superadmin-global-schools-directory"
          className="overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-xs"
        >
          <div className="flex flex-col gap-3 border-b border-indigo-100 bg-indigo-50/70 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-indigo-950">
                Directorio global de centros registrados ({globalDirectoryRows.length})
              </h2>
              <p className="mt-0.5 text-xs text-indigo-900/80">
                Selecciona cualquier colegio de otro usuario para entrar en Modo Soporte Remoto y asistir en su planificación, calendario, recetas, normativa o pedidos.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-white px-3 py-1.5 text-[11px] font-medium text-indigo-950 shrink-0">
              <Lock className="h-3.5 w-3.5 text-rose-700 shrink-0" aria-hidden="true" />
              <span>RGPD: el módulo de Empleados queda siempre bloqueado en centros ajenos</span>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-b border-slate-100 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="global-schools-search-input"
                aria-label="Buscar colegio o usuario titular"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Buscar por nombre del colegio, localidad o correo del titular..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-700/15"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Filtrar estado de cuenta"
                value={globalStatusFilter}
                onChange={(e) =>
                  setGlobalStatusFilter(
                    e.target.value as 'all' | 'active' | 'inactive'
                  )
                }
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="all">Estado: Todos</option>
                <option value="active">Solo cuentas activas</option>
                <option value="inactive">Solo desactivadas</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Centro escolar</th>
                  <th className="px-4 py-2.5">Usuario titular</th>
                  <th className="px-4 py-2.5">Comensales</th>
                  <th className="px-4 py-2.5">Estado</th>
                  <th className="px-5 py-2.5 text-right">Soporte / Acceso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {globalDirectoryRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-5 py-6 text-center text-xs text-slate-500"
                    >
                      No se encontraron centros con los criterios de búsqueda actuales.
                    </td>
                  </tr>
                ) : (
                  globalDirectoryRows.map((row) => (
                    <tr
                      key={row.rowKey}
                      data-testid={`global-school-row-${row.user.id}`}
                      className={
                        row.isActiveRemote
                          ? 'bg-amber-50/70'
                          : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="px-5 py-3">
                        <div className="font-semibold text-slate-900">
                          {row.schoolName}
                        </div>
                        {row.schoolCity && (
                          <div className="text-[11px] text-slate-500">
                            {row.schoolCity}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">
                          {row.user.fullName}
                          {row.isOwnAccount && (
                            <span className="ml-1.5 text-[11px] font-semibold text-indigo-700">
                              (Tu cuenta)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.user.email}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                        {row.totalDiners > 0 ? `${row.totalDiners}/día` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            row.user.active
                              ? 'text-emerald-800'
                              : 'text-red-700'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              row.user.active ? 'bg-emerald-600' : 'bg-red-500'
                            }`}
                            aria-hidden="true"
                          />
                          {row.user.active ? 'Activo' : 'Desactivado'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        {row.isActiveRemote ? (
                          <div className="inline-flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-amber-900">
                              Editando en soporte
                            </span>
                            {onExitSupportMode && (
                              <button
                                type="button"
                                onClick={onExitSupportMode}
                                className="rounded-md border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap"
                              >
                                Salir
                              </button>
                            )}
                          </div>
                        ) : row.isOwnAccount ? (
                          supportSession && onExitSupportMode ? (
                            <button
                              type="button"
                              onClick={onExitSupportMode}
                              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100 whitespace-nowrap"
                            >
                              Volver a mi espacio
                            </button>
                          ) : row.schoolId ? (
                            <button
                              type="button"
                              onClick={() => onSelectSchool(row.schoolId!)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              Abrir mi centro
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )
                        ) : (
                          onEnterSupportMode && (
                            <button
                              type="button"
                              data-testid={`remote-support-btn-${row.user.id}`}
                              onClick={() =>
                                onEnterSupportMode(row.user, row.schoolId)
                              }
                              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-700 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-indigo-800 whitespace-nowrap"
                            >
                              <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
                              Inspeccionar / Editar en remoto
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Cabecera secundaria para los centros del espacio actualmente abierto */}
      <div className="flex items-center justify-between pt-1">
        <h2 className="font-display text-base font-bold text-slate-900">
          {supportSession
            ? `Centros del espacio en soporte (${supportSession.targetUserName})`
            : 'Centros de tu espacio de trabajo'}
        </h2>
        <span className="text-xs text-slate-500">
          {schools.length} {schools.length === 1 ? 'centro' : 'centros'}
        </span>
      </div>

      {/* Lista de colegios o estado vacío */}
      {schools.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-slate-900">
            Aún no hay centros escolares configurados
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
            Crea tu primer colegio para activar el calendario real de menús, el control de comensales por etapa, el motor normativo y la gestión de pedidos.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Crear mi primer colegio
          </button>
        </div>
      ) : (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {schools.map((school) => {
          const isActive = school.id === activeSchoolId;
          const totalDiners =
            school.diners.infantil +
            school.diners.primaria1 +
            school.diners.primaria2;
          const holidaysCount = Object.keys(school.holidaysByDate ?? {}).length;
          const isDeleting = deleteConfirmId === school.id;

          return (
            <section
              key={school.id}
              data-testid={`school-card-${school.id}`}
              className={`rounded-lg border bg-white p-5 transition-colors ${
                isActive ? 'border-emerald-800' : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  {school.logoDataUrl ? (
                    <img
                      src={school.logoDataUrl}
                      alt={`Logotipo de ${school.name}`}
                      className="h-12 w-12 shrink-0 rounded-md border border-slate-200 bg-white object-contain p-1"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-400"
                    >
                      <Building2 className="h-5 w-5" />
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums font-medium text-slate-700">
                        Cód. {school.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{school.city}</span>
                      {isActive && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Colegio activo
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 font-display text-lg font-bold text-slate-900 truncate">
                      {school.name}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(school)}
                    aria-label={`Editar colegio '${school.name}'`}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  {isDeleting ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteSchool(school.id);
                          setDeleteConfirmId(null);
                        }}
                        className="rounded bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(school.id)}
                      disabled={schools.length <= 1}
                      title={
                        schools.length <= 1
                          ? 'Debe existir al menos un centro escolar'
                          : `Eliminar colegio '${school.name}'`
                      }
                      aria-label={`Eliminar colegio '${school.name}'`}
                      className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Métricas operativas del centro */}
              <div className="mt-4 grid grid-cols-2 gap-3 border-y border-slate-100 py-3.5 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-slate-500">Infantil</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {school.diners.infantil}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Primaria 1</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {school.diners.primaria1}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Primaria 2</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {school.diners.primaria2}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Tope / plaza</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-900">
                    {formatEuro(school.maxDailyBudget)}
                  </div>
                </div>
              </div>

              {/* Estado del recetario y acciones */}
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs text-slate-600">
                  <span className="font-medium text-slate-800">
                    {totalDiners} comensales/día
                  </span>
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    {school.usesCustomCatalog
                      ? 'Recetario propio'
                      : 'Base común'}
                  </span>
                  {holidaysCount > 0 && (
                    <>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span>
                        {holidaysCount} festivo{holidaysCount === 1 ? '' : 's'}
                      </span>
                    </>
                  )}
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={
                      school.menuTemplate?.isCustom
                        ? 'font-medium text-emerald-800'
                        : 'text-slate-500'
                    }
                  >
                    {school.menuTemplate?.isCustom
                      ? 'Formato menú propio'
                      : 'Formato menú estándar'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {school.usesCustomCatalog ? (
                    <button
                      type="button"
                      onClick={() => onRevertCatalogToShared(school.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Usar base compartida
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onCloneCatalogForSchool(school.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Clonar/Personalizar recetario propio
                    </button>
                  )}

                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => onSelectSchool(school.id)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Activar centro
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
      )}

      {/* Modal Alta / Edición de colegio con subida de logotipo personalizado */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="school-modal-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2
                id="school-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {form.id ? 'Editar colegio' : 'Nuevo colegio / centro'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Cerrar formulario de colegio"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-4 overflow-y-auto p-6"
            >
              {formError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
                >
                  {formError}
                </div>
              )}

              {/* Logotipo personalizado del centro */}
              <div className="rounded-md border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-4">
                  {form.logoDataUrl ? (
                    <img
                      src={form.logoDataUrl}
                      alt="Vista previa del logotipo del colegio"
                      data-testid="school-logo-preview"
                      className="h-16 w-16 shrink-0 rounded-md border border-slate-200 bg-white object-contain p-1.5"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 bg-white text-slate-400"
                    >
                      <ImageUp className="h-6 w-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="school-logo-input"
                      className="block text-xs font-semibold text-slate-800"
                    >
                      Logotipo personalizado del colegio
                    </label>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      PNG, JPG o SVG. Se redimensiona y comprime automáticamente antes de guardarlo.
                    </p>
                    <input
                      ref={logoInputRef}
                      id="school-logo-input"
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml"
                      onChange={handleLogoFileChange}
                      className="sr-only"
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="school-logo-input"
                        className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ImageUp className="h-3.5 w-3.5" aria-hidden="true" />
                        {logoProcessing
                          ? 'Procesando...'
                          : form.logoDataUrl
                            ? 'Cambiar logotipo'
                            : 'Subir logotipo'}
                      </label>
                      {form.logoDataUrl && (
                        <button
                          type="button"
                          onClick={handleRemoveLogo}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Eliminar logotipo
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="school-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nombre del colegio *
                </label>
                <input
                  id="school-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ej. CEIP Miguel de Cervantes"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="school-code"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Código de centro *
                  </label>
                  <input
                    id="school-code"
                    type="text"
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="Ej. 28045123"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="school-city"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Localidad *
                  </label>
                  <input
                    id="school-city"
                    type="text"
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="Ej. Madrid"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="school-infantil"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Comensales Infantil
                  </label>
                  <input
                    id="school-infantil"
                    type="number"
                    min="0"
                    step="1"
                    value={form.infantil}
                    onChange={(e) =>
                      setForm({ ...form, infantil: e.target.value })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="school-p1"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Comensales Primaria 1
                  </label>
                  <input
                    id="school-p1"
                    type="number"
                    min="0"
                    step="1"
                    value={form.primaria1}
                    onChange={(e) =>
                      setForm({ ...form, primaria1: e.target.value })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="school-p2"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Comensales Primaria 2
                  </label>
                  <input
                    id="school-p2"
                    type="number"
                    min="0"
                    step="1"
                    value={form.primaria2}
                    onChange={(e) =>
                      setForm({ ...form, primaria2: e.target.value })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="school-budget"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Presupuesto máximo diario por plaza (€) *
                </label>
                <input
                  id="school-budget"
                  type="number"
                  step="0.05"
                  min="0.50"
                  max="15"
                  required
                  value={form.maxDailyBudget}
                  onChange={(e) =>
                    setForm({ ...form, maxDailyBudget: e.target.value })
                  }
                  className="w-full sm:w-48 rounded-md border border-slate-300 px-3 py-2 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Se sincroniza automáticamente con la regla de coste máximo diario del motor normativo del centro.
                </p>
              </div>

              {/* Adjuntar menú para análisis inicial automático */}
              {(() => {
                const editingSchool = form.id
                  ? schools.find((s) => s.id === form.id)
                  : undefined;
                const targetRecipes =
                  editingSchool?.usesCustomCatalog && editingSchool.customRecipes
                    ? editingSchool.customRecipes
                    : recipes;
                const targetIngredients =
                  editingSchool?.usesCustomCatalog && editingSchool.customIngredients
                    ? editingSchool.customIngredients
                    : ingredients;

                return (
                  <SchoolMenuTemplateSection
                    schoolName={form.name}
                    recipes={targetRecipes}
                    ingredients={targetIngredients}
                    calendarConfig={editingSchool?.calendarConfig}
                    initialImport={form.initialMenuImport}
                    onChangeInitialImport={(nextImport) =>
                      setForm((prev) => ({ ...prev, initialMenuImport: nextImport }))
                    }
                    onAnalyzingChange={setMenuAnalyzing}
                  />
                );
              })()}

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={logoProcessing || menuAnalyzing}
                  className="rounded-md bg-emerald-900 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {menuAnalyzing
                    ? 'Analizando menú inicial...'
                    : form.id
                      ? 'Guardar cambios'
                      : 'Crear colegio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
