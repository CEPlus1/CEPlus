import {
  AlertTriangle,
  Info,
  LifeBuoy,
  Lock,
  Megaphone,
  Menu,
  RefreshCw,
  Settings,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AdminPanelView } from './components/AdminPanelView';
import { AuthScreen } from './components/AuthScreen';
import { EmployeesView } from './components/EmployeesView';
import { IngredientsView } from './components/IngredientsView';
import { MySchoolSettingsModal } from './components/MySchoolSettingsModal';
import { OnboardingWelcomeCard } from './components/OnboardingWelcomeCard';
import { PlannerView } from './components/PlannerView';
import { ProcurementView } from './components/ProcurementView';
import { RecipesView } from './components/RecipesView';
import { ResourcesView } from './components/ResourcesView';
import { RulesView } from './components/RulesView';
import { SchoolsView } from './components/SchoolsView';
import { Sidebar } from './components/Sidebar';
import {
  ECOCOMEDORES_SOURCE_LABEL,
  SEASONAL_WHEELS,
  createEcocomedoresCanariasRules,
  getDefaultSeasonalWheelForDate,
  getSeasonalWheelCycleWeeks,
  inferNormativeProfileIdFromRules,
} from './data/ecocomedoresProfile';
import { DishDatabasePack } from './data/resourcesData';
import { INITIAL_RULES } from './data/seedData';
import {
  authService,
  formatUserAuditLabel,
  normalizeEmail,
} from './services/authService';
import {
  CLOUD_SYNC_DEBOUNCE_MS,
  CloudSyncResult,
  createDebouncedCloudSaver,
  extractCloudRowEmail,
  extractCloudRowSchoolMeta,
  isOwnCloudDirectoryRow,
  loadCloudUserAppState,
  saveCloudUserAppState,
} from './services/cloudStorageService';
import { isSupabaseConfigured } from './services/supabaseClient';
import {
  deleteEmployeeRecord,
  deleteSchoolEmployeesRecords,
  extractAndMigrateLegacyEmployees,
  getLocalEmployeesBackupKey,
  loadEmployeesBySchool,
  syncDemoEmployeesBatch,
  upsertEmployeeRecord,
} from './services/employeesService';
import {
  extractSchoolSummaries,
  loadGlobalConfig,
  loadLocalGlobalConfig,
  loadTargetUserWorkspaceLocal,
  mergeStateWithStoredOwnerEmployees,
  saveGlobalConfig,
  syncUserIntoGlobalConfig,
} from './services/globalConfigService';
import {
  deleteNovedad,
  loadLocalNovedades,
  loadNovedades,
  publishNovedad,
} from './services/novedadesService';
import {
  AppStateData,
  ArchivedDeliveryNote,
  AuthUser,
  CloudUserDataDirectoryRow,
  DayMenu,
  DayOfWeek,
  DeliveryNoteData,
  DeliveryNoteSyncOverride,
  DeliveryNoteSyncResult,
  DinersByAge,
  Employee,
  EmployeeIncident,
  GlobalAppConfig,
  GlobalBrandingConfig,
  GlobalFeatureFlags,
  HolidayEntry,
  Ingredient,
  ManagedUserRecord,
  MasterCatalogConfig,
  ModuleId,
  NormativeDocumentRecord,
  NormativeHygieneGuideline,
  NormativeProfileId,
  NovedadItem,
  Recipe,
  RegulatoryRule,
  School,
  SchoolCalendarConfig,
  SchoolMenuTemplate,
  SeasonalWheelId,
  SupportSessionState,
  TechnicalSheetTemplate,
  UserRole,
} from './types';
import {
  appendAuditLog,
  buildRecipeAuditPayload,
  createAuditEntry,
} from './utils/audit';
import { SchoolInitialMenuImportPayload } from './utils/schoolInitialMenuImport';
import { formatSecondWithSideDish } from './utils/sideDishUtils';
import {
  CalendarWeekInfo,
  formatDateKey,
  getMondayOfWeek,
  getMonthSchoolWeeks,
} from './utils/calendarDates';
import {
  buildArchivedDeliveryNote,
  filterDeliveryNotesBySchool,
  loadDeliveryNotesArchive,
  persistDeliveryNotesArchive,
  syncDeliveryNoteItemsToIngredients,
} from './utils/deliveryNotesArchive';
import {
  ReviewableNormativeRule,
  formatRuleTargetSummary,
  mergeApprovedNormativeRules,
} from './utils/normativeAnalysis';
import { deleteRecipeFromAppState } from './utils/recipeDeletion';
import {
  DishPackImportResult,
  importDishPackIntoCatalog,
} from './utils/recipePackImport';
import { generateViableWeekMenu } from './utils/ruleEngine';
import {
  createDefaultSchoolCalendarConfig,
  getHolidayDisplayMeta,
  normalizeSchoolCalendarConfig,
  resolveSchoolHolidayForDate,
  resolveSchoolHolidaysForYears,
} from './utils/spanishSchoolCalendar';
import {
  RGPD_EMPLOYEES_BLOCKED_MESSAGE,
  canAccessModule,
  isForeignSupportSession,
  stripEmployeesForRemoteSupport,
  stripEmployeesFromPersistedAppState,
} from './utils/rgpdPrivacy';
import {
  dismissNovedadId,
  getActiveBannerNovedad,
  getRemainingBannerMs,
  loadDismissedNovedadIds,
  sortNovedadesDesc,
} from './utils/novedadesUtils';
import {
  createEmptyUserState,
  getUserDatabaseKey,
  loadDemoDataForUser,
  normalizeIsolatedUserState,
  saveUserAppState,
} from './utils/storage';

const MODULE_TITLES: Record<ModuleId, string> = {
  planner: 'Planificador de menús',
  schools: 'Colegios',
  employees: 'Empleados',
  recipes: 'Recetario y escandallos',
  ingredients: 'Ingredientes y proveedores',
  rules: 'Motor normativo',
  procurement: 'Pedidos y producción',
  resources: 'Recursos y Enlaces',
  admin: 'Panel de Administración',
};

const SLOT_LABELS: Record<keyof DayMenu, string> = {
  primeroId: 'Primer plato',
  segundoId: 'Segundo plato',
  guarnicionId: 'Guarnición',
  postreId: 'Postre',
};

function syncCostRuleBudget(
  rules: RegulatoryRule[],
  maxDailyBudget: number
): RegulatoryRule[] {
  return rules.map((r) =>
    r.kind === 'max_average_cost' ? { ...r, maxCostEuro: maxDailyBudget } : r
  );
}

export default function App() {
  const [globalConfig, setGlobalConfig] = useState<GlobalAppConfig>(() =>
    loadLocalGlobalConfig()
  );
  const globalConfigRef = useRef<GlobalAppConfig>(globalConfig);
  globalConfigRef.current = globalConfig;

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [state, setState] = useState<AppStateData | null>(null);
  const [employeesBySchool, setEmployeesBySchool] = useState<
    Record<string, Employee[]>
  >({});
  const [loadingCloudData, setLoadingCloudData] = useState<boolean>(false);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'error' | 'local'
  >(() => (isSupabaseConfigured() ? 'idle' : 'local'));
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [retryingCloudSync, setRetryingCloudSync] = useState<boolean>(false);
  const [activeModule, setActiveModule] = useState<ModuleId>('planner');
  const [supportSession, setSupportSession] =
    useState<SupportSessionState | null>(null);

  const deliveryNotesOwnerKey =
    supportSession?.targetUserEmail ?? authUser?.email ?? null;

  const deliveryNotesArchive = useMemo<ArchivedDeliveryNote[]>(
    () => state?.deliveryNotesArchive ?? [],
    [state?.deliveryNotesArchive]
  );

  // Sincronización inicial automática con el mes, año y semana actuales del dispositivo
  const [viewYear, setViewYear] = useState<number>(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date().getMonth());
  const [selectedMondayKey, setSelectedMondayKey] = useState<string>(() =>
    formatDateKey(getMondayOfWeek(new Date()))
  );

  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [generatorSeed, setGeneratorSeed] = useState<number>(0);
  const [isDemoDialogOpen, setIsDemoDialogOpen] = useState<boolean>(false);
  const [isMySchoolModalOpen, setIsMySchoolModalOpen] = useState<boolean>(false);
  const [showQuickWelcomePanel, setShowQuickWelcomePanel] = useState<boolean>(false);
  const [schoolModalSignal, setSchoolModalSignal] = useState<number>(0);
  const [editActiveSchoolSignal, setEditActiveSchoolSignal] = useState<number>(0);
  const [bulkImportSignal, setBulkImportSignal] = useState<number>(0);
  const [remoteDirectoryCount, setRemoteDirectoryCount] = useState<number | null>(null);

  // Novedades globales (public.novedades en Supabase + respaldo local) y banner temporal de 48h
  const [novedades, setNovedades] = useState<NovedadItem[]>(() =>
    loadLocalNovedades()
  );
  const [dismissedNovedadIds, setDismissedNovedadIds] = useState<string[]>(() =>
    loadDismissedNovedadIds()
  );
  const [novedadNowMs, setNovedadNowMs] = useState<number>(() => Date.now());

  const activeNovedadBanner = useMemo(
    () => getActiveBannerNovedad(novedades, dismissedNovedadIds, novedadNowMs),
    [novedades, dismissedNovedadIds, novedadNowMs]
  );

  // Cargar novedades desde Supabase al arrancar y cuando cambia la sesión
  useEffect(() => {
    let active = true;
    void loadNovedades().then((res) => {
      if (!active) return;
      setNovedades(res.items);
      setNovedadNowMs(Date.now());
    });
    return () => {
      active = false;
    };
  }, [authUser?.id]);

  // Ocultar automáticamente el banner cuando se cumplan exactamente las 48 horas
  useEffect(() => {
    if (!activeNovedadBanner) return;
    const remainingMs = getRemainingBannerMs(activeNovedadBanner, Date.now());
    if (remainingMs <= 0) {
      setNovedadNowMs(Date.now());
      return;
    }
    const timeoutId = window.setTimeout(
      () => setNovedadNowMs(Date.now()),
      Math.min(remainingMs + 250, 2_147_483_647)
    );
    return () => window.clearTimeout(timeoutId);
  }, [activeNovedadBanner]);

  const handleRefreshNovedades = async () => {
    const res = await loadNovedades();
    setNovedades(res.items);
    setNovedadNowMs(Date.now());
  };

  const handlePublishNovedad = async (payload: {
    titulo?: string;
    texto: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (authUser?.role !== 'admin') {
      return { ok: false, error: 'Solo el Superadministrador puede publicar novedades.' };
    }
    const res = await publishNovedad(payload);
    if (!res.ok || !res.item) {
      return { ok: false, error: res.error || 'No se pudo publicar la novedad.' };
    }
    setNovedades((prev) =>
      sortNovedadesDesc([
        res.item!,
        ...prev.filter((item) => item.id !== res.item!.id),
      ])
    );
    setNovedadNowMs(Date.now());
    return { ok: true };
  };

  const handleDeleteNovedad = async (
    id: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (authUser?.role !== 'admin') {
      return { ok: false, error: 'Solo el Superadministrador puede eliminar novedades.' };
    }
    const res = await deleteNovedad(id);
    if (!res.ok) {
      return { ok: false, error: res.error || 'No se pudo eliminar la novedad.' };
    }
    setNovedades((prev) => prev.filter((item) => item.id !== id));
    setNovedadNowMs(Date.now());
    return { ok: true };
  };

  const handleDismissNovedadBanner = (id: string) => {
    const next = dismissNovedadId(id);
    setDismissedNovedadIds(next);
  };

  // Sincronizador en la nube con debounce de 1 segundo + caché local inmediata + notificación de errores
  const handleCloudSyncResultRef = useRef<(res: CloudSyncResult) => void>(() => {});
  handleCloudSyncResultRef.current = (res: CloudSyncResult) => {
    if (!res.ok && res.error) {
      setCloudSyncError(res.error);
      setCloudSyncStatus('error');
    } else if (res.ok) {
      setCloudSyncError(null);
      setCloudSyncStatus(isSupabaseConfigured() ? 'synced' : 'local');
      setLastSyncedAt(new Date().toISOString());
    }
  };
  const cloudSaverRef = useRef(
    createDebouncedCloudSaver(
      CLOUD_SYNC_DEBOUNCE_MS,
      (uid, st, meta) => saveCloudUserAppState(uid, st, undefined, meta),
      undefined,
      (res) => handleCloudSyncResultRef.current(res)
    )
  );
  const hydratedUserIdRef = useRef<string | null>(null);
  const skipNextSyncRef = useRef<boolean>(false);
  const adminOwnStateRef = useRef<AppStateData | null>(null);
  const adminOwnEmployeesRef = useRef<Record<string, Employee[]> | null>(null);
  const supportReturnModuleRef = useRef<ModuleId>('schools');

  // Aplicar colores de marca dinámicos y título global en vivo
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--ceplus-primary', globalConfig.branding.primaryColor);
    root.style.setProperty('--ceplus-accent', globalConfig.branding.accentColor);
    if (globalConfig.branding.platformName) {
      document.title = `${globalConfig.branding.platformName} — ${globalConfig.branding.subtitle}`;
    }
  }, [globalConfig.branding]);

  // Guarda y sincroniza la configuración global en localStorage (`ceplus_global_config`) + Supabase (`app_config`)
  const persistGlobalConfig = (
    nextConfig: GlobalAppConfig,
    auditInfo?: {
      action: 'create' | 'update' | 'delete';
      entityName: string;
      summary: string;
      details?: string[];
    }
  ) => {
    let configToSave = nextConfig;
    if (auditInfo) {
      const authorLabel = authUser
        ? formatUserAuditLabel(authUser)
        : 'Superadministrador';
      const entry = createAuditEntry({
        author: authorLabel,
        schoolId: 'global',
        schoolName: 'Plataforma Global',
        scope: 'admin',
        action: auditInfo.action,
        entityName: auditInfo.entityName,
        summary: auditInfo.summary,
        details: auditInfo.details,
      });
      configToSave = {
        ...nextConfig,
        adminAuditLogs: appendAuditLog(nextConfig.adminAuditLogs ?? [], entry),
      };
    }
    globalConfigRef.current = configToSave;
    setGlobalConfig(configToSave);
    void saveGlobalConfig(configToSave);
  };

  const hydrateUserWorkspace = async (
    user: AuthUser,
    configForSync: GlobalAppConfig = globalConfigRef.current
  ) => {
    setLoadingCloudData(true);
    try {
      const loaded = await loadCloudUserAppState(user);
      // Migrar posibles empleados heredados fuera del JSON general de colegios
      const migratedEmployees = extractAndMigrateLegacyEmployees(
        user.id,
        loaded.state.schools
      );
      // Cargar empleados exclusivamente desde la tabla `public.empleados` (o respaldo local aislado sin conexión)
      const employeesRes = await loadEmployeesBySchool(user, {
        isForeignSupportMode: false,
      });
      const hasRemoteOrLocalEmployees = Object.values(
        employeesRes.employeesBySchool
      ).some((list) => list.length > 0);
      const hasMigratedEmployees = Object.values(migratedEmployees).some(
        (list) => list.length > 0
      );

      let resolvedEmployees = employeesRes.employeesBySchool;
      if (!hasRemoteOrLocalEmployees && hasMigratedEmployees) {
        resolvedEmployees = migratedEmployees;
        if (employeesRes.source === 'supabase') {
          void syncDemoEmployeesBatch({
            authUser: user,
            employeesBySchool: migratedEmployees,
            isForeignSupportMode: false,
          });
        }
      }

      if (loaded.error) {
        setCloudSyncError(loaded.error);
        setCloudSyncStatus('error');
      } else {
        setCloudSyncError(null);
        setCloudSyncStatus(isSupabaseConfigured() ? 'synced' : 'local');
        setLastSyncedAt(new Date().toISOString());
      }

      let cleanState = stripEmployeesFromPersistedAppState(loaded.state);
      let needsDeliveryNotesUpload = false;
      if (Array.isArray(cleanState.deliveryNotesArchive)) {
        persistDeliveryNotesArchive(cleanState.deliveryNotesArchive, user.email);
      } else {
        const localNotes = loadDeliveryNotesArchive(user.email);
        cleanState = { ...cleanState, deliveryNotesArchive: localNotes };
        if (localNotes.length > 0) {
          needsDeliveryNotesUpload = true;
        }
      }

      hydratedUserIdRef.current = user.id;
      skipNextSyncRef.current = !needsDeliveryNotesUpload;
      setEmployeesBySchool(resolvedEmployees);
      setState(cleanState);
      // Registrar o actualizar el usuario y sus centros en el directorio global
      const syncedConfig = syncUserIntoGlobalConfig(
        configForSync,
        user,
        cleanState
      );
      globalConfigRef.current = syncedConfig;
      setGlobalConfig(syncedConfig);
      void saveGlobalConfig(syncedConfig);
    } finally {
      setLoadingCloudData(false);
    }
  };

  // Cargar configuración global y restaurar sesión al iniciar
  useEffect(() => {
    let active = true;
    (async () => {
      const { config: loadedConfig } = await loadGlobalConfig();
      if (!active) return;
      globalConfigRef.current = loadedConfig;
      setGlobalConfig(loadedConfig);

      const sessionUser = await authService.getCurrentSessionUser(loadedConfig);
      if (!active) return;
      if (sessionUser) {
        setAuthUser(sessionUser);
        await hydrateUserWorkspace(sessionUser, loadedConfig);
      }
      if (active) {
        setAuthReady(true);
      }
    })();

    const unsubscribe = authService.onAuthStateChange(
      (user, event) => {
        if (!active) return;
        if (event === 'SIGNED_OUT' || !user) {
          cloudSaverRef.current.cancel();
          hydratedUserIdRef.current = null;
          adminOwnStateRef.current = null;
          adminOwnEmployeesRef.current = null;
          setSupportSession(null);
          setAuthUser(null);
          setCloudSyncError(null);
          setEmployeesBySchool({});
          setState(null);
        }
      },
      () => globalConfigRef.current
    );

    const handlePageHide = () => {
      void cloudSaverRef.current.flush();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void cloudSaverRef.current.flush();
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      cloudSaverRef.current.cancel();
    };
  }, []);

  // Salvaguarda estricta de ruta (RBAC): usuarios estándar nunca pueden permanecer en 'admin' ni 'schools'
  useEffect(() => {
    if (!authUser) return;
    if (
      (activeModule === 'admin' || activeModule === 'schools') &&
      !canAccessModule(activeModule, authUser, supportSession)
    ) {
      setActiveModule('planner');
    }
  }, [activeModule, authUser, supportSession]);

  // Persistencia automática en Supabase (`user_data`) + caché en localStorage
  // En Modo Soporte guarda los cambios en la cuenta inspeccionada PRESERVANDO intactos
  // los datos privados de Empleados del titular (RGPD).
  useEffect(() => {
    if (!authUser || !state) return;
    const effectiveOwnerId = supportSession?.targetUserId ?? authUser.id;
    if (hydratedUserIdRef.current !== effectiveOwnerId) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }
    const isForeignSupport = isForeignSupportSession(authUser, supportSession);
    const stateToPersist = isForeignSupport
      ? mergeStateWithStoredOwnerEmployees(effectiveOwnerId, state)
      : state;
    const effectiveOwnerEmail = supportSession
      ? supportSession.targetUserEmail
      : authUser.email;
    const activeSchoolForSync =
      state.schools.find((s) => s.id === state.activeSchoolId) ??
      state.schools[0];
    setCloudSyncStatus(isSupabaseConfigured() ? 'syncing' : 'local');
    cloudSaverRef.current.schedule(effectiveOwnerId, stateToPersist, {
      userEmail: effectiveOwnerEmail,
      fallbackSchoolName:
        activeSchoolForSync?.name ??
        (isForeignSupport
          ? supportSession?.targetSchoolName
          : authUser.initialSchoolName),
      isSupportMode: isForeignSupport,
    });

    // Mantener actualizado el resumen de centros del usuario en el directorio global
    const nextSchools = extractSchoolSummaries(state);
    const currentDirUser = globalConfigRef.current.users.find(
      (u) => u.id === effectiveOwnerId
    );
    if (
      currentDirUser &&
      JSON.stringify(currentDirUser.schools) !== JSON.stringify(nextSchools)
    ) {
      const updatedConfig: GlobalAppConfig = {
        ...globalConfigRef.current,
        users: globalConfigRef.current.users.map((u) =>
          u.id === effectiveOwnerId ? { ...u, schools: nextSchools } : u
        ),
      };
      globalConfigRef.current = updatedConfig;
      setGlobalConfig(updatedConfig);
      void saveGlobalConfig(updatedConfig);
    }
  }, [authUser, state, supportSession]);

  const handleSelectModuleSafe = (module: ModuleId) => {
    if (
      (module === 'admin' || module === 'schools') &&
      !canAccessModule(module, authUser, supportSession)
    ) {
      return;
    }
    setShowQuickWelcomePanel(false);
    setActiveModule(module);
  };

  const handleOpenWelcomePanel = () => {
    if (activeModule !== 'planner') {
      setActiveModule('planner');
      setShowQuickWelcomePanel(true);
      return;
    }
    setShowQuickWelcomePanel((prev) => !prev);
  };

  const handleAuthenticated = (user: AuthUser) => {
    hydratedUserIdRef.current = null;
    adminOwnStateRef.current = null;
    adminOwnEmployeesRef.current = null;
    setSupportSession(null);
    setAuthUser(user);
    setEmployeesBySchool({});
    setState(null);
    setActiveModule('planner');
    setShowQuickWelcomePanel(false);
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedMondayKey(formatDateKey(getMondayOfWeek(now)));
    void hydrateUserWorkspace(user, globalConfigRef.current);
  };

  const handleLogout = async () => {
    await cloudSaverRef.current.flush();
    hydratedUserIdRef.current = null;
    adminOwnStateRef.current = null;
    adminOwnEmployeesRef.current = null;
    setSupportSession(null);
    await authService.logout();
    setAuthUser(null);
    setCloudSyncError(null);
    setEmployeesBySchool({});
    setState(null);
    setActiveModule('planner');
    setShowQuickWelcomePanel(false);
    setMobileMenuOpen(false);
    setIsDemoDialogOpen(false);
  };

  const handleManualCloudSync = async () => {
    if (!authUser || !state || retryingCloudSync) return;
    setRetryingCloudSync(true);
    setCloudSyncStatus('syncing');
    // Cancelar debounce pendiente para ejecutar un único upsert inmediato con el estado más reciente
    cloudSaverRef.current.cancel();
    try {
      const effectiveOwnerId = supportSession?.targetUserId ?? authUser.id;
      const isForeignSupport = isForeignSupportSession(authUser, supportSession);
      const stateToPersist = isForeignSupport
        ? mergeStateWithStoredOwnerEmployees(effectiveOwnerId, state)
        : state;
      const effectiveOwnerEmail = supportSession
        ? supportSession.targetUserEmail
        : authUser.email;
      const activeSchoolForSync =
        state.schools.find((s) => s.id === state.activeSchoolId) ??
        state.schools[0];
      const directRes = await saveCloudUserAppState(
        effectiveOwnerId,
        stateToPersist,
        undefined,
        {
          userEmail: effectiveOwnerEmail,
          fallbackSchoolName:
            activeSchoolForSync?.name ??
            (isForeignSupport
              ? supportSession?.targetSchoolName
              : authUser.initialSchoolName),
          isSupportMode: isForeignSupport,
        }
      );
      if (directRes.ok) {
        setCloudSyncError(null);
        setCloudSyncStatus(isSupabaseConfigured() ? 'synced' : 'local');
        setLastSyncedAt(new Date().toISOString());
      } else {
        const errMsg =
          directRes.error || 'No se pudo completar la sincronización con la nube.';
        setCloudSyncError(errMsg);
        setCloudSyncStatus('error');
      }
    } finally {
      setRetryingCloudSync(false);
    }
  };

  const handleRetryCloudSync = handleManualCloudSync;

  const activeSchool = useMemo<School | null>(() => {
    if (!state || state.schools.length === 0) return null;
    return (
      state.schools.find((s) => s.id === state.activeSchoolId) ??
      state.schools[0] ??
      null
    );
  }, [state]);

  const activeIngredients = useMemo(() => {
    if (!state) return [];
    if (activeSchool?.usesCustomCatalog && activeSchool.customIngredients) {
      return activeSchool.customIngredients;
    }
    return state.sharedIngredients;
  }, [activeSchool, state]);

  const activeRecipes = useMemo(() => {
    if (!state) return [];
    if (activeSchool?.usesCustomCatalog && activeSchool.customRecipes) {
      return activeSchool.customRecipes;
    }
    return state.sharedRecipes;
  }, [activeSchool, state]);

  const usedIngredientIds = useMemo(() => {
    const set = new Set<string>();
    for (const r of activeRecipes) {
      for (const l of r.ingredients) {
        set.add(l.ingredientId);
      }
    }
    return set;
  }, [activeRecipes]);

  const usedRecipeIds = useMemo(() => {
    const set = new Set<string>();
    if (!state) return set;
    const targetSchools = activeSchool?.usesCustomCatalog
      ? [activeSchool]
      : state.schools.filter((s) => !s.usesCustomCatalog);

    for (const school of targetSchools) {
      for (const d of Object.values(school.menusByDate)) {
        if (d.primeroId) set.add(d.primeroId);
        if (d.segundoId) set.add(d.segundoId);
        if (d.guarnicionId) set.add(d.guarnicionId);
        if (d.postreId) set.add(d.postreId);
      }
    }
    return set;
  }, [activeSchool, state]);

  // Mapa efectivo de días no lectivos del colegio activo (Calendario Escolar Nacional España + manuales - excepciones lectivas)
  const effectiveHolidaysByDate = useMemo<Record<string, HolidayEntry>>(() => {
    if (!activeSchool) return {};
    const currentYear = new Date().getFullYear();
    return resolveSchoolHolidaysForYears(activeSchool, [
      viewYear - 1,
      viewYear,
      viewYear + 1,
      currentYear,
    ]);
  }, [activeSchool, viewYear]);

  const handleChangeMonth = (
    nextYear: number,
    nextMonth: number,
    explicitMondayKey?: string
  ) => {
    setViewYear(nextYear);
    setViewMonth(nextMonth);
    if (explicitMondayKey) {
      setSelectedMondayKey(explicitMondayKey);
      return;
    }
    const weeks = getMonthSchoolWeeks(nextYear, nextMonth);
    const preferred = weeks.find((w) => w.containsToday) ?? weeks[0];
    if (preferred) {
      setSelectedMondayKey(preferred.mondayKey);
    }
  };

  // Helper seguro para actualizar el estado cuando hay sesión activa
  const updateState = (updater: (prev: AppStateData) => AppStateData) => {
    setState((prev) => {
      if (!prev) return prev;
      const baseAuthor = authUser
        ? formatUserAuditLabel(authUser)
        : prev.currentUser;
      const authorLabel = supportSession
        ? `[Soporte Admin] ${baseAuthor}`
        : baseAuthor;
      const next = updater({ ...prev, currentUser: authorLabel });
      return { ...next, currentUser: authorLabel };
    });
  };

  // Helper inmutable para actualizar el colegio activo
  const updateActiveSchool = (
    updater: (school: School, prev: AppStateData) => School
  ) => {
    updateState((prev) => {
      const targetId = prev.activeSchoolId || prev.schools[0]?.id;
      if (!targetId) return prev;
      return {
        ...prev,
        schools: prev.schools.map((s) =>
          s.id === targetId ? updater(s, prev) : s
        ),
      };
    });
  };

  // Handlers de Colegios (incluyendo logotipo personalizado en Base64)
  const handleSelectSchool = (schoolId: string) => {
    updateState((prev) => ({
      ...prev,
      activeSchoolId: schoolId,
    }));
  };

  // Handlers de Empleados, faltas, citas médicas y justificantes
  // Sincronizan directamente con `public.empleados` (Supabase RLS por `auth.uid()`)
  // y permanecen completamente bloqueados en Modo Soporte Remoto por RGPD.
  const handleSaveEmployee = (employee: Employee, isEdit: boolean) => {
    if (!authUser || !activeSchool || isForeignSupportSession(authUser, supportSession)) {
      return;
    }
    const schoolId = activeSchool.id;

    setEmployeesBySchool((prevMap) => {
      const currentList = prevMap[schoolId] ?? [];
      const nextList = isEdit
        ? currentList.map((e) => (e.id === employee.id ? employee : e))
        : [...currentList, employee];
      return { ...prevMap, [schoolId]: nextList };
    });

    // Sincronización directa con tabla `public.empleados` (+ respaldo local aislado)
    void upsertEmployeeRecord({
      authUser,
      schoolId,
      employee,
      isForeignSupportMode: false,
    });

    updateActiveSchool((school, prev) => {
      const details: string[] = [
        `Categoría laboral: ${employee.category}`,
        `Fecha de alta: ${employee.hireDate}`,
      ];
      if (employee.dni) details.push(`DNI/ID: ${employee.dni}`);
      if (employee.phone) details.push(`Contacto: ${employee.phone}`);
      if (employee.attachments.length > 0) {
        details.push(
          `Documentos adjuntos en ficha: ${employee.attachments.length}`
        );
      }

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'employees',
        action: isEdit ? 'update' : 'create',
        entityName: employee.fullName,
        summary: isEdit
          ? `Ficha de empleado actualizada (${employee.category}).`
          : `Alta de nuevo empleado en el comedor (${employee.category}).`,
        details,
      });

      return {
        ...school,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleDeleteEmployee = (employeeId: string) => {
    if (!authUser || !activeSchool || isForeignSupportSession(authUser, supportSession)) {
      return;
    }
    const schoolId = activeSchool.id;
    const currentList = employeesBySchool[schoolId] ?? [];
    const target = currentList.find((e) => e.id === employeeId);
    if (!target) return;

    setEmployeesBySchool((prevMap) => ({
      ...prevMap,
      [schoolId]: (prevMap[schoolId] ?? []).filter((e) => e.id !== employeeId),
    }));

    // Eliminación directa en tabla `public.empleados` (+ respaldo local aislado)
    void deleteEmployeeRecord({
      authUser,
      schoolId,
      employeeId,
      isForeignSupportMode: false,
    });

    updateActiveSchool((school, prev) => {
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'employees',
        action: 'delete',
        entityName: target.fullName,
        summary: `Baja/eliminación de empleado (${target.category}).`,
        details: [
          `Incidencias registradas previamente: ${target.incidents.length}`,
        ],
      });

      return {
        ...school,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleSaveEmployeeIncident = (
    employeeId: string,
    incident: EmployeeIncident,
    isEdit: boolean
  ) => {
    if (!authUser || !activeSchool || isForeignSupportSession(authUser, supportSession)) {
      return;
    }
    const schoolId = activeSchool.id;
    const currentList = employeesBySchool[schoolId] ?? [];
    const target = currentList.find((e) => e.id === employeeId);
    if (!target) return;

    const updatedEmployee: Employee = {
      ...target,
      incidents: isEdit
        ? target.incidents.map((i) => (i.id === incident.id ? incident : i))
        : [incident, ...target.incidents],
    };

    setEmployeesBySchool((prevMap) => ({
      ...prevMap,
      [schoolId]: (prevMap[schoolId] ?? []).map((emp) =>
        emp.id === employeeId ? updatedEmployee : emp
      ),
    }));

    // Sincronización directa de incidencias y justificantes en `public.empleados`
    void upsertEmployeeRecord({
      authUser,
      schoolId,
      employee: updatedEmployee,
      isForeignSupportMode: false,
    });

    updateActiveSchool((school, prev) => {
      const dateText =
        incident.endDate && incident.endDate !== incident.startDate
          ? `${incident.startDate} a ${incident.endDate}`
          : incident.startDate;
      const details: string[] = [
        `Tipo: ${incident.type}`,
        `Fecha: ${dateText}`,
      ];
      if (incident.notes) details.push(`Motivo: ${incident.notes}`);
      if (incident.attachments.length > 0) {
        details.push(
          `Justificantes adjuntos: ${incident.attachments.map((a) => a.fileName).join(', ')}`
        );
      }

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'employees',
        action: isEdit ? 'update' : 'create',
        entityName: `${target.fullName} · ${incident.type}`,
        summary: isEdit
          ? `Incidencia modificada (${incident.type} · ${dateText}).`
          : `Nueva incidencia registrada (${incident.type} · ${dateText}).`,
        details,
      });

      return {
        ...school,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleDeleteEmployeeIncident = (
    employeeId: string,
    incidentId: string
  ) => {
    if (!authUser || !activeSchool || isForeignSupportSession(authUser, supportSession)) {
      return;
    }
    const schoolId = activeSchool.id;
    const currentList = employeesBySchool[schoolId] ?? [];
    const target = currentList.find((e) => e.id === employeeId);
    const targetInc = target?.incidents.find((i) => i.id === incidentId);
    if (!target || !targetInc) return;

    const updatedEmployee: Employee = {
      ...target,
      incidents: target.incidents.filter((i) => i.id !== incidentId),
    };

    setEmployeesBySchool((prevMap) => ({
      ...prevMap,
      [schoolId]: (prevMap[schoolId] ?? []).map((emp) =>
        emp.id === employeeId ? updatedEmployee : emp
      ),
    }));

    // Sincronización directa de eliminación de incidencia en `public.empleados`
    void upsertEmployeeRecord({
      authUser,
      schoolId,
      employee: updatedEmployee,
      isForeignSupportMode: false,
    });

    updateActiveSchool((school, prev) => {
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'employees',
        action: 'delete',
        entityName: `${target.fullName} · ${targetInc.type}`,
        summary: `Eliminada incidencia (${targetInc.type} del ${targetInc.startDate}).`,
      });

      return {
        ...school,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleUpdateSchoolYearWorkingDays = (days: number) => {
    if (isForeignSupportSession(authUser, supportSession)) return;
    updateActiveSchool((school, prev) => {
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'employees',
        action: 'update',
        entityName: 'Días lectivos del curso',
        summary: `Referencia de días lectivos del curso actualizada a ${days} días para el cálculo de asistencia.`,
      });
      return {
        ...school,
        schoolYearWorkingDays: days,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleSaveSchool = (data: {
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
  }) => {
    const mergeUniqueById = <T extends { id: string }>(base: T[], added: T[]): T[] => {
      if (added.length === 0) return base;
      const existingIds = new Set(base.map((item) => item.id));
      const uniqueAdded = added.filter((item) => !existingIds.has(item.id));
      return uniqueAdded.length > 0 ? [...base, ...uniqueAdded] : base;
    };

    const initialImport = data.initialMenuImport ?? null;

    updateState((prev) => {
      if (data.id) {
        const targetSchool = prev.schools.find((s) => s.id === data.id);
        const usesCustom = Boolean(targetSchool?.usesCustomCatalog);

        const nextSharedIngredients =
          initialImport && !usesCustom
            ? mergeUniqueById(prev.sharedIngredients, initialImport.newIngredients)
            : prev.sharedIngredients;
        const nextSharedRecipes =
          initialImport && !usesCustom
            ? mergeUniqueById(prev.sharedRecipes, initialImport.newRecipes)
            : prev.sharedRecipes;

        return {
          ...prev,
          sharedIngredients: nextSharedIngredients,
          sharedRecipes: nextSharedRecipes,
          schools: prev.schools.map((s) => {
            if (s.id !== data.id) return s;

            const prevTpl = s.menuTemplate;
            const nextTpl = data.menuTemplate ?? s.menuTemplate;
            const templateChanged =
              (prevTpl?.html ?? '') !== (nextTpl?.html ?? '') ||
              (prevTpl?.name ?? '') !== (nextTpl?.name ?? '') ||
              (prevTpl?.sourceFileName ?? '') !== (nextTpl?.sourceFileName ?? '');

            let nextAuditLogs = s.auditLogs;

            const entry = createAuditEntry({
              author: prev.currentUser,
              schoolId: s.id,
              schoolName: data.name,
              scope: 'planner',
              action: 'update',
              entityName: `Centro escolar · ${data.name}`,
              summary: `Datos del centro actualizados (${data.city} · Cód. ${data.code} · ${data.infantil + data.primaria1 + data.primaria2} comensales).`,
            });
            nextAuditLogs = appendAuditLog(nextAuditLogs, entry);

            if (templateChanged) {
              const templateEntry = createAuditEntry({
                author: prev.currentUser,
                schoolId: s.id,
                schoolName: data.name,
                scope: 'planner',
                action: 'update',
                entityName: nextTpl
                  ? `Formato base de menú · ${nextTpl.name}`
                  : 'Formato base de menú estándar CEPlus',
                summary: nextTpl
                  ? `Formato base de menú guardado para ${data.name}${nextTpl.sourceFileName ? ` (archivo: ${nextTpl.sourceFileName})` : ''}.`
                  : `Formato base de menú restaurado al diseño estándar de CEPlus para ${data.name}.`,
              });
              nextAuditLogs = appendAuditLog(nextAuditLogs, templateEntry);
            }

            if (initialImport) {
              const importEntry = createAuditEntry({
                author: prev.currentUser,
                schoolId: s.id,
                schoolName: data.name,
                scope: 'planner',
                action: 'create',
                entityName: `Análisis inicial de menú · ${initialImport.fileName}`,
                summary: `Importación automática desde «${initialImport.fileName}»: ${initialImport.plannedDaysCount} días planificados (${initialImport.dateRangeLabel}), ${initialImport.newRecipes.length} platos nuevos y ${initialImport.newIngredients.length} ingredientes creados.`,
                details: [
                  ...initialImport.newRecipes.map(
                    (r) => `Receta: ${r.name} (${r.course} · ${r.mainGroup})`
                  ),
                  ...(initialImport.createdIngredientNames.length > 0
                    ? [
                        `Ingredientes nuevos (${initialImport.createdIngredientNames.length}): ${initialImport.createdIngredientNames.join(', ')}`,
                      ]
                    : []),
                ],
              });
              nextAuditLogs = appendAuditLog(nextAuditLogs, importEntry);
            }

            return {
              ...s,
              name: data.name,
              code: data.code,
              city: data.city,
              logoDataUrl: data.logoDataUrl,
              menuTemplate: nextTpl,
              diners: {
                infantil: data.infantil,
                primaria1: data.primaria1,
                primaria2: data.primaria2,
              },
              maxDailyBudget: data.maxDailyBudget,
              menusByDate: initialImport
                ? { ...s.menusByDate, ...initialImport.menusByDate }
                : s.menusByDate,
              holidaysByDate: initialImport
                ? { ...s.holidaysByDate, ...initialImport.holidaysByDate }
                : s.holidaysByDate,
              customIngredients:
                initialImport && s.usesCustomCatalog && s.customIngredients
                  ? mergeUniqueById(s.customIngredients, initialImport.newIngredients)
                  : s.customIngredients,
              customRecipes:
                initialImport && s.usesCustomCatalog && s.customRecipes
                  ? mergeUniqueById(s.customRecipes, initialImport.newRecipes)
                  : s.customRecipes,
              rules: syncCostRuleBudget(s.rules, data.maxDailyBudget),
              auditLogs: nextAuditLogs,
            };
          }),
        };
      }

      // Los usuarios estándar no pueden crear múltiples colegios adicionales
      if (authUser?.role !== 'admin' && prev.schools.length > 0) {
        return prev;
      }

      const newId = `school-${Date.now()}`;
      const creationEntry = createAuditEntry({
        author: prev.currentUser,
        schoolId: newId,
        schoolName: data.name,
        scope: 'planner',
        action: 'create',
        entityName: `Centro escolar · ${data.name}`,
        summary: `Alta de nuevo centro (${data.city} · Cód. ${data.code} · ${data.infantil + data.primaria1 + data.primaria2} comensales) con Calendario Escolar Nacional de España precargado.`,
      });
      const initialLogs = [creationEntry];
      if (data.menuTemplate) {
        initialLogs.unshift(
          createAuditEntry({
            author: prev.currentUser,
            schoolId: newId,
            schoolName: data.name,
            scope: 'planner',
            action: 'create',
            entityName: `Formato base de menú · ${data.menuTemplate.name}`,
            summary: `Formato base de menú asociado al alta de ${data.name}${data.menuTemplate.sourceFileName ? ` (archivo: ${data.menuTemplate.sourceFileName})` : ''}.`,
          })
        );
      }
      if (initialImport) {
        initialLogs.unshift(
          createAuditEntry({
            author: prev.currentUser,
            schoolId: newId,
            schoolName: data.name,
            scope: 'planner',
            action: 'create',
            entityName: `Análisis inicial de menú · ${initialImport.fileName}`,
            summary: `Importación inicial desde «${initialImport.fileName}»: ${initialImport.plannedDaysCount} días planificados (${initialImport.dateRangeLabel}), ${initialImport.newRecipes.length} platos nuevos y ${initialImport.newIngredients.length} ingredientes creados.`,
            details: [
              ...initialImport.newRecipes.map(
                (r) => `Receta: ${r.name} (${r.course} · ${r.mainGroup})`
              ),
              ...(initialImport.createdIngredientNames.length > 0
                ? [
                    `Ingredientes nuevos (${initialImport.createdIngredientNames.length}): ${initialImport.createdIngredientNames.join(', ')}`,
                  ]
                : []),
            ],
          })
        );
      }

      const newSchool: School = {
        id: newId,
        name: data.name,
        code: data.code,
        city: data.city,
        logoDataUrl: data.logoDataUrl,
        menuTemplate: data.menuTemplate,
        diners: {
          infantil: data.infantil,
          primaria1: data.primaria1,
          primaria2: data.primaria2,
        },
        maxDailyBudget: data.maxDailyBudget,
        usesCustomCatalog: false,
        menusByDate: initialImport ? { ...initialImport.menusByDate } : {},
        holidaysByDate: initialImport ? { ...initialImport.holidaysByDate } : {},
        calendarConfig: createDefaultSchoolCalendarConfig(),
        rules: syncCostRuleBudget(
          structuredClone(
            globalConfig.masterCatalog.rules.length > 0
              ? globalConfig.masterCatalog.rules
              : INITIAL_RULES
          ),
          data.maxDailyBudget
        ),
        normativeDocuments: [],
        auditLogs: initialLogs,
      };

      return {
        ...prev,
        activeSchoolId: newId,
        sharedIngredients: initialImport
          ? mergeUniqueById(prev.sharedIngredients, initialImport.newIngredients)
          : prev.sharedIngredients,
        sharedRecipes: initialImport
          ? mergeUniqueById(prev.sharedRecipes, initialImport.newRecipes)
          : prev.sharedRecipes,
        schools: [...prev.schools, newSchool],
      };
    });
  };

  const handleSaveSchoolRecipients = (emails: string[]) => {
    updateActiveSchool((school, prev) => {
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'planner',
        action: 'update',
        entityName: `Correos habituales · ${school.name}`,
        summary: `Lista de destinatarios habituales actualizada (${emails.length} correo${emails.length === 1 ? '' : 's'}).`,
        details: emails,
      });
      return {
        ...school,
        savedRecipientEmails: emails,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleLogMenuExport = (params: {
    format: 'PDF' | 'JPG' | 'Correo electrónico';
    weekRangeLabel: string;
    details?: string[];
  }) => {
    updateActiveSchool((school, prev) => {
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'planner',
        action: 'update',
        entityName: `Menú semanal (${params.format})`,
        summary:
          params.format === 'Correo electrónico'
            ? `Menú semanal enviado por correo electrónico (${params.weekRangeLabel}).`
            : `Menú semanal exportado a ${params.format} (${params.weekRangeLabel}).`,
        details: params.details,
      });
      return {
        ...school,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleImportPlannerMenu = (payload: SchoolInitialMenuImportPayload) => {
    const mergeUniqueById = <T extends { id: string }>(
      base: T[],
      added: T[]
    ): T[] => {
      if (added.length === 0) return base;
      const existingIds = new Set(base.map((item) => item.id));
      const uniqueAdded = added.filter((item) => !existingIds.has(item.id));
      return uniqueAdded.length > 0 ? [...base, ...uniqueAdded] : base;
    };

    updateState((prev) => {
      const targetId = prev.activeSchoolId || prev.schools[0]?.id;
      if (!targetId) return prev;
      const targetSchool = prev.schools.find((s) => s.id === targetId);
      if (!targetSchool) return prev;

      const usesCustom = Boolean(targetSchool.usesCustomCatalog);
      const nextSharedIngredients = !usesCustom
        ? mergeUniqueById(prev.sharedIngredients, payload.newIngredients)
        : prev.sharedIngredients;
      const nextSharedRecipes = !usesCustom
        ? mergeUniqueById(prev.sharedRecipes, payload.newRecipes)
        : prev.sharedRecipes;

      return {
        ...prev,
        sharedIngredients: nextSharedIngredients,
        sharedRecipes: nextSharedRecipes,
        schools: prev.schools.map((s) => {
          if (s.id !== targetId) return s;

          const importEntry = createAuditEntry({
            author: prev.currentUser,
            schoolId: s.id,
            schoolName: s.name,
            scope: 'planner',
            action: 'create',
            entityName: `Importación de menú · ${payload.fileName}`,
            summary: `Menú importado desde «${payload.fileName}»: ${payload.plannedDaysCount} días planificados (${payload.dateRangeLabel}), ${payload.newRecipes.length} platos nuevos y ${payload.newIngredients.length} ingredientes añadidos.`,
            details: [
              ...payload.newRecipes.map(
                (r) => `Receta: ${r.name} (${r.course} · ${r.mainGroup})`
              ),
              ...(payload.createdIngredientNames.length > 0
                ? [
                    `Ingredientes nuevos (${payload.createdIngredientNames.length}): ${payload.createdIngredientNames.join(', ')}`,
                  ]
                : []),
            ],
          });

          return {
            ...s,
            menusByDate: {
              ...s.menusByDate,
              ...payload.menusByDate,
            },
            holidaysByDate: {
              ...s.holidaysByDate,
              ...payload.holidaysByDate,
            },
            customIngredients:
              usesCustom && s.customIngredients
                ? mergeUniqueById(s.customIngredients, payload.newIngredients)
                : s.customIngredients,
            customRecipes:
              usesCustom && s.customRecipes
                ? mergeUniqueById(s.customRecipes, payload.newRecipes)
                : s.customRecipes,
            auditLogs: appendAuditLog(s.auditLogs, importEntry),
          };
        }),
      };
    });
  };

  const handleGoToSchoolsTemplate = () => {
    if (authUser?.role !== 'admin') {
      setIsMySchoolModalOpen(true);
      return;
    }
    setActiveModule('schools');
    setEditActiveSchoolSignal((n) => n + 1);
  };

  const handleDeleteSchool = (schoolId: string) => {
    if (authUser?.role !== 'admin') return;
    if (
      state &&
      state.schools.length > 1 &&
      !isForeignSupportSession(authUser, supportSession)
    ) {
      setEmployeesBySchool((prevMap) => {
        if (!(schoolId in prevMap)) return prevMap;
        const nextMap = { ...prevMap };
        delete nextMap[schoolId];
        return nextMap;
      });
      void deleteSchoolEmployeesRecords({
        authUser,
        schoolId,
        isForeignSupportMode: false,
      });
    }
    updateState((prev) => {
      if (prev.schools.length <= 1) return prev;
      const remaining = prev.schools.filter((s) => s.id !== schoolId);
      const nextActive =
        prev.activeSchoolId === schoolId ? remaining[0].id : prev.activeSchoolId;
      return {
        ...prev,
        activeSchoolId: nextActive,
        schools: remaining,
      };
    });
  };

  const handleCloneCatalogForSchool = (schoolId: string) => {
    updateState((prev) => ({
      ...prev,
      schools: prev.schools.map((s) => {
        if (s.id !== schoolId) return s;
        return {
          ...s,
          usesCustomCatalog: true,
          customIngredients: structuredClone(prev.sharedIngredients),
          customRecipes: structuredClone(prev.sharedRecipes),
        };
      }),
    }));
  };

  const handleRevertCatalogToShared = (schoolId: string) => {
    updateState((prev) => ({
      ...prev,
      schools: prev.schools.map((s) => {
        if (s.id !== schoolId) return s;
        return {
          ...s,
          usesCustomCatalog: false,
          customIngredients: undefined,
          customRecipes: undefined,
        };
      }),
    }));
  };

  // Handlers de Ingredientes
  const handleSaveIngredient = (ingredient: Ingredient) => {
    updateState((prev) => {
      const currentSchool =
        prev.schools.find((s) => s.id === prev.activeSchoolId) ?? prev.schools[0];

      if (currentSchool?.usesCustomCatalog) {
        const list = currentSchool.customIngredients ?? [];
        const exists = list.some((i) => i.id === ingredient.id);
        const nextList = exists
          ? list.map((i) => (i.id === ingredient.id ? ingredient : i))
          : [...list, ingredient];
        return {
          ...prev,
          schools: prev.schools.map((s) =>
            s.id === currentSchool.id ? { ...s, customIngredients: nextList } : s
          ),
        };
      }

      const exists = prev.sharedIngredients.some((i) => i.id === ingredient.id);
      const sharedIngredients = exists
        ? prev.sharedIngredients.map((i) =>
            i.id === ingredient.id ? ingredient : i
          )
        : [...prev.sharedIngredients, ingredient];
      return { ...prev, sharedIngredients };
    });
  };

  const handleDeleteIngredient = (id: string) => {
    updateState((prev) => {
      const currentSchool =
        prev.schools.find((s) => s.id === prev.activeSchoolId) ?? prev.schools[0];
      if (currentSchool?.usesCustomCatalog) {
        return {
          ...prev,
          schools: prev.schools.map((s) =>
            s.id === currentSchool.id
              ? {
                  ...s,
                  customIngredients: (s.customIngredients ?? []).filter(
                    (i) => i.id !== id
                  ),
                }
              : s
          ),
        };
      }
      return {
        ...prev,
        sharedIngredients: prev.sharedIngredients.filter((i) => i.id !== id),
      };
    });
  };

  // Guardado independiente de albarán + sincronización automática de Ingredientes (creación y actualización)
  const handleSaveDeliveryNoteAndSync = (params: {
    note: DeliveryNoteData;
    imageDataUrl?: string | null;
    fileName?: string;
    overrides?: DeliveryNoteSyncOverride[];
  }): DeliveryNoteSyncResult | null => {
    if (!activeSchool) return null;

    const syncOutput = syncDeliveryNoteItemsToIngredients({
      items: params.note.items,
      supplierName: params.note.supplierName,
      existingIngredients: activeIngredients,
      overrides: params.overrides,
    });

    const archivedNote = buildArchivedDeliveryNote({
      schoolId: activeSchool.id,
      schoolName: activeSchool.name,
      note: params.note,
      imageDataUrl: params.imageDataUrl,
      fileName: params.fileName,
      createdIngredientsCount: syncOutput.createdIngredients.length,
      updatedIngredientsCount: syncOutput.updatedIngredients.length,
    });

    updateState((prev) => {
      const nextArchive = [archivedNote, ...(prev.deliveryNotesArchive ?? [])];
      persistDeliveryNotesArchive(nextArchive, deliveryNotesOwnerKey);

      const currentSchool =
        prev.schools.find((s) => s.id === prev.activeSchoolId) ?? prev.schools[0];
      if (!currentSchool) {
        return { ...prev, deliveryNotesArchive: nextArchive };
      }

      if (
        syncOutput.createdIngredients.length === 0 &&
        syncOutput.updatedIngredients.length === 0
      ) {
        return { ...prev, deliveryNotesArchive: nextArchive };
      }

      const currentEffective =
        currentSchool.usesCustomCatalog && currentSchool.customIngredients
          ? currentSchool.customIngredients
          : prev.sharedIngredients;

      const synced = syncDeliveryNoteItemsToIngredients({
        items: params.note.items,
        supplierName: params.note.supplierName,
        existingIngredients: currentEffective,
        overrides: params.overrides,
      });

      const summaryParts: string[] = [];
      if (synced.createdIngredients.length > 0) {
        summaryParts.push(
          `${synced.createdIngredients.length} nuevo${synced.createdIngredients.length === 1 ? '' : 's'}`
        );
      }
      if (synced.updatedIngredients.length > 0) {
        summaryParts.push(
          `${synced.updatedIngredients.length} actualizado${synced.updatedIngredients.length === 1 ? '' : 's'}`
        );
      }

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: currentSchool.id,
        schoolName: currentSchool.name,
        scope: 'ingredients',
        action: 'update',
        entityName: `Albarán ${archivedNote.documentNumber} · ${archivedNote.supplierName}`,
        summary: `Sincronización automática desde albarán (${archivedNote.documentDate}): ${summaryParts.join(' y ')}.`,
        details: synced.auditDetails,
      });

      return {
        ...prev,
        deliveryNotesArchive: nextArchive,
        sharedIngredients: currentSchool.usesCustomCatalog
          ? prev.sharedIngredients
          : synced.nextIngredients,
        schools: prev.schools.map((s) =>
          s.id === currentSchool.id
            ? {
                ...s,
                customIngredients: s.usesCustomCatalog
                  ? synced.nextIngredients
                  : s.customIngredients,
                auditLogs: appendAuditLog(s.auditLogs, entry),
              }
            : s
        ),
      };
    });

    return {
      createdCount: syncOutput.createdIngredients.length,
      updatedCount: syncOutput.updatedIngredients.length,
      createdNames: syncOutput.createdIngredients.map((i) => i.name),
      updatedNames: syncOutput.updatedIngredients.map((i) => i.name),
      archivedNote,
    };
  };

  const handleDeleteArchivedDeliveryNote = (noteId: string) => {
    updateState((prev) => {
      const nextArchive = (prev.deliveryNotesArchive ?? []).filter(
        (entry) => entry.id !== noteId
      );
      persistDeliveryNotesArchive(nextArchive, deliveryNotesOwnerKey);
      return {
        ...prev,
        deliveryNotesArchive: nextArchive,
      };
    });
  };

  // Handlers de Recetas (con Audit Log atribuido al colegio activo)
  const handleSaveRecipe = (recipe: Recipe) => {
    updateState((prev) => {
      const currentSchool =
        prev.schools.find((s) => s.id === prev.activeSchoolId) ?? prev.schools[0];

      const usesCustom = Boolean(currentSchool?.usesCustomCatalog);
      const effectiveIngredients =
        usesCustom && currentSchool?.customIngredients
          ? currentSchool.customIngredients
          : prev.sharedIngredients;
      const effectiveRecipes =
        usesCustom && currentSchool?.customRecipes
          ? currentSchool.customRecipes
          : prev.sharedRecipes;

      const existing = effectiveRecipes.find((r) => r.id === recipe.id);
      const nextRecipes = existing
        ? effectiveRecipes.map((r) => (r.id === recipe.id ? recipe : r))
        : [...effectiveRecipes, recipe];

      const ingMap = new Map(effectiveIngredients.map((i) => [i.id, i]));
      const payload = buildRecipeAuditPayload(existing, recipe, ingMap);

      const nextSchools = currentSchool
        ? prev.schools.map((s) => {
            if (s.id !== currentSchool.id) return s;
            const entry = createAuditEntry({
              author: prev.currentUser,
              schoolId: currentSchool.id,
              schoolName: currentSchool.name,
              scope: 'recipes',
              action: payload.action,
              entityName: recipe.name,
              summary: payload.summary,
              details: payload.details,
            });
            return {
              ...s,
              customRecipes: s.usesCustomCatalog ? nextRecipes : s.customRecipes,
              auditLogs: appendAuditLog(s.auditLogs, entry),
            };
          })
        : prev.schools;

      return {
        ...prev,
        sharedRecipes: usesCustom ? prev.sharedRecipes : nextRecipes,
        schools: nextSchools,
      };
    });
  };

  const handleDeleteRecipe = (id: string) => {
    updateState((prev) => deleteRecipeFromAppState(prev, id).nextState);
  };

  // Importación masiva de fichas técnicas con IA (+ creación de nuevos ingredientes con precio estimado + Audit Log)
  const handleBulkImportRecipes = (params: {
    newIngredients: Ingredient[];
    newRecipes: Recipe[];
    createdIngredientNames: string[];
    matchedIngredientCount: number;
  }) => {
    if (params.newRecipes.length === 0) return;

    updateState((prev) => {
      const currentSchool =
        prev.schools.find((s) => s.id === prev.activeSchoolId) ?? prev.schools[0];
      const usesCustom = Boolean(currentSchool?.usesCustomCatalog);

      const effectiveIngredients =
        usesCustom && currentSchool?.customIngredients
          ? currentSchool.customIngredients
          : prev.sharedIngredients;
      const effectiveRecipes =
        usesCustom && currentSchool?.customRecipes
          ? currentSchool.customRecipes
          : prev.sharedRecipes;

      const nextIngredients = [...effectiveIngredients, ...params.newIngredients];
      const nextRecipes = [...effectiveRecipes, ...params.newRecipes];

      const details: string[] = params.newRecipes.map(
        (r) => `${r.name} (${r.course} · ${r.mainGroup} · ${r.technique})`
      );
      if (params.createdIngredientNames.length > 0) {
        details.push(
          `Nuevos ingredientes creados con precio estimado (${params.createdIngredientNames.length}): ${params.createdIngredientNames.join(', ')}`
        );
      }

      const nextSchools = currentSchool
        ? prev.schools.map((s) => {
            if (s.id !== currentSchool.id) return s;
            const entry = createAuditEntry({
              author: prev.currentUser,
              schoolId: currentSchool.id,
              schoolName: currentSchool.name,
              scope: 'recipes',
              action: 'create',
              entityName: `Importación masiva IA (${params.newRecipes.length} ${params.newRecipes.length === 1 ? 'plato' : 'platos'})`,
              summary: `Se generaron y guardaron ${params.newRecipes.length} fichas técnicas con IA (${params.matchedIngredientCount} coincidencias con BD existente, ${params.newIngredients.length} ingredientes nuevos con precio estimado).`,
              details,
            });
            return {
              ...s,
              customIngredients: s.usesCustomCatalog
                ? nextIngredients
                : s.customIngredients,
              customRecipes: s.usesCustomCatalog ? nextRecipes : s.customRecipes,
              auditLogs: appendAuditLog(s.auditLogs, entry),
            };
          })
        : prev.schools;

      return {
        ...prev,
        sharedIngredients: usesCustom ? prev.sharedIngredients : nextIngredients,
        sharedRecipes: usesCustom ? prev.sharedRecipes : nextRecipes,
        schools: nextSchools,
      };
    });
  };

  // Guardado o restauración de la Plantilla Personalizada de Ficha Técnica por colegio activo
  const handleSaveTechnicalSheetTemplate = (
    template: TechnicalSheetTemplate | undefined
  ) => {
    updateActiveSchool((school, prev) => {
      const usingImported = Boolean(template && !template.useStandard);
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'recipes',
        action: 'update',
        entityName: usingImported
          ? template!.name
          : 'Plantilla estándar de CEPlus',
        summary: usingImported
          ? `Modelo oficial de ficha técnica activado para ${school.name}${template?.sourceFileName ? ` (${template.sourceFileName})` : ''}.`
          : `Plantilla estándar de CEPlus activada para las fichas técnicas de ${school.name}.`,
      });

      return {
        ...school,
        technicalSheetTemplate: template,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  // Handlers de Reglas Normativas del colegio activo
  const handleUpdateRule = (rule: RegulatoryRule) => {
    updateActiveSchool((school, prev) => {
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'rules',
        action: 'update',
        entityName: rule.name,
        summary: `Regla normativa actualizada (${rule.enabled ? 'activa' : 'desactivada'}).`,
      });
      return {
        ...school,
        maxDailyBudget:
          rule.kind === 'max_average_cost' && rule.maxCostEuro !== undefined
            ? rule.maxCostEuro
            : school.maxDailyBudget,
        rules: school.rules.map((r) => (r.id === rule.id ? rule : r)),
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleAddRule = (rule: RegulatoryRule) => {
    updateActiveSchool((school, prev) => {
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'rules',
        action: 'create',
        entityName: rule.name,
        summary: `Nueva regla normativa añadida manualmente (${formatRuleTargetSummary(rule)}).`,
      });
      return {
        ...school,
        rules: [...school.rules, rule],
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleDeleteRule = (id: string) => {
    updateActiveSchool((school, prev) => {
      const target = school.rules.find((r) => r.id === id);
      const nextRules = school.rules.filter((r) => r.id !== id);
      if (!target) {
        return { ...school, rules: nextRules };
      }
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'rules',
        action: 'delete',
        entityName: target.name,
        summary: `Regla normativa eliminada (${formatRuleTargetSummary(target)}).`,
      });
      return {
        ...school,
        rules: nextRules,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleResetDefaultRules = () => {
    updateActiveSchool((school, prev) => {
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'rules',
        action: 'update',
        entityName: 'Normativa base del centro',
        summary: 'Se restauraron las reglas normativas predeterminadas de CEPlus.',
      });
      return {
        ...school,
        normativeProfileId: 'base',
        rules: syncCostRuleBudget(
          structuredClone(
            globalConfig.masterCatalog.rules.length > 0
              ? globalConfig.masterCatalog.rules
              : INITIAL_RULES
          ),
          school.maxDailyBudget
        ),
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleApplyNormativeProfile = (
    profileId: NormativeProfileId,
    wheel?: SeasonalWheelId
  ) => {
    updateActiveSchool((school, prev) => {
      if (profileId === 'ecocomedores_canarias') {
        const nextWheel =
          wheel ?? school.seasonalWheel ?? getDefaultSeasonalWheelForDate();
        const wheelCfg = SEASONAL_WHEELS[nextWheel];
        const nextRules = createEcocomedoresCanariasRules(school.maxDailyBudget);
        const entry = createAuditEntry({
          author: prev.currentUser,
          schoolId: school.id,
          schoolName: school.name,
          scope: 'rules',
          action: 'update',
          entityName: ECOCOMEDORES_SOURCE_LABEL,
          summary: `Perfil oficial "${ECOCOMEDORES_SOURCE_LABEL}" activado (${wheelCfg.label} · ciclo de ${wheelCfg.cycleWeeks} semanas).`,
          details: [
            `Rueda estacional activa: ${wheelCfg.label} (${wheelCfg.monthsLabel})`,
            `Reglas de la Tabla Madre cargadas: ${nextRules.length}`,
          ],
        });
        return {
          ...school,
          normativeProfileId: 'ecocomedores_canarias',
          seasonalWheel: nextWheel,
          rules: nextRules,
          auditLogs: appendAuditLog(school.auditLogs, entry),
        };
      }

      const nextRules = syncCostRuleBudget(
        structuredClone(
          globalConfig.masterCatalog.rules.length > 0
            ? globalConfig.masterCatalog.rules
            : INITIAL_RULES
        ),
        school.maxDailyBudget
      );
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'rules',
        action: 'update',
        entityName: 'Normativa base CEPlus',
        summary: 'Se activó el perfil de normativa base de CEPlus.',
      });
      return {
        ...school,
        normativeProfileId: 'base',
        rules: nextRules,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleChangeSeasonalWheel = (wheel: SeasonalWheelId) => {
    updateActiveSchool((school, prev) => {
      const wheelCfg = SEASONAL_WHEELS[wheel];
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'rules',
        action: 'update',
        entityName: `Ciclo estacional — ${wheelCfg.label}`,
        summary: `Ciclo estacional actualizado a ${wheelCfg.label} (${wheelCfg.cycleWeeks} semanas · ${wheelCfg.monthsLabel}).`,
      });
      return {
        ...school,
        seasonalWheel: wheel,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleApplyNormativeDocument = (params: {
    fileName: string;
    programName: string;
    summary: string;
    reviewedRules: ReviewableNormativeRule[];
    guidelines: NormativeHygieneGuideline[];
  }) => {
    updateActiveSchool((school, prev) => {
      const merged = mergeApprovedNormativeRules(
        school.rules,
        params.reviewedRules,
        params.programName
      );

      const docRecord: NormativeDocumentRecord = {
        id: `ndoc-${Date.now()}`,
        fileName: params.fileName,
        programName: params.programName,
        analyzedAt: new Date().toISOString(),
        summary: params.summary,
        appliedRulesCount: merged.addedCount + merged.updatedCount,
        updatedRulesCount: merged.updatedCount,
        newRulesCount: merged.addedCount,
        guidelines: params.guidelines,
      };

      const details = [
        `Documento analizado: ${params.fileName}`,
        ...merged.changeDetails,
      ];
      if (params.guidelines.length > 0) {
        details.push(
          `Directrices APPCC / higiénico-sanitarias registradas: ${params.guidelines.length}`
        );
      }

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'rules',
        action: 'update',
        entityName: params.programName,
        summary: `Normativa aplicada desde documento "${params.fileName}": ${merged.addedCount} nueva${merged.addedCount === 1 ? '' : 's'}, ${merged.updatedCount} actualizada${merged.updatedCount === 1 ? '' : 's'}.`,
        details,
      });

      return {
        ...school,
        maxDailyBudget:
          merged.updatedBudgetEuro !== undefined
            ? merged.updatedBudgetEuro
            : school.maxDailyBudget,
        rules: merged.nextRules,
        normativeDocuments: [docRecord, ...(school.normativeDocuments ?? [])],
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  // Handlers de Planificador por fecha real YYYY-MM-DD + Días Festivos y Calendario Escolar Nacional por colegio
  const handleUpdateDateSlot = (
    dateKey: string,
    slot: keyof DayMenu,
    recipeId: string | null,
    dayFullLabel: string
  ) => {
    updateActiveSchool((school, prev) => {
      // Impedir asignar platos por error en días festivos nacionales, vacaciones o festivos locales
      if (resolveSchoolHolidayForDate(school, dateKey)) {
        return school;
      }

      const currentDay: DayMenu = school.menusByDate[dateKey] ?? {
        primeroId: null,
        segundoId: null,
        guarnicionId: null,
        postreId: null,
      };
      const prevRecipeId = currentDay[slot] ?? null;
      if (prevRecipeId === recipeId) return school;

      const effectiveRecipes =
        school.usesCustomCatalog && school.customRecipes
          ? school.customRecipes
          : prev.sharedRecipes;
      const recipesMap = new Map(effectiveRecipes.map((r) => [r.id, r.name]));
      const prevName = prevRecipeId
        ? recipesMap.get(prevRecipeId) ?? 'Sin asignar'
        : slot === 'guarnicionId'
          ? 'Sin guarnición'
          : 'Sin asignar';
      const nextName = recipeId
        ? recipesMap.get(recipeId) ?? 'Sin asignar'
        : slot === 'guarnicionId'
          ? 'Sin guarnición'
          : 'Sin asignar';

      const nextDay: DayMenu = {
        ...currentDay,
        [slot]: recipeId,
      };

      const nextMenusByDate = { ...school.menusByDate };
      if (
        !nextDay.primeroId &&
        !nextDay.segundoId &&
        !nextDay.guarnicionId &&
        !nextDay.postreId
      ) {
        delete nextMenusByDate[dateKey];
      } else {
        nextMenusByDate[dateKey] = nextDay;
      }

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'planner',
        action: 'update',
        entityName: `${dayFullLabel} (${dateKey})`,
        summary: `${SLOT_LABELS[slot]} actualizado`,
        details: [`${SLOT_LABELS[slot]}: ${prevName} → ${nextName}`],
      });

      return {
        ...school,
        menusByDate: nextMenusByDate,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleSetHoliday = (
    dateKey: string,
    holidayEntry: HolidayEntry,
    dayFullLabel: string
  ) => {
    updateActiveSchool((school, prev) => {
      const hadMenu = Boolean(
        school.menusByDate[dateKey]?.primeroId ||
          school.menusByDate[dateKey]?.segundoId ||
          school.menusByDate[dateKey]?.guarnicionId ||
          school.menusByDate[dateKey]?.postreId
      );

      const nextMenusByDate = { ...school.menusByDate };
      // Al marcar festivo se elimina automáticamente el menú de esa fecha
      delete nextMenusByDate[dateKey];

      const manualEntry: HolidayEntry = {
        ...holidayEntry,
        source: holidayEntry.source ?? 'manual',
      };

      const nextHolidaysByDate = {
        ...(school.holidaysByDate ?? {}),
        [dateKey]: manualEntry,
      };

      // Si esa fecha estaba anulada como día lectivo, retirarla de las excepciones
      const normCal = normalizeSchoolCalendarConfig(school.calendarConfig);
      const nextCalendarConfig: SchoolCalendarConfig = {
        ...normCal,
        workingDayOverrides: (normCal.workingDayOverrides ?? []).filter(
          (k) => k !== dateKey
        ),
      };

      const label = getHolidayDisplayMeta(manualEntry).badgeLabel;
      const details: string[] = [];
      if (manualEntry.reason) {
        details.push(`Motivo: ${manualEntry.reason}`);
      }
      if (hadMenu) {
        details.push('Menú previamente asignado eliminado automáticamente');
      }

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'planner',
        action: 'update',
        entityName: `${dayFullLabel} (${dateKey})`,
        summary: `Día marcado como ${label}`,
        details,
      });

      return {
        ...school,
        menusByDate: nextMenusByDate,
        holidaysByDate: nextHolidaysByDate,
        calendarConfig: nextCalendarConfig,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleRemoveHoliday = (dateKey: string, dayFullLabel: string) => {
    updateActiveSchool((school, prev) => {
      const effectiveBefore = resolveSchoolHolidayForDate(school, dateKey);
      if (!effectiveBefore) return school;

      const nextHolidaysByDate = { ...(school.holidaysByDate ?? {}) };
      const hadManual = Boolean(nextHolidaysByDate[dateKey]);
      if (hadManual) {
        delete nextHolidaysByDate[dateKey];
      }

      const normCal = normalizeSchoolCalendarConfig(school.calendarConfig);
      // Comprobar si existe un festivo/vacación automático en esa fecha para registrar la excepción lectiva
      const autoOnDate = normCal.spanishNationalEnabled
        ? resolveSchoolHolidayForDate(
            {
              holidaysByDate: {},
              calendarConfig: { ...normCal, workingDayOverrides: [] },
            },
            dateKey
          )
        : undefined;

      const nextOverrides = new Set(normCal.workingDayOverrides ?? []);
      if (autoOnDate) {
        nextOverrides.add(dateKey);
      }

      const nextCalendarConfig: SchoolCalendarConfig = {
        ...normCal,
        workingDayOverrides: Array.from(nextOverrides).sort(),
      };

      const beforeMeta = getHolidayDisplayMeta(effectiveBefore);
      const details: string[] = [];
      if (autoOnDate) {
        details.push(
          `Excepción guardada para ${school.name} sobre ${beforeMeta.badgeLabel}${effectiveBefore.reason ? ` (${effectiveBefore.reason})` : ''}`
        );
      }

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'planner',
        action: 'update',
        entityName: `${dayFullLabel} (${dateKey})`,
        summary: autoOnDate
          ? 'Festivo/vacación automático anulado (convertido en día lectivo)'
          : 'Festivo retirado (día restaurado como lectivo)',
        details: details.length > 0 ? details : undefined,
      });

      return {
        ...school,
        holidaysByDate: nextHolidaysByDate,
        calendarConfig: nextCalendarConfig,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleGenerateWeek = (weekInfo: CalendarWeekInfo) => {
    const nextSeed = generatorSeed + 1;
    setGeneratorSeed(nextSeed);

    updateActiveSchool((school, prev) => {
      const effectiveRecipes =
        school.usesCustomCatalog && school.customRecipes
          ? school.customRecipes
          : prev.sharedRecipes;
      const effectiveIngredients =
        school.usesCustomCatalog && school.customIngredients
          ? school.customIngredients
          : prev.sharedIngredients;

      const historyYears = Array.from(
        new Set([
          ...weekInfo.days.map((d) => d.year),
          weekInfo.days[0].year - 1,
        ])
      );
      const resolvedHolidays = resolveSchoolHolidaysForYears(school, historyYears);

      const holidayDays: Partial<Record<DayOfWeek, HolidayEntry>> = {};
      for (const dayInfo of weekInfo.days) {
        const h = resolvedHolidays[dayInfo.dateKey];
        if (h) holidayDays[dayInfo.dayOfWeek] = h;
      }

      const activeProfile = inferNormativeProfileIdFromRules(
        school.rules,
        school.normativeProfileId
      );
      const cycleWeeks =
        activeProfile === 'ecocomedores_canarias'
          ? getSeasonalWheelCycleWeeks(
              school.seasonalWheel ?? getDefaultSeasonalWheelForDate()
            )
          : 6;

      const result = generateViableWeekMenu(
        0,
        weekInfo.rangeLabel,
        effectiveRecipes,
        effectiveIngredients,
        school.rules,
        school.diners,
        nextSeed,
        holidayDays,
        {
          menusByDate: school.menusByDate,
          targetMondayKey: weekInfo.mondayKey,
          holidaysByDate: resolvedHolidays,
          cycleWeeks,
        }
      );

      const nextMenusByDate = { ...school.menusByDate };
      const recipesMap = new Map(effectiveRecipes.map((r) => [r.id, r.name]));

      const details = weekInfo.days.map((dayInfo) => {
        const h = holidayDays[dayInfo.dayOfWeek];
        if (h) {
          delete nextMenusByDate[dayInfo.dateKey];
          const meta = getHolidayDisplayMeta(h);
          return `${dayInfo.shortDateLabel}: ${meta.badgeLabel}${h.reason ? ` (${h.reason})` : ''}`;
        }
        const d = result.week.days[dayInfo.dayOfWeek];
        nextMenusByDate[dayInfo.dateKey] = { ...d };
        const secondDisplay =
          formatSecondWithSideDish(
            recipesMap.get(d.segundoId ?? ''),
            recipesMap.get(d.guarnicionId ?? '')
          ) || '—';
        return `${dayInfo.shortDateLabel}: ${recipesMap.get(d.primeroId ?? '') ?? '—'} / ${secondDisplay} / ${recipesMap.get(d.postreId ?? '') ?? '—'}`;
      });

      const antiRepNote = result.antiRepetition?.hadRecentHistory
        ? result.antiRepetition.achievedPriority === 1
          ? ' (sin repetir primeros ni segundos de las últimas 6 semanas)'
          : result.antiRepetition.achievedPriority === 2
            ? ' (sin repetir platos de las últimas 3 semanas)'
            : ' (priorizando los platos con fecha de servicio más antigua)'
        : '';

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'planner',
        action: 'generate',
        entityName: `${weekInfo.rangeLabel} · Generación automática`,
        summary: result.compliant
          ? `Combinación semanal viable generada cumpliendo todas las reglas activas${antiRepNote}.`
          : `Combinación semanal generada con la mejor aproximación disponible${antiRepNote}.`,
        details,
      });

      return {
        ...school,
        menusByDate: nextMenusByDate,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleClearWeek = (weekInfo: CalendarWeekInfo) => {
    updateActiveSchool((school, prev) => {
      const nextMenusByDate = { ...school.menusByDate };
      for (const dayInfo of weekInfo.days) {
        delete nextMenusByDate[dayInfo.dateKey];
      }

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'planner',
        action: 'clear',
        entityName: `${weekInfo.rangeLabel} · Planificación vaciada`,
        summary: `Se eliminaron las asignaciones de Lunes a Viernes (${weekInfo.rangeLabel}).`,
      });

      return {
        ...school,
        menusByDate: nextMenusByDate,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  // Handlers de Comensales, Audit Log y Acciones Rápidas de Bienvenida
  const handleUpdateDiners = (diners: DinersByAge) => {
    updateActiveSchool((school) => ({ ...school, diners }));
  };

  const handleImportDishPack = (
    pack: DishDatabasePack
  ): DishPackImportResult | null => {
    if (!activeSchool) return null;

    const previewResult = importDishPackIntoCatalog({
      pack,
      existingRecipes: activeRecipes,
      existingIngredients: activeIngredients,
    });

    if (
      previewResult.addedRecipes.length > 0 ||
      previewResult.createdIngredients.length > 0
    ) {
      updateState((prev) => {
        const currentSchool =
          prev.schools.find((s) => s.id === prev.activeSchoolId) ?? prev.schools[0];
        if (!currentSchool) return prev;

        const usesCustom = Boolean(currentSchool.usesCustomCatalog);
        const currentRecipes =
          usesCustom && currentSchool.customRecipes
            ? currentSchool.customRecipes
            : prev.sharedRecipes;
        const currentIngredients =
          usesCustom && currentSchool.customIngredients
            ? currentSchool.customIngredients
            : prev.sharedIngredients;

        const applied = importDishPackIntoCatalog({
          pack,
          existingRecipes: currentRecipes,
          existingIngredients: currentIngredients,
        });

        return {
          ...prev,
          sharedRecipes: usesCustom ? prev.sharedRecipes : applied.nextRecipes,
          sharedIngredients: usesCustom
            ? prev.sharedIngredients
            : applied.nextIngredients,
          schools: prev.schools.map((s) =>
            s.id === currentSchool.id
              ? {
                  ...s,
                  customRecipes: usesCustom ? applied.nextRecipes : s.customRecipes,
                  customIngredients: usesCustom
                    ? applied.nextIngredients
                    : s.customIngredients,
                }
              : s
          ),
        };
      });
    }

    return previewResult;
  };

  const handleQuickConfigureSchool = () => {
    setShowQuickWelcomePanel(false);
    if (authUser?.role !== 'admin') {
      setIsMySchoolModalOpen(true);
      return;
    }
    setActiveModule('schools');
    setSchoolModalSignal((prev) => prev + 1);
  };

  const handleQuickImportDishesAI = () => {
    setShowQuickWelcomePanel(false);
    setActiveModule('recipes');
    setBulkImportSignal((prev) => prev + 1);
  };

  const handleQuickImportNormativePDF = () => {
    setShowQuickWelcomePanel(false);
    if (state && state.schools.length === 0) {
      // Crear automáticamente un centro inicial vacío para que pueda cargar la normativa de inmediato
      const newId = `school-${Date.now()}`;
      const starterSchool: School = {
        id: newId,
        name: 'Mi Centro Escolar',
        code: 'PENDIENTE',
        city: 'Sin especificar',
        diners: { infantil: 0, primaria1: 0, primaria2: 0 },
        maxDailyBudget: 2.5,
        usesCustomCatalog: false,
        menusByDate: {},
        holidaysByDate: {},
        calendarConfig: createDefaultSchoolCalendarConfig(),
        rules: structuredClone(
          globalConfig.masterCatalog.rules.length > 0
            ? globalConfig.masterCatalog.rules
            : INITIAL_RULES
        ),
        normativeDocuments: [],
        auditLogs: [],
      };
      updateState((prev) => ({
        ...prev,
        activeSchoolId: newId,
        schools: [starterSchool],
      }));
    }
    setActiveModule('rules');
  };

  const handleConfirmLoadDemoData = () => {
    if (!authUser) return;
    if (isForeignSupportSession(authUser, supportSession)) {
      setIsDemoDialogOpen(false);
      return;
    }
    const demoOwner: AuthUser = supportSession
      ? {
          id: supportSession.targetUserId,
          fullName: supportSession.targetUserName,
          email: supportSession.targetUserEmail,
          role: 'user',
          verified: true,
          active: true,
          createdAt: new Date().toISOString(),
        }
      : authUser;
    const demoState = loadDemoDataForUser(demoOwner, globalConfig.masterCatalog);
    const demoEmployeesBySchool: Record<string, Employee[]> = {};
    for (const school of demoState.schools) {
      if (Array.isArray(school.employees) && school.employees.length > 0) {
        demoEmployeesBySchool[school.id] = school.employees;
      }
    }
    setEmployeesBySchool(demoEmployeesBySchool);
    void syncDemoEmployeesBatch({
      authUser: demoOwner,
      employeesBySchool: demoEmployeesBySchool,
      isForeignSupportMode: false,
    });
    setState(stripEmployeesFromPersistedAppState(demoState));
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedMondayKey(formatDateKey(getMondayOfWeek(now)));
    setIsDemoDialogOpen(false);
  };

  // ============================================================================
  // Handlers exclusivos del Panel de Administración (solo rol 'admin')
  // ============================================================================
  const handleToggleUserActive = (userId: string) => {
    if (authUser?.role !== 'admin') return;
    const target = globalConfig.users.find((u) => u.id === userId);
    if (!target || target.isBaseAdmin) return;
    const nextActive = !target.active;
    const nextConfig: GlobalAppConfig = {
      ...globalConfig,
      users: globalConfig.users.map((u) =>
        u.id === userId ? { ...u, active: nextActive } : u
      ),
    };
    persistGlobalConfig(nextConfig, {
      action: 'update',
      entityName: `Cuenta · ${target.email}`,
      summary: nextActive
        ? `Cuenta reactivada para ${target.fullName} (${target.email}).`
        : `Cuenta desactivada para ${target.fullName} (${target.email}).`,
    });
  };

  const handleToggleUserRole = (userId: string) => {
    if (authUser?.role !== 'admin') return;
    const target = globalConfig.users.find((u) => u.id === userId);
    if (!target || target.isBaseAdmin) return;
    const nextRole: UserRole = target.role === 'admin' ? 'user' : 'admin';
    const nextConfig: GlobalAppConfig = {
      ...globalConfig,
      users: globalConfig.users.map((u) =>
        u.id === userId ? { ...u, role: nextRole } : u
      ),
    };
    persistGlobalConfig(nextConfig, {
      action: 'update',
      entityName: `Rol · ${target.email}`,
      summary: `Rol actualizado de ${target.role} a ${nextRole} para ${target.fullName}.`,
    });
  };

  const handleResetUserPassword = async (
    target: ManagedUserRecord
  ): Promise<{ ok: boolean; message: string }> => {
    if (authUser?.role !== 'admin') {
      return { ok: false, message: 'Permiso denegado.' };
    }
    const res = await authService.requestPasswordReset(target.email);
    const nowIso = new Date().toISOString();
    const nextConfig: GlobalAppConfig = {
      ...globalConfig,
      users: globalConfig.users.map((u) =>
        u.id === target.id ? { ...u, passwordResetRequestedAt: nowIso } : u
      ),
    };
    persistGlobalConfig(nextConfig, {
      action: 'update',
      entityName: `Recuperación de acceso · ${target.email}`,
      summary: res.ok
        ? `Enlace de restablecimiento enviado a ${target.email}.`
        : `Solicitud de restablecimiento registrada para ${target.email} (aviso Supabase: ${res.error ?? 'sin envío SMTP'}).`,
    });
    return {
      ok: true,
      message: res.ok
        ? `Se ha enviado el correo de restablecimiento de contraseña a ${target.email}.`
        : `Solicitud registrada para ${target.email} (${res.error ?? 'verifica la configuración SMTP en Supabase'}).`,
    };
  };

  const handleDeleteUser = (userId: string) => {
    if (authUser?.role !== 'admin') return;
    const target = globalConfig.users.find((u) => u.id === userId);
    if (!target || target.isBaseAdmin) return;
    try {
      window.localStorage.removeItem(getUserDatabaseKey(userId));
      window.localStorage.removeItem(getLocalEmployeesBackupKey(userId));
    } catch {
      // Silenciar error de acceso a almacenamiento
    }
    const nextConfig: GlobalAppConfig = {
      ...globalConfig,
      users: globalConfig.users.filter((u) => u.id !== userId),
    };
    persistGlobalConfig(nextConfig, {
      action: 'delete',
      entityName: `Usuario · ${target.email}`,
      summary: `Cuenta eliminada del directorio de administración (${target.fullName}).`,
    });
  };

  const handleAddManagedUser = (payload: {
    fullName: string;
    email: string;
    role: UserRole;
    initialSchoolName?: string;
  }): { ok: boolean; error?: string } => {
    if (authUser?.role !== 'admin') {
      return { ok: false, error: 'Solo un administrador puede añadir cuentas.' };
    }
    const normalizedEmail = normalizeEmail(payload.email);
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return { ok: false, error: 'Introduce un correo electrónico válido.' };
    }
    if (
      globalConfig.users.some((u) => normalizeEmail(u.email) === normalizedEmail)
    ) {
      return {
        ok: false,
        error: 'Ya existe un usuario registrado con ese correo electrónico.',
      };
    }

    const userId = `usr-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const trimmedSchool = payload.initialSchoolName?.trim() || undefined;

    const initialState = createEmptyUserState(
      {
        fullName: payload.fullName.trim(),
        email: normalizedEmail,
        initialSchoolName: trimmedSchool,
      },
      new Date(),
      globalConfig.masterCatalog
    );
    saveUserAppState(userId, initialState);

    const newRecord: ManagedUserRecord = {
      id: userId,
      fullName: payload.fullName.trim(),
      email: normalizedEmail,
      role: payload.role,
      active: true,
      createdAt: nowIso,
      schools: extractSchoolSummaries(initialState),
    };

    const nextConfig: GlobalAppConfig = {
      ...globalConfig,
      users: [newRecord, ...globalConfig.users],
    };
    persistGlobalConfig(nextConfig, {
      action: 'create',
      entityName: `Usuario · ${normalizedEmail}`,
      summary: `Alta de usuario gestionado (${payload.fullName.trim()} · rol ${payload.role}${trimmedSchool ? ` · centro ${trimmedSchool}` : ''}).`,
    });
    return { ok: true };
  };

  const handleEnterSupportMode = async (
    targetUser: ManagedUserRecord,
    schoolId?: string
  ) => {
    if (authUser?.role !== 'admin') return;

    // Si el Superadmin elige su propio centro, salir de soporte (si estaba activo) o seleccionarlo directamente
    if (targetUser.id === authUser.id) {
      if (supportSession) {
        await handleExitSupportMode();
      }
      if (schoolId) {
        handleSelectSchool(schoolId);
      }
      setActiveModule('planner');
      return;
    }

    await cloudSaverRef.current.flush();

    if (!supportSession && state) {
      adminOwnStateRef.current = state;
      adminOwnEmployeesRef.current = employeesBySchool;
      supportReturnModuleRef.current =
        activeModule === 'admin' ? 'admin' : 'schools';
    }

    // RGPD estricto:
    // 1. NO se realiza ninguna consulta a `public.empleados` ni al respaldo local de empleados del titular.
    // 2. Se vacía en memoria `employeesBySchool` y se eliminan logs de ámbito 'employees'.
    const rawTargetWorkspace = loadTargetUserWorkspaceLocal(
      targetUser,
      undefined,
      { stripEmployeesForRgpd: true }
    );
    const targetWorkspace = stripEmployeesForRemoteSupport(rawTargetWorkspace);
    const chosenSchoolId =
      schoolId && targetWorkspace.schools.some((s) => s.id === schoolId)
        ? schoolId
        : targetWorkspace.activeSchoolId ||
          targetWorkspace.schools[0]?.id ||
          '';

    const chosenSchoolName =
      targetWorkspace.schools.find((s) => s.id === chosenSchoolId)?.name ||
      targetUser.schools[0]?.name ||
      targetUser.fullName;

    const hydratedTarget: AppStateData = {
      ...targetWorkspace,
      activeSchoolId: chosenSchoolId,
      deliveryNotesArchive: Array.isArray(targetWorkspace.deliveryNotesArchive)
        ? targetWorkspace.deliveryNotesArchive
        : loadDeliveryNotesArchive(targetUser.email),
    };

    hydratedUserIdRef.current = targetUser.id;
    skipNextSyncRef.current = true;
    setEmployeesBySchool({});
    setSupportSession({
      targetUserId: targetUser.id,
      targetUserName: targetUser.fullName,
      targetUserEmail: targetUser.email,
      targetSchoolId: chosenSchoolId,
      targetSchoolName: chosenSchoolName,
    });
    setState(hydratedTarget);
    setActiveModule('planner');

    persistGlobalConfig(globalConfigRef.current, {
      action: 'update',
      entityName: `Modo Soporte Remoto · ${chosenSchoolName}`,
      summary: `Superadministrador entró en modo soporte remoto en «${chosenSchoolName}» (${targetUser.email}) con bloqueo RGPD de Empleados activo.`,
    });
  };

  const handleEnterRemoteCloudRow = async (row: CloudUserDataDirectoryRow) => {
    if (authUser?.role !== 'admin') return;

    // Si el Superadmin selecciona su propia fila, salir de soporte si estaba activo y volver a su espacio
    if (isOwnCloudDirectoryRow(row, authUser)) {
      if (supportSession) {
        await handleExitSupportMode();
      }
      setActiveModule('planner');
      return;
    }

    // Asegurar que cualquier cambio pendiente en el espacio anterior se guarde antes de cambiar de cuenta
    await cloudSaverRef.current.flush();

    if (!supportSession && state) {
      adminOwnStateRef.current = state;
      adminOwnEmployeesRef.current = employeesBySchool;
      supportReturnModuleRef.current = 'schools';
    }

    const resolvedEmail = extractCloudRowEmail(row);
    const meta = extractCloudRowSchoolMeta(row);

    const targetAuthUser: AuthUser = {
      id: row.user_id,
      fullName: meta.hasConfiguredSchool
        ? meta.schoolName
        : resolvedEmail || 'Centro escolar',
      email: resolvedEmail,
      role: 'user',
      verified: true,
      active: true,
      createdAt: row.updated_at || new Date().toISOString(),
      initialSchoolName: meta.hasConfiguredSchool ? meta.schoolName : undefined,
    };

    // Cargar directamente el contenido completo de la columna `data` de Supabase
    // aplicando el filtrado RGPD estricto de Empleados
    const normalizedTarget = normalizeIsolatedUserState(row.data, targetAuthUser);
    const targetWorkspace = stripEmployeesForRemoteSupport(normalizedTarget);

    const chosenSchoolId =
      (meta.activeSchoolId &&
      targetWorkspace.schools.some((s) => s.id === meta.activeSchoolId)
        ? meta.activeSchoolId
        : targetWorkspace.activeSchoolId) ||
      targetWorkspace.schools[0]?.id ||
      '';

    const chosenSchoolName =
      targetWorkspace.schools.find((s) => s.id === chosenSchoolId)?.name ||
      (meta.hasConfiguredSchool ? meta.schoolName : '') ||
      resolvedEmail ||
      row.user_id;

    const hydratedTarget: AppStateData = {
      ...targetWorkspace,
      activeSchoolId: chosenSchoolId,
      deliveryNotesArchive: Array.isArray(targetWorkspace.deliveryNotesArchive)
        ? targetWorkspace.deliveryNotesArchive
        : [],
    };

    hydratedUserIdRef.current = row.user_id;
    skipNextSyncRef.current = true;
    setEmployeesBySchool({});
    setSupportSession({
      targetUserId: row.user_id,
      targetUserName: chosenSchoolName,
      targetUserEmail: resolvedEmail,
      targetSchoolId: chosenSchoolId,
      targetSchoolName: chosenSchoolName,
    });
    setShowQuickWelcomePanel(false);
    setState(hydratedTarget);
    setActiveModule('planner');

    persistGlobalConfig(globalConfigRef.current, {
      action: 'update',
      entityName: `Modo Soporte Remoto · ${chosenSchoolName}`,
      summary: `Superadministrador entró en modo soporte remoto desde Supabase en «${chosenSchoolName}» (${resolvedEmail || row.user_id}) con bloqueo RGPD de Empleados activo.`,
    });
  };

  const handleExitSupportMode = async () => {
    if (!authUser || !supportSession) return;
    await cloudSaverRef.current.flush();

    const exitedEmail = supportSession.targetUserEmail;
    const restoredAdminState = adminOwnStateRef.current;
    const restoredAdminEmployees = adminOwnEmployeesRef.current;
    const returnModule = supportReturnModuleRef.current || 'schools';
    adminOwnStateRef.current = null;
    adminOwnEmployeesRef.current = null;
    setSupportSession(null);

    if (restoredAdminState) {
      hydratedUserIdRef.current = authUser.id;
      skipNextSyncRef.current = true;
      setState(restoredAdminState);
      if (restoredAdminEmployees) {
        setEmployeesBySchool(restoredAdminEmployees);
      } else {
        const ownEmp = await loadEmployeesBySchool(authUser, {
          isForeignSupportMode: false,
        });
        setEmployeesBySchool(ownEmp.employeesBySchool);
      }
    } else {
      await hydrateUserWorkspace(authUser, globalConfigRef.current);
    }

    setActiveModule(returnModule);

    persistGlobalConfig(globalConfigRef.current, {
      action: 'update',
      entityName: `Fin Modo Soporte · ${exitedEmail}`,
      summary: `Superadministrador cerró la sesión de soporte remoto de ${exitedEmail} y volvió a su espacio.`,
    });
  };

  const handleSaveBrandingAndFlags = (
    nextBranding: GlobalBrandingConfig,
    nextFlags: GlobalFeatureFlags
  ) => {
    if (authUser?.role !== 'admin') return;
    const nextConfig: GlobalAppConfig = {
      ...globalConfig,
      branding: nextBranding,
      featureFlags: nextFlags,
    };
    const disabledFlags = [
      !nextFlags.deliveryNoteAI && 'Albaranes IA',
      !nextFlags.bulkRecipeImport && 'Importación platos IA',
      !nextFlags.normativePdfAI && 'Normativa PDF IA',
      !nextFlags.openRegistration && 'Registro abierto',
    ].filter(Boolean) as string[];

    persistGlobalConfig(nextConfig, {
      action: 'update',
      entityName: 'Branding y Feature Flags',
      summary: `Configuración global actualizada (${nextBranding.platformName} · colores ${nextBranding.primaryColor} / ${nextBranding.accentColor}).`,
      details: [
        nextBranding.announcementEnabled
          ? `Banner global activo (${nextBranding.announcementTone}): "${nextBranding.announcementMessage}"`
          : 'Banner global desactivado',
        disabledFlags.length > 0
          ? `Funciones desactivadas: ${disabledFlags.join(', ')}`
          : 'Todas las funciones globales activas',
      ],
    });
  };

  const handleUpdateMasterCatalog = (
    nextCatalog: MasterCatalogConfig,
    auditSummary: string
  ) => {
    if (authUser?.role !== 'admin') return;
    const nextConfig: GlobalAppConfig = {
      ...globalConfig,
      masterCatalog: nextCatalog,
    };
    persistGlobalConfig(nextConfig, {
      action: 'update',
      entityName: 'Catálogo Maestro y Normativas',
      summary: auditSummary,
    });
  };

  const handleImportGlobalConfig = (importedConfig: GlobalAppConfig) => {
    if (authUser?.role !== 'admin') return;
    persistGlobalConfig(importedConfig, {
      action: 'update',
      entityName: 'Copia de seguridad global',
      summary: `Configuración global restaurada desde copia JSON (${importedConfig.users.length} usuarios, ${importedConfig.masterCatalog.ingredients.length} ingredientes base, ${importedConfig.masterCatalog.recipes.length} recetas modelo).`,
    });
  };

  // Pantalla de carga inicial mientras se comprueba la sesión o se cargan los datos de la nube
  if (!authReady || (authUser && (loadingCloudData || !state))) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        <p className="text-sm font-medium">
          {authUser
            ? 'Cargando tu espacio en la nube...'
            : `Cargando ${globalConfig.branding.platformName}...`}
        </p>
      </div>
    );
  }

  // Pantalla principal de Autenticación si no hay sesión iniciada
  if (!authUser || !state) {
    return (
      <AuthScreen
        globalConfig={globalConfig}
        novedades={novedades}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const isAdmin = authUser.role === 'admin';
  const isForeignSupportMode = isForeignSupportSession(authUser, supportSession);
  const enforceFeatureFlags = !isAdmin || Boolean(supportSession);
  const allowDeliveryNoteAI = enforceFeatureFlags
    ? globalConfig.featureFlags.deliveryNoteAI
    : true;
  const allowBulkRecipeImport = enforceFeatureFlags
    ? globalConfig.featureFlags.bulkRecipeImport
    : true;
  const allowNormativePdfAI = enforceFeatureFlags
    ? globalConfig.featureFlags.normativePdfAI
    : true;

  const activeRulesCount = activeSchool
    ? activeSchool.rules.filter((r) => r.enabled).length
    : (globalConfig.masterCatalog.rules.length > 0
        ? globalConfig.masterCatalog.rules
        : INITIAL_RULES
      ).filter((r) => r.enabled).length;

  const globalSchoolsCount =
    remoteDirectoryCount !== null
      ? remoteDirectoryCount
      : globalConfig.users.reduce(
          (sum, u) => sum + Math.max(u.schools?.length ?? 0, 1),
          0
        );

  const showOnboardingCard = !activeSchool || showQuickWelcomePanel;

  const effectiveWorkspaceUser: AuthUser = supportSession
    ? {
        ...authUser,
        id: supportSession.targetUserId,
        fullName: supportSession.targetUserName,
        email: supportSession.targetUserEmail,
      }
    : authUser;

  const onboardingElement = (
    <OnboardingWelcomeCard
      user={effectiveWorkspaceUser}
      hasSchool={state.schools.length > 0}
      schoolName={activeSchool?.name}
      platformName={globalConfig.branding.platformName}
      allowBulkRecipeImport={allowBulkRecipeImport}
      allowNormativePdfAI={allowNormativePdfAI}
      onConfigureSchool={handleQuickConfigureSchool}
      onImportDishesAI={handleQuickImportDishesAI}
      onImportNormativePDF={handleQuickImportNormativePDF}
      onRequestLoadDemo={() => {
        setShowQuickWelcomePanel(false);
        setIsDemoDialogOpen(true);
      }}
      onClose={activeSchool ? () => setShowQuickWelcomePanel(false) : undefined}
    />
  );

  const showGlobalBanner =
    globalConfig.branding.announcementEnabled &&
    globalConfig.branding.announcementMessage.trim().length > 0;

  const activeSchoolEmployees =
    !activeSchool || isForeignSupportMode
      ? []
      : (employeesBySchool[activeSchool.id] ?? []);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={handleSelectModuleSafe}
        schools={state.schools}
        activeSchool={activeSchool}
        onSelectSchool={handleSelectSchool}
        onQuickConfigureSchool={handleQuickConfigureSchool}
        onOpenMySchoolSettings={() => setIsMySchoolModalOpen(true)}
        onOpenWelcomePanel={handleOpenWelcomePanel}
        onRequestLoadDemo={() => setIsDemoDialogOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        authUser={authUser}
        onLogout={handleLogout}
        branding={globalConfig.branding}
        isForeignSupportMode={isForeignSupportMode}
        cloudSyncStatus={cloudSyncStatus}
        lastSyncedAt={lastSyncedAt}
        cloudSyncError={cloudSyncError}
        onManualCloudSync={() => void handleManualCloudSync()}
        activeNovedadBanner={activeNovedadBanner}
        onDismissNovedadBanner={handleDismissNovedadBanner}
        counts={{
          schools: state.schools.length,
          globalSchools: globalSchoolsCount,
          employees: activeSchoolEmployees.length,
          ingredients: activeIngredients.length,
          recipes: activeRecipes.length,
          activeRules: activeRulesCount,
          managedUsers: globalConfig.users.length,
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Banner temporal de novedades (48h) en móvil/tablet encima de la cabecera */}
        {activeNovedadBanner && (
          <div
            data-testid="mobile-novedad-banner"
            role="status"
            className="no-print flex items-start gap-2 border-b border-emerald-200/80 bg-emerald-50/90 px-4 py-2 text-xs leading-snug text-emerald-950 lg:hidden"
          >
            <Megaphone
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <span className="font-semibold text-emerald-900">
                {activeNovedadBanner.titulo ? `${activeNovedadBanner.titulo}: ` : 'Novedad: '}
              </span>
              <span className="text-emerald-950/90">
                {activeNovedadBanner.texto}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleDismissNovedadBanner(activeNovedadBanner.id)}
              aria-label="Cerrar aviso de novedad"
              className="shrink-0 rounded p-0.5 text-emerald-800/70 transition-colors hover:bg-emerald-100 hover:text-emerald-950"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
        {/* Banner fijo superior de Modo Soporte Remoto */}
        {supportSession && (
          <div
            data-testid="support-mode-banner"
            role="status"
            className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-amber-400 bg-amber-100 px-4 py-2.5 text-xs text-amber-950 lg:px-8"
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <LifeBuoy
                className="h-4 w-4 text-amber-900 shrink-0"
                aria-hidden="true"
              />
              <span className="font-bold">
                Modo soporte remoto:{' '}
                {[
                  supportSession.targetUserEmail,
                  activeSchool?.name ||
                    supportSession.targetSchoolName ||
                    supportSession.targetUserName,
                ]
                  .filter(Boolean)
                  .join(' / ')}
              </span>
              {isForeignSupportMode && (
                <span className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-900">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  RGPD: Empleados bloqueado
                </span>
              )}
            </div>
            <button
              type="button"
              data-testid="exit-support-mode-btn"
              onClick={() => void handleExitSupportMode()}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-900 whitespace-nowrap shrink-0"
            >
              Volver a mi cuenta
            </button>
          </div>
        )}

        {/* Cabecera contextual superior */}
        <header
          className={`no-print sticky ${supportSession ? 'top-[45px]' : 'top-0'} z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs lg:px-8`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú lateral"
              className="lg:hidden rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0 truncate">
              <span
                className="font-display font-bold shrink-0"
                style={{ color: globalConfig.branding.accentColor }}
              >
                {globalConfig.branding.platformName}
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-emerald-900 truncate">
                {activeModule === 'admin'
                  ? 'Gestión Global'
                  : activeSchool
                    ? activeSchool.name
                    : 'Espacio inicial'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="truncate font-medium text-slate-700">
                {MODULE_TITLES[activeModule]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
            {!isAdmin && (
              <button
                type="button"
                data-testid="header-my-school-settings-btn"
                onClick={() => setIsMySchoolModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-700/50 hover:bg-emerald-50/50 hover:text-emerald-950 whitespace-nowrap"
              >
                <Settings className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>Ajustes de mi centro</span>
              </button>
            )}
            <span className="hidden sm:inline whitespace-nowrap">
              {isAdmin ? 'Superadmin:' : 'Sesión:'}{' '}
              <strong className="font-medium text-slate-800">
                {authUser.fullName}
              </strong>{' '}
              <span className="text-slate-400">({authUser.email})</span>
            </span>
          </div>
        </header>

        {/* Banner global de aviso o mantenimiento configurado por el administrador */}
        {showGlobalBanner && (
          <div
            data-testid="global-announcement-banner"
            role="status"
            className={`no-print flex items-center gap-2.5 border-b px-4 py-2.5 text-xs lg:px-8 ${
              globalConfig.branding.announcementTone === 'maintenance'
                ? 'border-red-200 bg-red-50 text-red-900'
                : globalConfig.branding.announcementTone === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-sky-200 bg-sky-50 text-sky-950'
            }`}
          >
            {globalConfig.branding.announcementTone === 'maintenance' ? (
              <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : globalConfig.branding.announcementTone === 'warning' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="font-medium">
              {globalConfig.branding.announcementMessage}
            </span>
          </div>
        )}

        {/* Contenido principal */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {activeModule === 'planner' && (
            <div className="space-y-6">
              {showOnboardingCard && onboardingElement}
              {activeSchool && (
                <PlannerView
                  key={activeSchool.id}
                  school={activeSchool}
                  menusByDate={activeSchool.menusByDate}
                  holidaysByDate={effectiveHolidaysByDate}
                  recipes={activeRecipes}
                  ingredients={activeIngredients}
                  rules={activeSchool.rules}
                  diners={activeSchool.diners}
                  viewYear={viewYear}
                  viewMonth={viewMonth}
                  selectedMondayKey={selectedMondayKey}
                  onChangeMonth={handleChangeMonth}
                  onSelectMondayKey={setSelectedMondayKey}
                  onUpdateDateSlot={handleUpdateDateSlot}
                  onSetHoliday={handleSetHoliday}
                  onRemoveHoliday={handleRemoveHoliday}
                  onGenerateWeek={handleGenerateWeek}
                  onClearWeek={handleClearWeek}
                  onGoToSchoolsTemplate={handleGoToSchoolsTemplate}
                  onSaveSchoolRecipients={handleSaveSchoolRecipients}
                  onLogMenuExport={handleLogMenuExport}
                  onImportMenuPayload={handleImportPlannerMenu}
                />
              )}
            </div>
          )}

          {activeModule === 'schools' && isAdmin && (
            <SchoolsView
              schools={state.schools}
              activeSchoolId={activeSchool?.id ?? null}
              recipes={activeRecipes}
              ingredients={activeIngredients}
              autoOpenModalSignal={schoolModalSignal}
              openEditActiveSchoolSignal={editActiveSchoolSignal}
              currentAuthUser={authUser}
              supportSession={supportSession}
              onSelectSchool={handleSelectSchool}
              onEnterRemoteCloudRow={(row) => void handleEnterRemoteCloudRow(row)}
              onExitSupportMode={() => void handleExitSupportMode()}
              onCloudDirectoryCountChange={setRemoteDirectoryCount}
              onSaveSchool={handleSaveSchool}
              onDeleteSchool={handleDeleteSchool}
              onCloneCatalogForSchool={handleCloneCatalogForSchool}
              onRevertCatalogToShared={handleRevertCatalogToShared}
            />
          )}

          {activeModule === 'employees' &&
            (isForeignSupportMode ? (
              <section
                data-testid="rgpd-employees-blocked-card"
                role="alert"
                className="mx-auto max-w-2xl rounded-xl border border-rose-200 bg-white p-8 text-center shadow-xs"
              >
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700">
                  <ShieldAlert className="h-6 w-6" aria-hidden="true" />
                </div>
                <h1 className="mt-4 font-display text-lg font-bold text-slate-900">
                  Acceso restringido por RGPD
                </h1>
                <p className="mt-2 text-sm text-slate-700">
                  {RGPD_EMPLOYEES_BLOCKED_MESSAGE}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  En Modo Soporte Remoto, los datos de personal de cocina y comedor (nombres, DNI, teléfonos, faltas, citas médicas y justificantes) se omiten por completo y permanecen intactos en la cuenta del titular.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveModule('planner')}
                    className="rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    Volver al Planificador de menús
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExitSupportMode()}
                    className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Volver a mi cuenta
                  </button>
                </div>
              </section>
            ) : activeSchool ? (
              <EmployeesView
                key={activeSchool.id}
                school={{ ...activeSchool, employees: activeSchoolEmployees }}
                onSaveEmployee={handleSaveEmployee}
                onDeleteEmployee={handleDeleteEmployee}
                onSaveIncident={handleSaveEmployeeIncident}
                onDeleteIncident={handleDeleteEmployeeIncident}
                onUpdateSchoolYearWorkingDays={handleUpdateSchoolYearWorkingDays}
              />
            ) : (
              onboardingElement
            ))}

          {activeModule === 'recipes' && (
            <RecipesView
              key={`${activeSchool?.id ?? 'no-school'}-${activeSchool?.usesCustomCatalog ?? false}`}
              school={activeSchool}
              recipes={activeRecipes}
              ingredients={activeIngredients}
              usedRecipeIds={usedRecipeIds}
              autoOpenBulkImportSignal={bulkImportSignal}
              allowBulkRecipeImport={allowBulkRecipeImport}
              defaultTemplateHtml={
                globalConfig.masterCatalog.defaultTechnicalSheetHtml
              }
              onSaveRecipe={handleSaveRecipe}
              onDeleteRecipe={handleDeleteRecipe}
              onBulkImportRecipes={handleBulkImportRecipes}
              onSaveTechnicalSheetTemplate={handleSaveTechnicalSheetTemplate}
            />
          )}

          {activeModule === 'ingredients' && (
            <IngredientsView
              ingredients={activeIngredients}
              usedIngredientIds={usedIngredientIds}
              onSaveIngredient={handleSaveIngredient}
              onDeleteIngredient={handleDeleteIngredient}
            />
          )}

          {activeModule === 'rules' &&
            (activeSchool ? (
              <RulesView
                key={activeSchool.id}
                schoolName={activeSchool.name}
                rules={activeSchool.rules}
                activeProfileId={inferNormativeProfileIdFromRules(
                  activeSchool.rules,
                  activeSchool.normativeProfileId
                )}
                seasonalWheel={
                  activeSchool.seasonalWheel ?? getDefaultSeasonalWheelForDate()
                }
                normativeDocuments={activeSchool.normativeDocuments ?? []}
                allowNormativePdfAI={allowNormativePdfAI}
                onUpdateRule={handleUpdateRule}
                onAddRule={handleAddRule}
                onDeleteRule={handleDeleteRule}
                onResetDefaultRules={handleResetDefaultRules}
                onApplyNormativeProfile={handleApplyNormativeProfile}
                onChangeSeasonalWheel={handleChangeSeasonalWheel}
                onApplyNormativeDocument={handleApplyNormativeDocument}
              />
            ) : (
              onboardingElement
            ))}

          {activeModule === 'procurement' &&
            (activeSchool ? (
              <ProcurementView
                school={activeSchool}
                menusByDate={activeSchool.menusByDate}
                holidaysByDate={effectiveHolidaysByDate}
                recipes={activeRecipes}
                ingredients={activeIngredients}
                rules={activeSchool.rules}
                diners={activeSchool.diners}
                viewYear={viewYear}
                viewMonth={viewMonth}
                selectedMondayKey={selectedMondayKey}
                allowDeliveryNoteAI={allowDeliveryNoteAI}
                branding={globalConfig.branding}
                onChangeMonth={handleChangeMonth}
                onSelectMondayKey={setSelectedMondayKey}
                onUpdateDiners={handleUpdateDiners}
                archivedDeliveryNotes={filterDeliveryNotesBySchool(
                  deliveryNotesArchive,
                  activeSchool.id
                )}
                onSaveDeliveryNote={handleSaveDeliveryNoteAndSync}
                onDeleteArchivedDeliveryNote={handleDeleteArchivedDeliveryNote}
              />
            ) : (
              onboardingElement
            ))}

          {activeModule === 'resources' &&
            (activeSchool ? (
              <ResourcesView
                schoolName={activeSchool.name}
                recipes={activeRecipes}
                onImportDishPack={handleImportDishPack}
                onGoToRecipes={() => handleSelectModuleSafe('recipes')}
              />
            ) : (
              onboardingElement
            ))}

          {activeModule === 'admin' && isAdmin && (
            <AdminPanelView
              authUser={authUser}
              globalConfig={globalConfig}
              novedades={novedades}
              onPublishNovedad={handlePublishNovedad}
              onDeleteNovedad={handleDeleteNovedad}
              onRefreshNovedades={handleRefreshNovedades}
              onToggleUserActive={handleToggleUserActive}
              onToggleUserRole={handleToggleUserRole}
              onResetUserPassword={handleResetUserPassword}
              onDeleteUser={handleDeleteUser}
              onAddManagedUser={handleAddManagedUser}
              onEnterSupportMode={(u, schoolId) =>
                void handleEnterSupportMode(u, schoolId)
              }
              onSaveBrandingAndFlags={handleSaveBrandingAndFlags}
              onUpdateMasterCatalog={handleUpdateMasterCatalog}
              onImportGlobalConfig={handleImportGlobalConfig}
            />
          )}
        </main>
      </div>

      {/* Modal de ajustes del centro propio para usuarios estándar */}
      <MySchoolSettingsModal
        open={isMySchoolModalOpen}
        school={activeSchool}
        onClose={() => setIsMySchoolModalOpen(false)}
        onSave={handleSaveSchool}
      />

      {/* Diálogo modal de confirmación para cargar datos de demostración en esta cuenta */}
      {isDemoDialogOpen && !isForeignSupportMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-dialog-title"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="demo-dialog-title"
              className="font-display text-base font-bold text-slate-900"
            >
              ¿Cargar datos de demostración en tu cuenta?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Se reemplazarán los datos actuales de{' '}
              <strong className="font-semibold text-slate-900">
                {authUser.email}
              </strong>{' '}
              por el centro escolar de ejemplo (CEIP Ejemplo 1), 25 ingredientes, 17 fichas técnicas y menús precargados. El resto de cuentas no se verán afectadas.
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsDemoDialogOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmLoadDemoData}
                className="rounded-md bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
              >
                Sí, cargar datos de demostración
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Notificación discreta de error de sincronización en la nube (solo visible si ocurre un error real) */}
      {cloudSyncError && (
        <div
          data-testid="cloud-sync-error-toast"
          role="alert"
          className="fixed bottom-4 right-4 z-50 flex max-w-md items-start gap-3 rounded-lg border border-rose-200 bg-white px-4 py-3 text-xs text-slate-800 shadow-lg"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-rose-800">
              Error al sincronizar con la nube:{' '}
              <span className="font-normal text-slate-700">{cloudSyncError}</span>
            </p>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRetryCloudSync()}
                disabled={retryingCloudSync}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3 w-3 ${retryingCloudSync ? 'animate-spin' : ''}`}
                />
                {retryingCloudSync ? 'Reintentando...' : 'Reintentar'}
              </button>
              <button
                type="button"
                onClick={() => setCloudSyncError(null)}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-700"
              >
                Ocultar
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCloudSyncError(null)}
            aria-label="Cerrar aviso de sincronización"
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
