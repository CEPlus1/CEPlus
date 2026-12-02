import { AlertTriangle, Info, LifeBuoy, Menu, Wrench } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AdminPanelView } from './components/AdminPanelView';
import { AuditLogView } from './components/AuditLogView';
import { AuthScreen } from './components/AuthScreen';
import { EmployeesView } from './components/EmployeesView';
import { IngredientsView } from './components/IngredientsView';
import { OnboardingWelcomeCard } from './components/OnboardingWelcomeCard';
import { PlannerView } from './components/PlannerView';
import { ProcurementView } from './components/ProcurementView';
import { RecipesView } from './components/RecipesView';
import { RulesView } from './components/RulesView';
import { SchoolsView } from './components/SchoolsView';
import { Sidebar } from './components/Sidebar';
import { INITIAL_RULES } from './data/seedData';
import {
  authService,
  formatUserAuditLabel,
  normalizeEmail,
} from './services/authService';
import {
  CLOUD_SYNC_DEBOUNCE_MS,
  createDebouncedCloudSaver,
  loadCloudUserAppState,
} from './services/cloudStorageService';
import {
  extractSchoolSummaries,
  loadGlobalConfig,
  loadLocalGlobalConfig,
  loadTargetUserWorkspaceLocal,
  saveGlobalConfig,
  syncUserIntoGlobalConfig,
} from './services/globalConfigService';
import {
  AppStateData,
  AuthUser,
  DayMenu,
  DayOfWeek,
  DinersByAge,
  Employee,
  EmployeeIncident,
  GlobalAppConfig,
  GlobalBrandingConfig,
  GlobalFeatureFlags,
  HolidayEntry,
  Ingredient,
  IngredientPriceUpdate,
  ManagedUserRecord,
  MasterCatalogConfig,
  ModuleId,
  NormativeDocumentRecord,
  NormativeHygieneGuideline,
  Recipe,
  RegulatoryRule,
  School,
  SchoolMenuTemplate,
  SupportSessionState,
  TechnicalSheetTemplate,
  UserRole,
} from './types';
import {
  appendAuditLog,
  buildRecipeAuditPayload,
  createAuditEntry,
} from './utils/audit';
import {
  CalendarWeekInfo,
  formatDateKey,
  getMondayOfWeek,
  getMonthSchoolWeeks,
} from './utils/calendarDates';
import { formatEuro } from './utils/calculations';
import {
  ReviewableNormativeRule,
  formatRuleTargetSummary,
  mergeApprovedNormativeRules,
} from './utils/normativeAnalysis';
import { generateViableWeekMenu } from './utils/ruleEngine';
import {
  createEmptyUserState,
  getUserDatabaseKey,
  isWorkspaceEmpty,
  loadDemoDataForUser,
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
  audit: 'Registro de cambios',
  admin: 'Panel de Administración',
};

const SLOT_LABELS: Record<keyof DayMenu, string> = {
  primeroId: 'Primer plato',
  segundoId: 'Segundo plato',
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
  const [loadingCloudData, setLoadingCloudData] = useState<boolean>(false);
  const [activeModule, setActiveModule] = useState<ModuleId>('planner');
  const [supportSession, setSupportSession] =
    useState<SupportSessionState | null>(null);

  // Sincronización inicial automática con el mes, año y semana actuales del dispositivo
  const [viewYear, setViewYear] = useState<number>(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date().getMonth());
  const [selectedMondayKey, setSelectedMondayKey] = useState<string>(() =>
    formatDateKey(getMondayOfWeek(new Date()))
  );

  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [generatorSeed, setGeneratorSeed] = useState<number>(0);
  const [isDemoDialogOpen, setIsDemoDialogOpen] = useState<boolean>(false);
  const [schoolModalSignal, setSchoolModalSignal] = useState<number>(0);
  const [editActiveSchoolSignal, setEditActiveSchoolSignal] = useState<number>(0);
  const [bulkImportSignal, setBulkImportSignal] = useState<number>(0);

  // Sincronizador en la nube con debounce de 1 segundo + caché local inmediata
  const cloudSaverRef = useRef(createDebouncedCloudSaver(CLOUD_SYNC_DEBOUNCE_MS));
  const hydratedUserIdRef = useRef<string | null>(null);
  const skipNextSyncRef = useRef<boolean>(false);
  const adminOwnStateRef = useRef<AppStateData | null>(null);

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
      hydratedUserIdRef.current = user.id;
      skipNextSyncRef.current = true;
      setState(loaded.state);
      // Registrar o actualizar el usuario y sus centros en el directorio global
      const syncedConfig = syncUserIntoGlobalConfig(
        configForSync,
        user,
        loaded.state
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
          setSupportSession(null);
          setAuthUser(null);
          setState(null);
        }
      },
      () => globalConfigRef.current
    );

    const handlePageHide = () => {
      void cloudSaverRef.current.flush();
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('pagehide', handlePageHide);
      cloudSaverRef.current.cancel();
    };
  }, []);

  // Salvaguarda estricta de ruta: usuarios estándar nunca pueden permanecer en el módulo 'admin'
  useEffect(() => {
    if (activeModule === 'admin' && authUser?.role !== 'admin') {
      setActiveModule('planner');
    }
  }, [activeModule, authUser?.role]);

  // Persistencia automática en Supabase (`user_data`) + caché en localStorage
  // En Modo Soporte guarda los cambios directamente en la base de datos del usuario inspeccionado
  useEffect(() => {
    if (!authUser || !state) return;
    const effectiveOwnerId = supportSession?.targetUserId ?? authUser.id;
    if (hydratedUserIdRef.current !== effectiveOwnerId) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }
    cloudSaverRef.current.schedule(effectiveOwnerId, state);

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
    if (module === 'admin' && authUser?.role !== 'admin') {
      return;
    }
    setActiveModule(module);
  };

  const handleAuthenticated = (user: AuthUser) => {
    hydratedUserIdRef.current = null;
    adminOwnStateRef.current = null;
    setSupportSession(null);
    setAuthUser(user);
    setState(null);
    setActiveModule('planner');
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
    setSupportSession(null);
    await authService.logout();
    setAuthUser(null);
    setState(null);
    setActiveModule('planner');
    setMobileMenuOpen(false);
    setIsDemoDialogOpen(false);
  };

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
        if (d.postreId) set.add(d.postreId);
      }
    }
    return set;
  }, [activeSchool, state]);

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

  // Handlers de Empleados, faltas, citas médicas y justificantes (asociados al colegio activo + Audit Log)
  const handleSaveEmployee = (employee: Employee, isEdit: boolean) => {
    updateActiveSchool((school, prev) => {
      const currentList = school.employees ?? [];
      const nextList = isEdit
        ? currentList.map((e) => (e.id === employee.id ? employee : e))
        : [...currentList, employee];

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
        employees: nextList,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleDeleteEmployee = (employeeId: string) => {
    updateActiveSchool((school, prev) => {
      const currentList = school.employees ?? [];
      const target = currentList.find((e) => e.id === employeeId);
      if (!target) return school;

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
        employees: currentList.filter((e) => e.id !== employeeId),
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleSaveEmployeeIncident = (
    employeeId: string,
    incident: EmployeeIncident,
    isEdit: boolean
  ) => {
    updateActiveSchool((school, prev) => {
      const currentList = school.employees ?? [];
      const target = currentList.find((e) => e.id === employeeId);
      if (!target) return school;

      const nextList = currentList.map((emp) => {
        if (emp.id !== employeeId) return emp;
        const nextIncidents = isEdit
          ? emp.incidents.map((i) => (i.id === incident.id ? incident : i))
          : [incident, ...emp.incidents];
        return { ...emp, incidents: nextIncidents };
      });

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
        employees: nextList,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleDeleteEmployeeIncident = (
    employeeId: string,
    incidentId: string
  ) => {
    updateActiveSchool((school, prev) => {
      const currentList = school.employees ?? [];
      const target = currentList.find((e) => e.id === employeeId);
      const targetInc = target?.incidents.find((i) => i.id === incidentId);
      if (!target || !targetInc) return school;

      const nextList = currentList.map((emp) =>
        emp.id === employeeId
          ? {
              ...emp,
              incidents: emp.incidents.filter((i) => i.id !== incidentId),
            }
          : emp
      );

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
        employees: nextList,
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleUpdateSchoolYearWorkingDays = (days: number) => {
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
    infantil: number;
    primaria1: number;
    primaria2: number;
    maxDailyBudget: number;
  }) => {
    updateState((prev) => {
      if (data.id) {
        return {
          ...prev,
          schools: prev.schools.map((s) => {
            if (s.id !== data.id) return s;

            const prevTpl = s.menuTemplate;
            const nextTpl = data.menuTemplate;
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
              rules: syncCostRuleBudget(s.rules, data.maxDailyBudget),
              auditLogs: nextAuditLogs,
            };
          }),
        };
      }

      const newId = `school-${Date.now()}`;
      const creationEntry = createAuditEntry({
        author: prev.currentUser,
        schoolId: newId,
        schoolName: data.name,
        scope: 'planner',
        action: 'create',
        entityName: `Centro escolar · ${data.name}`,
        summary: `Alta de nuevo centro (${data.city} · Cód. ${data.code} · ${data.infantil + data.primaria1 + data.primaria2} comensales).`,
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
        menusByDate: {},
        holidaysByDate: {},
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

  const handleGoToSchoolsTemplate = () => {
    setActiveModule('schools');
    setEditActiveSchoolSignal((n) => n + 1);
  };

  const handleDeleteSchool = (schoolId: string) => {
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

  // Extrapolación a Costes desde Albarán Digitalizado (actualiza precios y registra en Audit Log)
  const handleApplyDeliveryNotePriceUpdates = (params: {
    supplierName: string;
    documentNumber: string;
    documentDate: string;
    updates: IngredientPriceUpdate[];
  }) => {
    updateState((prev) => {
      const currentSchool =
        prev.schools.find((s) => s.id === prev.activeSchoolId) ?? prev.schools[0];
      if (!currentSchool) return prev;

      const effectiveIngredients =
        currentSchool.usesCustomCatalog && currentSchool.customIngredients
          ? currentSchool.customIngredients
          : prev.sharedIngredients;

      const updateMap = new Map(
        params.updates.map((u) => [u.ingredientId, u])
      );
      const details: string[] = [];

      const nextIngredients = effectiveIngredients.map((ing) => {
        const upd = updateMap.get(ing.id);
        if (!upd) return ing;
        details.push(
          `${ing.name}: ${formatEuro(ing.pricePerUnit)}/${ing.unit} → ${formatEuro(upd.newPricePerUnit)}/${ing.unit} (Albarán: ${upd.deliveryProductName})`
        );
        return {
          ...ing,
          pricePerUnit: upd.newPricePerUnit,
          isEstimatedPrice: false,
        };
      });

      if (details.length === 0) return prev;

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: currentSchool.id,
        schoolName: currentSchool.name,
        scope: 'ingredients',
        action: 'update',
        entityName: `Albarán ${params.documentNumber} · ${params.supplierName}`,
        summary: `Actualización de precios en ${details.length} ingrediente${details.length === 1 ? '' : 's'} desde albarán digitalizado (${params.documentDate}).`,
        details,
      });

      return {
        ...prev,
        sharedIngredients: currentSchool.usesCustomCatalog
          ? prev.sharedIngredients
          : nextIngredients,
        schools: prev.schools.map((s) =>
          s.id === currentSchool.id
            ? {
                ...s,
                customIngredients: s.usesCustomCatalog
                  ? nextIngredients
                  : s.customIngredients,
                auditLogs: appendAuditLog(s.auditLogs, entry),
              }
            : s
        ),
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
    updateState((prev) => {
      const currentSchool =
        prev.schools.find((s) => s.id === prev.activeSchoolId) ?? prev.schools[0];
      const usesCustom = Boolean(currentSchool?.usesCustomCatalog);
      const effectiveRecipes =
        usesCustom && currentSchool?.customRecipes
          ? currentSchool.customRecipes
          : prev.sharedRecipes;

      const target = effectiveRecipes.find((r) => r.id === id);
      if (!target) return prev;
      const nextRecipes = effectiveRecipes.filter((r) => r.id !== id);

      const nextSchools = currentSchool
        ? prev.schools.map((s) => {
            if (s.id !== currentSchool.id) return s;
            const entry = createAuditEntry({
              author: prev.currentUser,
              schoolId: currentSchool.id,
              schoolName: currentSchool.name,
              scope: 'recipes',
              action: 'delete',
              entityName: target.name,
              summary: `Ficha técnica eliminada (${target.course} · ${target.mainGroup})`,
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
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'recipes',
        action: 'update',
        entityName: template ? template.name : 'Plantilla estándar CEPlus',
        summary: template
          ? `Plantilla personalizada de ficha técnica guardada para ${school.name}${template.sourceFileName ? ` (modelo: ${template.sourceFileName})` : ''}.`
          : `Plantilla de ficha técnica restaurada al formato estándar de CEPlus para ${school.name}.`,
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
    updateActiveSchool((school) => ({
      ...school,
      maxDailyBudget:
        rule.kind === 'max_average_cost' && rule.maxCostEuro !== undefined
          ? rule.maxCostEuro
          : school.maxDailyBudget,
      rules: school.rules.map((r) => (r.id === rule.id ? rule : r)),
    }));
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

  // Handlers de Planificador por fecha real YYYY-MM-DD + Días Festivos por colegio
  const handleUpdateDateSlot = (
    dateKey: string,
    slot: keyof DayMenu,
    recipeId: string | null,
    dayFullLabel: string
  ) => {
    updateActiveSchool((school, prev) => {
      const currentDay: DayMenu = school.menusByDate[dateKey] ?? {
        primeroId: null,
        segundoId: null,
        postreId: null,
      };
      const prevRecipeId = currentDay[slot];
      if (prevRecipeId === recipeId) return school;

      const effectiveRecipes =
        school.usesCustomCatalog && school.customRecipes
          ? school.customRecipes
          : prev.sharedRecipes;
      const recipesMap = new Map(effectiveRecipes.map((r) => [r.id, r.name]));
      const prevName = prevRecipeId
        ? recipesMap.get(prevRecipeId) ?? 'Sin asignar'
        : 'Sin asignar';
      const nextName = recipeId
        ? recipesMap.get(recipeId) ?? 'Sin asignar'
        : 'Sin asignar';

      const nextDay: DayMenu = {
        ...currentDay,
        [slot]: recipeId,
      };

      const nextMenusByDate = { ...school.menusByDate };
      if (!nextDay.primeroId && !nextDay.segundoId && !nextDay.postreId) {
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
          school.menusByDate[dateKey]?.postreId
      );

      const nextMenusByDate = { ...school.menusByDate };
      // Al marcar festivo se elimina automáticamente el menú de esa fecha
      delete nextMenusByDate[dateKey];

      const nextHolidaysByDate = {
        ...(school.holidaysByDate ?? {}),
        [dateKey]: holidayEntry,
      };

      const label = holidayEntry.type === 'festivo' ? 'FESTIVO' : 'NO LECTIVO';
      const details: string[] = [];
      if (holidayEntry.reason) {
        details.push(`Motivo: ${holidayEntry.reason}`);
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
        auditLogs: appendAuditLog(school.auditLogs, entry),
      };
    });
  };

  const handleRemoveHoliday = (dateKey: string, dayFullLabel: string) => {
    updateActiveSchool((school, prev) => {
      if (!school.holidaysByDate?.[dateKey]) return school;
      const nextHolidaysByDate = { ...school.holidaysByDate };
      delete nextHolidaysByDate[dateKey];

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'planner',
        action: 'update',
        entityName: `${dayFullLabel} (${dateKey})`,
        summary: 'Festivo retirado (día restaurado como lectivo)',
      });

      return {
        ...school,
        holidaysByDate: nextHolidaysByDate,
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

      const holidayDays: Partial<Record<DayOfWeek, HolidayEntry>> = {};
      for (const dayInfo of weekInfo.days) {
        const h = school.holidaysByDate?.[dayInfo.dateKey];
        if (h) holidayDays[dayInfo.dayOfWeek] = h;
      }

      const result = generateViableWeekMenu(
        0,
        weekInfo.rangeLabel,
        effectiveRecipes,
        effectiveIngredients,
        school.rules,
        school.diners,
        nextSeed,
        holidayDays
      );

      const nextMenusByDate = { ...school.menusByDate };
      const recipesMap = new Map(effectiveRecipes.map((r) => [r.id, r.name]));

      const details = weekInfo.days.map((dayInfo) => {
        if (holidayDays[dayInfo.dayOfWeek]) {
          delete nextMenusByDate[dayInfo.dateKey];
          return `${dayInfo.shortDateLabel}: ${holidayDays[dayInfo.dayOfWeek]?.type === 'festivo' ? 'FESTIVO' : 'NO LECTIVO'}`;
        }
        const d = result.week.days[dayInfo.dayOfWeek];
        nextMenusByDate[dayInfo.dateKey] = { ...d };
        return `${dayInfo.shortDateLabel}: ${recipesMap.get(d.primeroId ?? '') ?? '—'} / ${recipesMap.get(d.segundoId ?? '') ?? '—'} / ${recipesMap.get(d.postreId ?? '') ?? '—'}`;
      });

      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: school.id,
        schoolName: school.name,
        scope: 'planner',
        action: 'generate',
        entityName: `${weekInfo.rangeLabel} · Generación automática`,
        summary: result.compliant
          ? 'Combinación semanal viable generada cumpliendo todas las reglas activas.'
          : 'Combinación semanal generada con la mejor aproximación disponible.',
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

  const handleClearAuditLogs = () => {
    updateActiveSchool((school) => ({ ...school, auditLogs: [] }));
  };

  const handleQuickConfigureSchool = () => {
    setActiveModule('schools');
    setSchoolModalSignal((prev) => prev + 1);
  };

  const handleQuickImportDishesAI = () => {
    setActiveModule('recipes');
    setBulkImportSignal((prev) => prev + 1);
  };

  const handleQuickImportNormativePDF = () => {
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
    setState(demoState);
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
    await cloudSaverRef.current.flush();

    if (!supportSession && state) {
      adminOwnStateRef.current = state;
    }

    const targetWorkspace = loadTargetUserWorkspaceLocal(targetUser);
    const chosenSchoolId =
      schoolId && targetWorkspace.schools.some((s) => s.id === schoolId)
        ? schoolId
        : targetWorkspace.activeSchoolId ||
          targetWorkspace.schools[0]?.id ||
          '';

    const hydratedTarget: AppStateData = {
      ...targetWorkspace,
      activeSchoolId: chosenSchoolId,
    };

    hydratedUserIdRef.current = targetUser.id;
    skipNextSyncRef.current = true;
    setSupportSession({
      targetUserId: targetUser.id,
      targetUserName: targetUser.fullName,
      targetUserEmail: targetUser.email,
      targetSchoolId: chosenSchoolId,
    });
    setState(hydratedTarget);
    setActiveModule('planner');

    persistGlobalConfig(globalConfigRef.current, {
      action: 'update',
      entityName: `Modo Soporte · ${targetUser.email}`,
      summary: `Superadministrador entró en modo soporte técnico en la cuenta de ${targetUser.fullName}.`,
    });
  };

  const handleExitSupportMode = async () => {
    if (!authUser || !supportSession) return;
    await cloudSaverRef.current.flush();

    const exitedEmail = supportSession.targetUserEmail;
    const restoredAdminState = adminOwnStateRef.current;
    adminOwnStateRef.current = null;
    setSupportSession(null);

    if (restoredAdminState) {
      hydratedUserIdRef.current = authUser.id;
      skipNextSyncRef.current = true;
      setState(restoredAdminState);
    } else {
      await hydrateUserWorkspace(authUser, globalConfigRef.current);
    }

    setActiveModule('admin');

    persistGlobalConfig(globalConfigRef.current, {
      action: 'update',
      entityName: `Fin Modo Soporte · ${exitedEmail}`,
      summary: `Superadministrador cerró la sesión de soporte técnico de ${exitedEmail} y volvió a su panel.`,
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
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const isAdmin = authUser.role === 'admin';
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

  const showOnboardingCard = isWorkspaceEmpty(state);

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
      onRequestLoadDemo={() => setIsDemoDialogOpen(true)}
    />
  );

  const showGlobalBanner =
    globalConfig.branding.announcementEnabled &&
    globalConfig.branding.announcementMessage.trim().length > 0;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={handleSelectModuleSafe}
        schools={state.schools}
        activeSchool={activeSchool}
        onSelectSchool={handleSelectSchool}
        onQuickConfigureSchool={handleQuickConfigureSchool}
        onRequestLoadDemo={() => setIsDemoDialogOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        authUser={authUser}
        onLogout={handleLogout}
        branding={globalConfig.branding}
        counts={{
          schools: state.schools.length,
          employees: activeSchool?.employees?.length ?? 0,
          ingredients: activeIngredients.length,
          recipes: activeRecipes.length,
          activeRules: activeRulesCount,
          auditLogs: activeSchool?.auditLogs.length ?? 0,
          managedUsers: globalConfig.users.length,
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Banner fijo superior de Modo Soporte Técnico */}
        {supportSession && (
          <div
            data-testid="support-mode-banner"
            role="status"
            className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-amber-400 bg-amber-100 px-4 py-2.5 text-xs text-amber-950 lg:px-8"
          >
            <div className="flex items-center gap-2 min-w-0">
              <LifeBuoy
                className="h-4 w-4 text-amber-900 shrink-0"
                aria-hidden="true"
              />
              <span className="font-semibold">Modo Soporte Técnico activo:</span>
              <span className="truncate">
                Inspeccionando el espacio de{' '}
                <strong>{supportSession.targetUserName}</strong> (
                {supportSession.targetUserEmail}). Los cambios se guardarán en su centro.
              </span>
            </div>
            <button
              type="button"
              data-testid="exit-support-mode-btn"
              onClick={() => void handleExitSupportMode()}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-900 whitespace-nowrap shrink-0"
            >
              Salir del modo soporte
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

          <div className="flex items-center gap-4 text-xs text-slate-500 shrink-0">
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
                  holidaysByDate={activeSchool.holidaysByDate ?? {}}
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
                />
              )}
            </div>
          )}

          {activeModule === 'schools' && (
            <SchoolsView
              schools={state.schools}
              activeSchoolId={activeSchool?.id ?? null}
              recipes={activeRecipes}
              ingredients={activeIngredients}
              autoOpenModalSignal={schoolModalSignal}
              openEditActiveSchoolSignal={editActiveSchoolSignal}
              onSelectSchool={handleSelectSchool}
              onSaveSchool={handleSaveSchool}
              onDeleteSchool={handleDeleteSchool}
              onCloneCatalogForSchool={handleCloneCatalogForSchool}
              onRevertCatalogToShared={handleRevertCatalogToShared}
            />
          )}

          {activeModule === 'employees' &&
            (activeSchool ? (
              <EmployeesView
                key={activeSchool.id}
                school={activeSchool}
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
                normativeDocuments={activeSchool.normativeDocuments ?? []}
                allowNormativePdfAI={allowNormativePdfAI}
                onUpdateRule={handleUpdateRule}
                onAddRule={handleAddRule}
                onDeleteRule={handleDeleteRule}
                onResetDefaultRules={handleResetDefaultRules}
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
                holidaysByDate={activeSchool.holidaysByDate ?? {}}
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
                onApplyDeliveryNotePriceUpdates={
                  handleApplyDeliveryNotePriceUpdates
                }
              />
            ) : (
              onboardingElement
            ))}

          {activeModule === 'audit' &&
            (activeSchool ? (
              <AuditLogView
                schoolName={activeSchool.name}
                logs={activeSchool.auditLogs}
                onClearLogs={handleClearAuditLogs}
              />
            ) : (
              onboardingElement
            ))}

          {activeModule === 'admin' && isAdmin && (
            <AdminPanelView
              authUser={authUser}
              globalConfig={globalConfig}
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

      {/* Diálogo modal de confirmación para cargar datos de demostración en esta cuenta */}
      {isDemoDialogOpen && (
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
    </div>
  );
}
