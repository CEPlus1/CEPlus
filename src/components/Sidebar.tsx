import {
  BookOpen,
  Building2,
  CalendarDays,
  Cloud,
  CloudOff,
  KeyRound,
  Library,
  Lock,
  LogOut,
  Megaphone,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingCart,
  Users,
  X,
} from 'lucide-react';
import {
  AuthUser,
  GlobalBrandingConfig,
  ModuleId,
  NovedadItem,
  School,
} from '../types';
import { CePlusLogo } from './CePlusLogo';

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  schools: School[];
  activeSchool: School | null;
  onSelectSchool: (id: string) => void;
  onQuickConfigureSchool: () => void;
  onOpenMySchoolSettings: () => void;
  onOpenWelcomePanel: () => void;
  onRequestLoadDemo: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  authUser: AuthUser;
  branding?: GlobalBrandingConfig;
  isForeignSupportMode?: boolean;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error' | 'local';
  lastSyncedAt?: string | null;
  cloudSyncError?: string | null;
  onManualCloudSync?: () => void;
  activeNovedadBanner?: NovedadItem | null;
  onDismissNovedadBanner?: (id: string) => void;
  onLogout: () => void;
  counts: {
    schools: number;
    globalSchools?: number;
    employees: number;
    ingredients: number;
    recipes: number;
    activeRules: number;
    managedUsers?: number;
  };
}

const NAV_ITEMS: {
  id: Exclude<ModuleId, 'admin'>;
  label: string;
  icon: typeof CalendarDays;
}[] = [
  { id: 'planner', label: 'Planificador de menús', icon: CalendarDays },
  { id: 'schools', label: 'Colegios', icon: Building2 },
  { id: 'employees', label: 'Empleados', icon: Users },
  { id: 'recipes', label: 'Recetario y escandallos', icon: BookOpen },
  { id: 'ingredients', label: 'Ingredientes y proveedores', icon: Package },
  { id: 'procurement', label: 'Pedidos y producción', icon: ShoppingCart },
  { id: 'rules', label: 'Motor normativo', icon: ShieldCheck },
  { id: 'resources', label: 'Recursos y Enlaces', icon: Library },
];

export function Sidebar({
  activeModule,
  onSelectModule,
  schools,
  activeSchool,
  onSelectSchool,
  onQuickConfigureSchool,
  onOpenMySchoolSettings,
  onOpenWelcomePanel,
  onRequestLoadDemo,
  mobileOpen,
  onCloseMobile,
  authUser,
  branding,
  isForeignSupportMode = false,
  cloudSyncStatus = 'idle',
  lastSyncedAt = null,
  cloudSyncError = null,
  onManualCloudSync,
  activeNovedadBanner = null,
  onDismissNovedadBanner,
  onLogout,
  counts,
}: SidebarProps) {
  const isAdmin = authUser.role === 'admin';

  const getMeta = (id: ModuleId): string | null => {
    if (id === 'schools') {
      return String(
        isAdmin && typeof counts.globalSchools === 'number'
          ? counts.globalSchools
          : counts.schools
      );
    }
    if (id === 'employees') return String(counts.employees);
    if (id === 'ingredients') return String(counts.ingredients);
    if (id === 'recipes') return String(counts.recipes);
    if (id === 'rules') return String(counts.activeRules);
    return null;
  };

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    // Ocultar por completo la pestaña "Colegios" para usuarios estándar
    if (item.id === 'schools' && !isAdmin) return false;
    return true;
  });

  const userInitials = authUser.fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Banner temporal de novedades (48h) justo encima del logotipo */}
      {activeNovedadBanner && (
        <div
          data-testid="sidebar-novedad-banner"
          role="status"
          className="flex items-start gap-2 border-b border-emerald-200/80 bg-emerald-50/90 px-3 py-2 text-[11px] leading-snug text-emerald-950"
        >
          <Megaphone
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-emerald-900">
              {activeNovedadBanner.titulo || 'Novedad'}
            </p>
            <p className="mt-0.5 break-words text-emerald-950/90">
              {activeNovedadBanner.texto}
            </p>
          </div>
          {onDismissNovedadBanner && (
            <button
              type="button"
              data-testid="dismiss-novedad-banner-btn"
              onClick={() => onDismissNovedadBanner(activeNovedadBanner.id)}
              aria-label="Cerrar aviso de novedad"
              className="shrink-0 rounded p-0.5 text-emerald-800/70 transition-colors hover:bg-emerald-100 hover:text-emerald-950 focus-visible:outline-2 focus-visible:outline-emerald-800"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Cabecera con logotipo global dinámico */}
      <div className="flex h-16 items-center justify-between px-4 border-b border-slate-200">
        <CePlusLogo branding={branding} />
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Cerrar menú lateral"
          className="lg:hidden rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-800"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Centro escolar activo */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3">
        {isAdmin ? (
          <>
            <button
              type="button"
              data-testid="sidebar-open-welcome-btn"
              onClick={() => {
                onOpenWelcomePanel();
                onCloseMobile();
              }}
              title="Abrir panel de inicio y configuración rápida"
              className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 transition-colors hover:text-emerald-900 focus-visible:outline-2 focus-visible:outline-emerald-800 rounded"
            >
              <span>Mi centro escolar</span>
              <span className="text-slate-400 font-normal">· Inicio</span>
            </button>
            {activeSchool ? (
              <>
                <div className="flex items-center gap-2">
                  {activeSchool.logoDataUrl && (
                    <img
                      src={activeSchool.logoDataUrl}
                      alt={`Logotipo de ${activeSchool.name}`}
                      className="h-8 w-8 shrink-0 rounded border border-slate-200 bg-white object-contain p-0.5"
                    />
                  )}
                  <select
                    id="sidebar-school-selector"
                    aria-label="Seleccionar colegio activo"
                    value={activeSchool.id}
                    onChange={(e) => onSelectSchool(e.target.value)}
                    className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  >
                    {schools.map((school) => (
                      <option key={school.id} value={school.id}>
                        {school.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenWelcomePanel();
                      onCloseMobile();
                    }}
                    className="truncate text-left hover:text-emerald-900 transition-colors"
                  >
                    {activeSchool.city || activeSchool.code
                      ? [
                          activeSchool.city,
                          activeSchool.code ? `Cód. ${activeSchool.code}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : activeSchool.name}
                  </button>
                  <span className="shrink-0 text-emerald-900 font-medium">
                    {activeSchool.usesCustomCatalog ? 'Catálogo propio' : 'Base común'}
                  </span>
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-slate-500">
                  Aún no has añadido ningún colegio.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onQuickConfigureSchool();
                    onCloseMobile();
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Configurar mi colegio
                </button>
              </div>
            )}
          </>
        ) : activeSchool ? (
          <>
            <button
              type="button"
              data-testid="sidebar-open-welcome-btn"
              onClick={() => {
                onOpenWelcomePanel();
                onCloseMobile();
              }}
              title="Abrir panel de inicio y configuración rápida"
              className="group w-full rounded-md px-1.5 py-1 -mx-1.5 -mt-1 text-left transition-colors hover:bg-white hover:ring-1 hover:ring-emerald-700/30 focus-visible:outline-2 focus-visible:outline-emerald-800"
            >
              <span className="block text-[11px] font-semibold text-slate-600 group-hover:text-emerald-900 mb-1">
                Mi centro escolar
              </span>
              <div className="flex items-center gap-2">
                {activeSchool.logoDataUrl && (
                  <img
                    src={activeSchool.logoDataUrl}
                    alt={`Logotipo de ${activeSchool.name}`}
                    className="h-8 w-8 shrink-0 rounded border border-slate-200 bg-white object-contain p-0.5"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p
                    data-testid="sidebar-assigned-school-name"
                    className="truncate text-xs font-semibold text-slate-900 group-hover:text-emerald-950"
                  >
                    {activeSchool.name}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {activeSchool.city || activeSchool.code
                      ? [
                          activeSchool.city,
                          activeSchool.code ? `Cód. ${activeSchool.code}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : 'Datos por completar'}
                  </p>
                </div>
              </div>
            </button>
            <button
              type="button"
              data-testid="sidebar-my-school-settings-btn"
              onClick={() => {
                onOpenMySchoolSettings();
                onCloseMobile();
              }}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-700/50 hover:bg-emerald-50/50 hover:text-emerald-950 whitespace-nowrap"
            >
              <Settings className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Ajustes de mi centro
            </button>
          </>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              data-testid="sidebar-open-welcome-btn"
              onClick={() => {
                onOpenWelcomePanel();
                onCloseMobile();
              }}
              className="block text-[11px] font-semibold text-slate-600 hover:text-emerald-900 mb-1"
            >
              Mi centro escolar
            </button>
            <p className="text-xs text-slate-500">
              Aún no has añadido ningún colegio.
            </p>
            <button
              type="button"
              onClick={() => {
                onQuickConfigureSchool();
                onCloseMobile();
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Configurar mi colegio
            </button>
          </div>
        )}
      </div>

      <nav aria-label="Navegación principal" className="flex-1 overflow-y-auto px-3 py-3.5 flex flex-col justify-between gap-4">
        <ul className="space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            const isSchoolsAdminTab = item.id === 'schools' && isAdmin;
            const isEmployeesRgpdLocked =
              item.id === 'employees' && isForeignSupportMode;
            const countText = isEmployeesRgpdLocked ? null : getMeta(item.id);

            if (isSchoolsAdminTab) {
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    data-testid="sidebar-schools-nav"
                    onClick={() => {
                      onSelectModule(item.id);
                      onCloseMobile();
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2.5 text-[13.5px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-indigo-700 ${
                      isActive
                        ? 'border-indigo-700 bg-indigo-700 text-white shadow-xs'
                        : 'border-indigo-200 bg-indigo-50/85 text-indigo-950 hover:border-indigo-300 hover:bg-indigo-100/80'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-indigo-200' : 'text-indigo-600'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="whitespace-nowrap">{item.label}</span>
                      <KeyRound
                        className={`h-3 w-3 shrink-0 ${
                          isActive ? 'text-amber-300' : 'text-indigo-500'
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                    {countText !== null && (
                      <span
                        className={`font-mono text-xs tabular-nums shrink-0 ${
                          isActive ? 'text-indigo-100' : 'text-indigo-700'
                        }`}
                      >
                        {countText}
                      </span>
                    )}
                  </button>
                </li>
              );
            }

            if (isEmployeesRgpdLocked) {
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    data-testid="sidebar-employees-rgpd-locked"
                    onClick={() => {
                      onSelectModule(item.id);
                      onCloseMobile();
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    title="Sección restringida por RGPD en soporte remoto"
                    className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2.5 text-[13.5px] font-medium transition-colors duration-150 ${
                      isActive
                        ? 'border-rose-300 bg-rose-50 text-rose-900 font-semibold'
                        : 'border-dashed border-slate-200 bg-slate-50/80 text-slate-400 hover:border-rose-200 hover:bg-rose-50/50 hover:text-rose-800'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Lock
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isActive ? 'text-rose-700' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </span>
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-rose-700 shrink-0">
                      RGPD
                    </span>
                  </button>
                </li>
              );
            }

            return (
              <li key={item.id}>
                <button
                  type="button"
                  data-testid={`sidebar-nav-${item.id}`}
                  onClick={() => {
                    onSelectModule(item.id);
                    onCloseMobile();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2.5 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-emerald-800 ${
                    isActive
                      ? 'bg-emerald-950/6 text-emerald-950 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-emerald-800' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </span>
                  {countText !== null && (
                    <span className="font-mono text-xs tabular-nums text-slate-400 shrink-0">
                      {countText}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {/* Pestaña destacada exclusiva para Superadministrador */}
        {isAdmin && (
          <div className="border-t border-slate-200 pt-3">
            <button
              type="button"
              data-testid="sidebar-admin-nav"
              onClick={() => {
                onSelectModule('admin');
                onCloseMobile();
              }}
              aria-current={activeModule === 'admin' ? 'page' : undefined}
              className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2.5 text-[13.5px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-emerald-800 ${
                activeModule === 'admin'
                  ? 'border-[#0F2942] bg-[#0F2942] text-white'
                  : 'border-slate-200 bg-slate-50 text-[#0F2942] hover:border-emerald-700/40 hover:bg-emerald-50/60'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Shield
                  className={`h-4 w-4 shrink-0 ${
                    activeModule === 'admin' ? 'text-emerald-300' : 'text-emerald-700'
                  }`}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">Administración</span>
              </span>
              {typeof counts.managedUsers === 'number' && (
                <span
                  className={`font-mono text-xs tabular-nums shrink-0 ${
                    activeModule === 'admin' ? 'text-slate-200' : 'text-slate-500'
                  }`}
                >
                  {counts.managedUsers}
                </span>
              )}
            </button>
          </div>
        )}
      </nav>

      {/* Usuario autenticado, sincronización manual y cierre de sesión */}
      <div className="border-t border-slate-200 p-4 space-y-2.5 bg-slate-50/50">
        {onManualCloudSync && (
          <div
            data-testid="sidebar-cloud-sync-box"
            className={`rounded-md border px-2.5 py-2 space-y-1.5 text-[11px] ${
              cloudSyncStatus === 'error'
                ? 'border-rose-200 bg-rose-50/70 text-rose-800'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
            title={
              cloudSyncStatus === 'error' && cloudSyncError
                ? `Error al sincronizar: ${cloudSyncError}`
                : lastSyncedAt
                  ? `Última sincronización: ${new Date(lastSyncedAt).toLocaleTimeString('es-ES')}`
                  : 'Sincronización con Supabase (public.user_data)'
            }
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 font-medium">
                {cloudSyncStatus === 'syncing' ? (
                  <RefreshCw
                    className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-700"
                    aria-hidden="true"
                  />
                ) : cloudSyncStatus === 'error' ? (
                  <CloudOff
                    className="h-3.5 w-3.5 shrink-0 text-rose-600"
                    aria-hidden="true"
                  />
                ) : (
                  <Cloud
                    className={`h-3.5 w-3.5 shrink-0 ${
                      cloudSyncStatus === 'synced'
                        ? 'text-emerald-700'
                        : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <span className="truncate" data-testid="sidebar-cloud-sync-status">
                  {cloudSyncStatus === 'syncing'
                    ? 'Sincronizando...'
                    : cloudSyncStatus === 'error'
                      ? 'Error al guardar'
                      : cloudSyncStatus === 'local'
                        ? 'Guardado local'
                        : 'Guardado en la nube'}
                </span>
              </span>
              {lastSyncedAt && cloudSyncStatus !== 'syncing' && (
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">
                  {new Date(lastSyncedAt).toLocaleTimeString('es-ES', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>
            <button
              type="button"
              data-testid="sidebar-sync-now-btn"
              onClick={onManualCloudSync}
              disabled={cloudSyncStatus === 'syncing'}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-emerald-900 transition-colors hover:border-emerald-300 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3 w-3 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {cloudSyncStatus === 'syncing'
                ? 'Sincronizando...'
                : 'Sincronizar ahora'}
            </button>
          </div>
        )}

        <div
          data-testid="sidebar-user-card"
          className="flex items-center gap-2.5 rounded-md border border-slate-200 bg-white px-2.5 py-2"
        >
          <div
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-display text-xs font-bold text-white"
            style={{ backgroundColor: branding?.accentColor || '#0F2942' }}
          >
            {userInitials || 'U'}
          </div>
          <div className="min-w-0 flex-1">
            <p
              data-testid="sidebar-user-name"
              className="truncate text-xs font-semibold text-slate-900"
            >
              {authUser.fullName}
            </p>
            <p
              data-testid="sidebar-user-email"
              className="truncate text-[11px] text-slate-500"
            >
              {isAdmin ? `Superadmin · ${authUser.email}` : authUser.email}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          data-testid="sidebar-logout-btn"
          className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-800 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Cerrar sesión
        </button>

        {!isForeignSupportMode && (
          <button
            type="button"
            onClick={onRequestLoadDemo}
            className="flex w-full items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Cargar datos de demostración
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden lg:block lg:w-[276px] lg:shrink-0">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 w-72 max-w-[85vw]">{navContent}</div>
        </div>
      )}
    </>
  );
}
