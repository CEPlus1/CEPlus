import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  ImageUp,
  Info,
  KeyRound,
  LifeBuoy,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ChangeEvent,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  extractCloudRowEmail,
  extractCloudRowSchoolMeta,
  fetchAllCloudUserDataRows,
  isOwnCloudDirectoryRow,
} from '../services/cloudStorageService';
import {
  AuthUser,
  CloudUserDataDirectoryRow,
  Ingredient,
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
  supportSession?: SupportSessionState | null;
  onSelectSchool: (id: string) => void;
  onEnterRemoteCloudRow?: (row: CloudUserDataDirectoryRow) => void;
  onExitSupportMode?: () => void;
  onCloudDirectoryCountChange?: (count: number) => void;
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

function formatCloudUpdatedAt(iso: string): string {
  if (!iso || !iso.trim()) return 'Sin fecha';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(parsed);
  } catch {
    return parsed.toISOString();
  }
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
  supportSession = null,
  onSelectSchool,
  onEnterRemoteCloudRow,
  onExitSupportMode,
  onCloudDirectoryCountChange,
  onSaveSchool,
  onDeleteSchool,
  onCloneCatalogForSchool,
  onRevertCatalogToShared,
}: SchoolsViewProps) {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const lastSignalRef = useRef<number>(0);
  const lastEditActiveSignalRef = useRef<number>(0);
  const [globalSearch, setGlobalSearch] = useState('');
  const [cloudRows, setCloudRows] = useState<CloudUserDataDirectoryRow[]>([]);
  const [cloudLoading, setCloudLoading] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudIsLocalMode, setCloudIsLocalMode] = useState<boolean>(false);
  const [supabaseAuthEmail, setSupabaseAuthEmail] = useState<string | null>(null);
  const [supabaseAuthUserId, setSupabaseAuthUserId] = useState<string | null>(null);
  const [hasFetchedCloud, setHasFetchedCloud] = useState<boolean>(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const isAdmin = currentAuthUser?.role === 'admin';

  const loadCloudDirectory = useCallback(async () => {
    if (!isAdmin) return;
    setCloudLoading(true);
    setCloudError(null);
    try {
      const res = await fetchAllCloudUserDataRows();
      setCloudIsLocalMode(res.isLocalMode);
      setSupabaseAuthEmail(res.authenticatedEmail);
      setSupabaseAuthUserId(res.authenticatedUserId);
      if (res.ok) {
        setCloudRows(res.rows);
        setCloudError(null);
        if (!res.isLocalMode) {
          onCloudDirectoryCountChange?.(res.rows.length);
        }
      } else {
        setCloudRows([]);
        setCloudError(
          res.error ||
            'No se pudo obtener el listado global de public.user_data en Supabase.'
        );
      }
    } finally {
      setCloudLoading(false);
      setHasFetchedCloud(true);
    }
  }, [isAdmin, onCloudDirectoryCountChange]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadCloudDirectory();
  }, [isAdmin, loadCloudDirectory]);

  const enrichedCloudRows = useMemo(() => {
    if (!isAdmin) return [];
    return cloudRows.map((row) => {
      const meta = extractCloudRowSchoolMeta(row);
      const email = extractCloudRowEmail(row);
      const isOwnAccount = isOwnCloudDirectoryRow(
        row,
        currentAuthUser,
        supabaseAuthEmail,
        supabaseAuthUserId
      );
      const isActiveRemote = Boolean(
        supportSession && supportSession.targetUserId === row.user_id
      );
      return {
        row,
        schoolName: meta.schoolName,
        hasConfiguredSchool: meta.hasConfiguredSchool,
        schoolCount: meta.schoolCount,
        schoolCity: meta.city,
        totalDiners: meta.totalDiners,
        email,
        updatedAtLabel: formatCloudUpdatedAt(row.updated_at),
        isOwnAccount,
        isActiveRemote,
      };
    });
  }, [
    isAdmin,
    cloudRows,
    currentAuthUser,
    supabaseAuthEmail,
    supabaseAuthUserId,
    supportSession,
  ]);

  const filteredCloudRows = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return enrichedCloudRows;
    return enrichedCloudRows.filter(
      (item) =>
        item.schoolName.toLowerCase().includes(q) ||
        item.schoolCity.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.row.user_id.toLowerCase().includes(q)
    );
  }, [enrichedCloudRows, globalSearch]);

  const otherAccountsCount = useMemo(
    () => enrichedCloudRows.filter((item) => !item.isOwnAccount).length,
    [enrichedCloudRows]
  );

  const diagnosticAuthEmail =
    supabaseAuthEmail || currentAuthUser?.email || 'Sin correo detectado';
  const showSparseDiagnostic =
    hasFetchedCloud &&
    !cloudLoading &&
    !cloudError &&
    (cloudRows.length === 0 || otherAccountsCount === 0);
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

      {/* Control global de centros escolares (consulta directa a public.user_data en Supabase) */}
      {isAdmin && (
        <section
          data-testid="superadmin-global-schools-directory"
          className="overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-xs"
        >
          <div className="flex flex-col gap-3 border-b border-indigo-100 bg-indigo-50/70 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-indigo-950">
                Control global de centros escolares ({cloudRows.length})
              </h2>
              <p className="mt-0.5 text-xs text-indigo-900/80">
                Listado directo de todas las cuentas guardadas en la nube (Supabase). Entra en modo soporte remoto para revisar o editar menús, recetario, normativa y pedidos de cualquier centro.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-white px-3 py-1.5 text-[11px] font-medium text-indigo-950">
                <Lock className="h-3.5 w-3.5 text-rose-700 shrink-0" aria-hidden="true" />
                <span>RGPD: Empleados siempre bloqueado en remoto</span>
              </div>
              <button
                type="button"
                data-testid="refresh-global-schools-btn"
                onClick={() => void loadCloudDirectory()}
                disabled={cloudLoading}
                className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-950 transition-colors hover:bg-indigo-100/70 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${cloudLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {cloudLoading ? 'Actualizando...' : 'Actualizar listado'}
              </button>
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
                aria-label="Buscar centro escolar o correo del usuario"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Buscar por nombre del centro, localidad o correo..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-700/15"
              />
            </div>

            <div className="text-[11px] text-slate-500">
              {cloudLoading
                ? 'Consultando cuentas en Supabase...'
                : `${otherAccountsCount} ${
                    otherAccountsCount === 1 ? 'cuenta de centro' : 'cuentas de centros'
                  } · ${cloudRows.length} ${
                    cloudRows.length === 1 ? 'registro total' : 'registros totales'
                  }`}
            </div>
          </div>

          {/* Diagnóstico visible ante error de consulta a Supabase */}
          {cloudError && (
            <div
              data-testid="global-schools-error-banner"
              role="alert"
              className="mx-5 my-4 flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-950 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold text-rose-900">
                    Error al consultar las cuentas en Supabase (public.user_data)
                  </p>
                  <p className="break-words font-mono text-[11px] text-rose-800">
                    {cloudError}
                  </p>
                  <p className="text-[11px] text-rose-900/80">
                    Correo autenticado actualmente:{' '}
                    <span className="font-mono font-semibold">
                      {diagnosticAuthEmail}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadCloudDirectory()}
                className="inline-flex items-center gap-1.5 self-start rounded-md border border-rose-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-rose-900 hover:bg-rose-100 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Reintentar
              </button>
            </div>
          )}

          {/* Aviso discreto de diagnóstico cuando la consulta devuelve 0 filas o solo la cuenta del Superadmin */}
          {showSparseDiagnostic && (
            <div
              data-testid="global-schools-rls-diagnostic"
              role="status"
              className="mx-5 my-3 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950"
            >
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1">
                {cloudIsLocalMode ? (
                  <>
                    <p className="font-semibold text-amber-950">
                      Entorno local sin conexión a Supabase
                    </p>
                    <p className="text-[11px] text-amber-900/90">
                      Este listado consulta directamente la tabla{' '}
                      <code className="font-mono font-semibold">public.user_data</code>{' '}
                      de Supabase sin leer datos locales. Sesión iniciada como{' '}
                      <span
                        data-testid="global-schools-auth-email"
                        className="font-mono font-semibold text-amber-950"
                      >
                        {diagnosticAuthEmail}
                      </span>
                      .
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-amber-950">
                      {cloudRows.length === 0
                        ? 'Supabase ha devuelto 0 cuentas en public.user_data.'
                        : 'Supabase solo ha devuelto 1 fila (tu propia cuenta de Superadministrador).'}
                    </p>
                    <p className="text-[11px] text-amber-900/90">
                      Si esperabas ver otros centros registrados, comprueba que la política RLS de lectura global en{' '}
                      <code className="font-mono font-semibold">public.user_data</code>{' '}
                      coincida exactamente con el correo con el que estás autenticado:{' '}
                      <span
                        data-testid="global-schools-auth-email"
                        className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-semibold text-amber-950"
                      >
                        {diagnosticAuthEmail}
                      </span>
                      {supabaseAuthEmail &&
                        currentAuthUser?.email &&
                        supabaseAuthEmail.toLowerCase() !==
                          currentAuthUser.email.toLowerCase() && (
                          <span className="ml-1 text-amber-900">
                            (perfil local: <span className="font-mono">{currentAuthUser.email}</span>)
                          </span>
                        )}
                      .
                    </p>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Centro escolar</th>
                  <th className="px-4 py-2.5">Usuario (email)</th>
                  <th className="px-4 py-2.5">Última actualización</th>
                  <th className="px-5 py-2.5 text-right">Soporte remoto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {cloudLoading && cloudRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-5 py-6 text-center text-xs text-slate-500"
                    >
                      Cargando centros registrados desde Supabase...
                    </td>
                  </tr>
                ) : filteredCloudRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-5 py-6 text-center text-xs text-slate-500"
                    >
                      {globalSearch.trim()
                        ? 'No se encontraron cuentas con los criterios de búsqueda actuales.'
                        : 'No hay registros de centros disponibles en este momento.'}
                    </td>
                  </tr>
                ) : (
                  filteredCloudRows.map((item) => (
                    <tr
                      key={item.row.user_id}
                      data-testid={`global-school-row-${item.row.user_id}`}
                      className={
                        item.isActiveRemote
                          ? 'bg-amber-50/80'
                          : item.isOwnAccount
                            ? 'bg-slate-50/70'
                            : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="px-5 py-3">
                        <div
                          className={`font-semibold ${
                            item.hasConfiguredSchool
                              ? 'text-slate-900'
                              : 'italic text-slate-500'
                          }`}
                        >
                          {item.schoolName}
                        </div>
                        {(item.schoolCity || item.totalDiners > 0 || item.schoolCount > 1) && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {[
                              item.schoolCity,
                              item.totalDiners > 0
                                ? `${item.totalDiners} comensales/día`
                                : '',
                              item.schoolCount > 1
                                ? `${item.schoolCount} centros`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                          <span>{item.email || 'Sin correo en columna'}</span>
                          {item.isOwnAccount && (
                            <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                              Tu cuenta · Superadmin
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                          ID: {item.row.user_id}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[11px]">
                          <Clock className="h-3 w-3 text-slate-400 shrink-0" aria-hidden="true" />
                          {item.updatedAtLabel}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        {item.isActiveRemote ? (
                          <div className="inline-flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-amber-900">
                              Editando en remoto
                            </span>
                            {onExitSupportMode && (
                              <button
                                type="button"
                                onClick={onExitSupportMode}
                                className="rounded-md border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap"
                              >
                                Volver a mi cuenta
                              </button>
                            )}
                          </div>
                        ) : item.isOwnAccount ? (
                          supportSession && onExitSupportMode ? (
                            <button
                              type="button"
                              onClick={onExitSupportMode}
                              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100 whitespace-nowrap"
                            >
                              Volver a mi cuenta
                            </button>
                          ) : schools[0] ? (
                            <button
                              type="button"
                              onClick={() => onSelectSchool(schools[0].id)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              Abrir mi centro
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Tu espacio</span>
                          )
                        ) : (
                          onEnterRemoteCloudRow && (
                            <button
                              type="button"
                              data-testid={`remote-support-btn-${item.row.user_id}`}
                              onClick={() => onEnterRemoteCloudRow(item.row)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-700 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-indigo-800 whitespace-nowrap"
                            >
                              <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
                              Entrar en remoto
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
