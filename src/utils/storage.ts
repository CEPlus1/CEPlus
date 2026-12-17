import {
  DEFAULT_SCHOOL_ID,
  DEFAULT_SCHOOL_NAME,
  INITIAL_INGREDIENTS,
  INITIAL_RECIPES,
  INITIAL_RULES,
  createInitialState,
  createSampleMenusForCurrentWeek,
} from '../data/seedData';
import {
  AppStateData,
  ArchivedDeliveryNote,
  AuditLogEntry,
  AuthUser,
  DAYS_OF_WEEK,
  DayMenu,
  DinersByAge,
  Ingredient,
  MasterCatalogConfig,
  Recipe,
  RegulatoryRule,
  School,
  WeekMenu,
} from '../types';
import { formatUserAuditLabel } from '../services/authService';
import { saveLocalEmployeesBackup } from '../services/employeesService';
import { addDays, formatDateKey, getMondayOfWeek } from './calendarDates';
import {
  DEFAULT_SCHOOL_YEAR_WORKING_DAYS,
  normalizeEmployeesList,
} from './employeeUtils';
import { stripEmployeesFromPersistedAppState } from './rgpdPrivacy';
import {
  createDefaultSchoolCalendarConfig,
  normalizeSchoolCalendarConfig,
} from './spanishSchoolCalendar';

const STORAGE_KEY_V3 = 'ceplus_state_v3';
const LEGACY_STORAGE_KEY_V2 = 'ceplus_state_v2';
const LEGACY_STORAGE_KEY_V1 = 'comedorpro_state_v1';

interface LegacySchoolShape extends Partial<School> {
  weeks?: WeekMenu[];
}

interface LegacyStateShape {
  version?: number;
  activeSchoolId?: string;
  currentUser?: string;
  sharedIngredients?: Ingredient[];
  sharedRecipes?: Recipe[];
  schools?: LegacySchoolShape[];
  // v1 fields
  ingredients?: Ingredient[];
  recipes?: Recipe[];
  rules?: RegulatoryRule[];
  weeks?: WeekMenu[];
  diners?: DinersByAge;
  auditLogs?: Partial<AuditLogEntry>[];
}

function hasAnyDish(day?: DayMenu | null): boolean {
  return Boolean(
    day && (day.primeroId || day.segundoId || day.guarnicionId || day.postreId)
  );
}

/**
 * Convierte un array antiguo de semanas genéricas (Semana 1..4) a un diccionario
 * indexado por fecha real YYYY-MM-DD comenzando en el lunes de la semana actual.
 */
export function convertLegacyWeeksToDateMap(
  weeks: WeekMenu[] | undefined,
  referenceDate: Date = new Date()
): Record<string, DayMenu> {
  if (!Array.isArray(weeks) || weeks.length === 0) {
    return {};
  }
  const baseMonday = getMondayOfWeek(referenceDate);
  const map: Record<string, DayMenu> = {};

  weeks.forEach((week, weekIdx) => {
    if (!week || !week.days) return;
    const weekMonday = addDays(baseMonday, weekIdx * 7);
    DAYS_OF_WEEK.forEach(({ id }, dayIdx) => {
      const dayMenu = week.days[id];
      if (hasAnyDish(dayMenu)) {
        const key = formatDateKey(addDays(weekMonday, dayIdx));
        map[key] = {
          primeroId: dayMenu.primeroId ?? null,
          segundoId: dayMenu.segundoId ?? null,
          guarnicionId: dayMenu.guarnicionId ?? null,
          postreId: dayMenu.postreId ?? null,
        };
      }
    });
  });

  return map;
}

function normalizeIngredientsWithOrigin(
  list: Ingredient[] | undefined
): Ingredient[] {
  if (!Array.isArray(list) || list.length === 0) {
    return structuredClone(INITIAL_INGREDIENTS);
  }
  const seedById = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  return list.map((item) => {
    const seed = seedById.get(item.id);
    return {
      ...item,
      isLocal:
        typeof item.isLocal === 'boolean'
          ? item.isLocal
          : Boolean(seed?.isLocal),
      isOrganic:
        typeof item.isOrganic === 'boolean'
          ? item.isOrganic
          : Boolean(seed?.isOrganic),
    };
  });
}

function normalizeAuditScope(scope: unknown): AuditLogEntry['scope'] {
  if (scope === 'recipes') return 'recipes';
  if (scope === 'ingredients') return 'ingredients';
  if (scope === 'rules') return 'rules';
  if (scope === 'employees') return 'employees';
  if (scope === 'admin') return 'admin';
  return 'planner';
}

/**
 * Migra datos antiguos (v1 sin colegios o v2 con weeks[]) al formato v3
 * donde cada colegio almacena sus menús por fecha exacta YYYY-MM-DD.
 */
export function migrateLegacyState(
  raw: unknown,
  referenceDate: Date = new Date()
): AppStateData {
  if (!raw || typeof raw !== 'object') {
    return createInitialState(referenceDate);
  }

  const candidate = raw as LegacyStateShape;

  // Formato v3 o v2 (con array de colegios)
  if (Array.isArray(candidate.schools) && candidate.schools.length > 0) {
    const normalizedSchools: School[] = candidate.schools.map((s, idx) => {
      const schoolId = s.id || `school-${idx + 1}`;
      const schoolName = s.name || `Centro Escolar ${idx + 1}`;
      const costRule = (s.rules ?? []).find((r) => r.kind === 'max_average_cost');
      const maxDailyBudget =
        typeof s.maxDailyBudget === 'number' && Number.isFinite(s.maxDailyBudget)
          ? s.maxDailyBudget
          : costRule?.maxCostEuro ?? 2.5;

      const auditLogs: AuditLogEntry[] = Array.isArray(s.auditLogs)
        ? s.auditLogs.map((log, logIdx) => ({
            id: log.id || `aud-mig-${schoolId}-${logIdx}`,
            timestamp: log.timestamp || referenceDate.toISOString(),
            author: log.author || 'Laura Méndez (Nutricionista)',
            schoolId: log.schoolId || schoolId,
            schoolName: log.schoolName || schoolName,
            scope: normalizeAuditScope(log.scope),
            action: log.action || 'update',
            entityName: log.entityName || 'Registro',
            summary: log.summary || '',
            details: Array.isArray(log.details) ? log.details : undefined,
          }))
        : [];

      let menusByDate: Record<string, DayMenu> = {};
      if (s.menusByDate && typeof s.menusByDate === 'object') {
        menusByDate = s.menusByDate;
      } else if (Array.isArray(s.weeks)) {
        menusByDate = convertLegacyWeeksToDateMap(s.weeks, referenceDate);
      } else if (idx === 0) {
        menusByDate = createSampleMenusForCurrentWeek(referenceDate);
      }

      return {
        id: schoolId,
        name: schoolName,
        code: s.code ?? '',
        city: s.city ?? '',
        logoDataUrl:
          typeof s.logoDataUrl === 'string' && s.logoDataUrl.startsWith('data:image/')
            ? s.logoDataUrl
            : undefined,
        diners: s.diners ?? { infantil: 50, primaria1: 80, primaria2: 70 },
        maxDailyBudget,
        usesCustomCatalog: Boolean(s.usesCustomCatalog),
        menusByDate,
        holidaysByDate:
          s.holidaysByDate && typeof s.holidaysByDate === 'object'
            ? s.holidaysByDate
            : {},
        calendarConfig: normalizeSchoolCalendarConfig(s.calendarConfig),
        rules:
          Array.isArray(s.rules) && s.rules.length > 0
            ? s.rules
            : structuredClone(INITIAL_RULES),
        normativeProfileId:
          s.normativeProfileId === 'ecocomedores_canarias' ||
          s.normativeProfileId === 'base'
            ? s.normativeProfileId
            : undefined,
        seasonalWheel:
          s.seasonalWheel === 'frio' || s.seasonalWheel === 'calor'
            ? s.seasonalWheel
            : undefined,
        normativeDocuments: Array.isArray(s.normativeDocuments)
          ? s.normativeDocuments
          : [],
        technicalSheetTemplate:
          s.technicalSheetTemplate &&
          typeof s.technicalSheetTemplate === 'object' &&
          typeof s.technicalSheetTemplate.html === 'string' &&
          s.technicalSheetTemplate.html.trim().length > 0
            ? s.technicalSheetTemplate
            : undefined,
        menuTemplate:
          s.menuTemplate &&
          typeof s.menuTemplate === 'object' &&
          typeof s.menuTemplate.html === 'string' &&
          s.menuTemplate.html.trim().length > 0
            ? s.menuTemplate
            : undefined,
        savedRecipientEmails: Array.isArray(s.savedRecipientEmails)
          ? s.savedRecipientEmails
              .map((e) => String(e ?? '').trim().toLowerCase())
              .filter(Boolean)
          : [],
        auditLogs,
        employees: normalizeEmployeesList(s.employees),
        schoolYearWorkingDays:
          typeof s.schoolYearWorkingDays === 'number' &&
          Number.isFinite(s.schoolYearWorkingDays) &&
          s.schoolYearWorkingDays >= 1
            ? Math.round(s.schoolYearWorkingDays)
            : DEFAULT_SCHOOL_YEAR_WORKING_DAYS,
        customIngredients: s.usesCustomCatalog
          ? normalizeIngredientsWithOrigin(
              Array.isArray(s.customIngredients)
                ? s.customIngredients
                : candidate.sharedIngredients
            )
          : undefined,
        customRecipes: s.usesCustomCatalog
          ? Array.isArray(s.customRecipes)
            ? s.customRecipes
            : structuredClone(candidate.sharedRecipes ?? INITIAL_RECIPES)
          : undefined,
      };
    });

    const activeExists = normalizedSchools.some(
      (s) => s.id === candidate.activeSchoolId
    );

    return {
      version: 3,
      activeSchoolId: activeExists
        ? candidate.activeSchoolId!
        : normalizedSchools[0].id,
      currentUser: candidate.currentUser || 'Laura Méndez (Nutricionista)',
      sharedIngredients: normalizeIngredientsWithOrigin(candidate.sharedIngredients),
      sharedRecipes:
        Array.isArray(candidate.sharedRecipes) &&
        candidate.sharedRecipes.length > 0
          ? candidate.sharedRecipes
          : structuredClone(INITIAL_RECIPES),
      schools: normalizedSchools,
    };
  }

  // Migración directa desde formato v1 (sin colegios)
  if (
    Array.isArray(candidate.ingredients) &&
    Array.isArray(candidate.recipes) &&
    Array.isArray(candidate.weeks) &&
    candidate.weeks.length >= 4
  ) {
    const rules =
      Array.isArray(candidate.rules) && candidate.rules.length > 0
        ? candidate.rules
        : structuredClone(INITIAL_RULES);
    const costRule = rules.find((r) => r.kind === 'max_average_cost');

    const migratedLogs: AuditLogEntry[] = Array.isArray(candidate.auditLogs)
      ? candidate.auditLogs.map((log, idx) => ({
          id: log.id || `aud-v1-${idx}`,
          timestamp: log.timestamp || referenceDate.toISOString(),
          author: log.author || candidate.currentUser || 'Laura Méndez (Nutricionista)',
          schoolId: DEFAULT_SCHOOL_ID,
          schoolName: DEFAULT_SCHOOL_NAME,
          scope: normalizeAuditScope(log.scope),
          action: log.action || 'update',
          entityName: log.entityName || 'Registro migrado',
          summary: log.summary || '',
          details: Array.isArray(log.details) ? log.details : undefined,
        }))
      : createInitialState(referenceDate).schools[0].auditLogs;

    return {
      version: 3,
      activeSchoolId: DEFAULT_SCHOOL_ID,
      currentUser: candidate.currentUser || 'Laura Méndez (Nutricionista)',
      sharedIngredients: normalizeIngredientsWithOrigin(candidate.ingredients),
      sharedRecipes: candidate.recipes,
      schools: [
        {
          id: DEFAULT_SCHOOL_ID,
          name: DEFAULT_SCHOOL_NAME,
          code: '28001234',
          city: 'Madrid',
          diners: candidate.diners ?? {
            infantil: 50,
            primaria1: 80,
            primaria2: 70,
          },
          maxDailyBudget: costRule?.maxCostEuro ?? 2.5,
          usesCustomCatalog: false,
          menusByDate: convertLegacyWeeksToDateMap(candidate.weeks, referenceDate),
          holidaysByDate: {},
          calendarConfig: createDefaultSchoolCalendarConfig(),
          rules,
          normativeDocuments: [],
          auditLogs: migratedLogs,
        },
      ],
    };
  }

  return createInitialState(referenceDate);
}

export function loadAppState(): AppStateData {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialState();
  }
  try {
    const rawV3 = window.localStorage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      return migrateLegacyState(JSON.parse(rawV3));
    }

    const rawV2 = window.localStorage.getItem(LEGACY_STORAGE_KEY_V2);
    if (rawV2) {
      const migrated = migrateLegacyState(JSON.parse(rawV2));
      saveAppState(migrated);
      return migrated;
    }

    const rawV1 = window.localStorage.getItem(LEGACY_STORAGE_KEY_V1);
    if (rawV1) {
      const migrated = migrateLegacyState(JSON.parse(rawV1));
      saveAppState(migrated);
      return migrated;
    }

    return createInitialState();
  } catch {
    return createInitialState();
  }
}

export function saveAppState(state: AppStateData): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    const sanitized = stripEmployeesFromPersistedAppState(state);
    window.localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(sanitized));
  } catch {
    // Silenciar errores de cuota de almacenamiento
  }
}

export function resetAppState(): AppStateData {
  const fresh = createInitialState();
  saveAppState(fresh);
  return fresh;
}

/**
 * Devuelve la clave de almacenamiento completamente aislada para un usuario dado:
 * `ceplus_db_<userId>` (sanitizada para evitar colisiones o caracteres no válidos).
 */
export function getUserDatabaseKey(userId: string): string {
  const safeId = String(userId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return `ceplus_db_${safeId || 'default'}`;
}

/**
 * Crea una base de datos completamente vacía y aislada para un usuario recién registrado:
 * - Sin ingredientes, sin recetas, sin menús, sin pedidos ni albaranes de ejemplo.
 * - Si indicó el nombre de su primer colegio en el registro, lo crea vacío con las
 *   reglas básicas del Motor Normativo listas para personalizar o importar desde PDF.
 * - Si no indicó colegio, arranca con 0 colegios listo para el asistente de bienvenida.
 */
export function createEmptyUserState(
  user: Pick<AuthUser, 'fullName' | 'email' | 'initialSchoolName'>,
  referenceDate: Date = new Date(),
  masterCatalog?: Pick<MasterCatalogConfig, 'rules'>
): AppStateData {
  const userLabel = formatUserAuditLabel(user);
  const trimmedSchool = user.initialSchoolName?.trim();
  const baseRules =
    masterCatalog?.rules && masterCatalog.rules.length > 0
      ? structuredClone(masterCatalog.rules)
      : structuredClone(INITIAL_RULES);

  if (trimmedSchool) {
    const schoolId = `school-user-${referenceDate.getTime()}`;
    return {
      version: 3,
      activeSchoolId: schoolId,
      currentUser: userLabel,
      sharedIngredients: [],
      sharedRecipes: [],
      schools: [
        {
          id: schoolId,
          name: trimmedSchool,
          code: '',
          city: '',
          diners: {
            infantil: 0,
            primaria1: 0,
            primaria2: 0,
          },
          maxDailyBudget: 2.5,
          usesCustomCatalog: false,
          menusByDate: {},
          holidaysByDate: {},
          calendarConfig: createDefaultSchoolCalendarConfig(),
          rules: baseRules,
          normativeDocuments: [],
          schoolYearWorkingDays: DEFAULT_SCHOOL_YEAR_WORKING_DAYS,
          auditLogs: [],
        },
      ],
      deliveryNotesArchive: [],
    };
  }

  return {
    version: 3,
    activeSchoolId: '',
    currentUser: userLabel,
    sharedIngredients: [],
    sharedRecipes: [],
    schools: [],
    deliveryNotesArchive: [],
  };
}

/**
 * Normaliza un estado guardado por usuario preservando arrays vacíos (0 colegios,
 * 0 recetas o 0 ingredientes) sin reinyectar nunca datos de demostración.
 */
export function normalizeIsolatedUserState(
  raw: unknown,
  user: Pick<AuthUser, 'fullName' | 'email' | 'initialSchoolName'>
): AppStateData {
  if (!raw || typeof raw !== 'object') {
    return createEmptyUserState(user);
  }
  const candidate = raw as Partial<AppStateData>;
  const rawSchools = Array.isArray(candidate.schools) ? candidate.schools : [];

  const normalizedSchools: School[] = rawSchools.map((s, idx) => ({
    id: s.id || `school-${idx + 1}`,
    name: s.name || `Centro Escolar ${idx + 1}`,
    code: s.code ?? '',
    city: s.city ?? '',
    logoDataUrl:
      typeof s.logoDataUrl === 'string' && s.logoDataUrl.startsWith('data:image/')
        ? s.logoDataUrl
        : undefined,
    diners: s.diners ?? { infantil: 0, primaria1: 0, primaria2: 0 },
    maxDailyBudget:
      typeof s.maxDailyBudget === 'number' && Number.isFinite(s.maxDailyBudget)
        ? s.maxDailyBudget
        : 2.5,
    usesCustomCatalog: Boolean(s.usesCustomCatalog),
    menusByDate:
      s.menusByDate && typeof s.menusByDate === 'object' ? s.menusByDate : {},
    holidaysByDate:
      s.holidaysByDate && typeof s.holidaysByDate === 'object'
        ? s.holidaysByDate
        : {},
    calendarConfig: normalizeSchoolCalendarConfig(s.calendarConfig),
    rules:
      Array.isArray(s.rules) && s.rules.length > 0
        ? s.rules
        : structuredClone(INITIAL_RULES),
    normativeProfileId:
      s.normativeProfileId === 'ecocomedores_canarias' ||
      s.normativeProfileId === 'base'
        ? s.normativeProfileId
        : undefined,
    seasonalWheel:
      s.seasonalWheel === 'frio' || s.seasonalWheel === 'calor'
        ? s.seasonalWheel
        : undefined,
    normativeDocuments: Array.isArray(s.normativeDocuments)
      ? s.normativeDocuments
      : [],
    technicalSheetTemplate:
      s.technicalSheetTemplate &&
      typeof s.technicalSheetTemplate === 'object' &&
      typeof s.technicalSheetTemplate.html === 'string' &&
      s.technicalSheetTemplate.html.trim().length > 0
        ? s.technicalSheetTemplate
        : undefined,
    menuTemplate:
      s.menuTemplate &&
      typeof s.menuTemplate === 'object' &&
      typeof s.menuTemplate.html === 'string' &&
      s.menuTemplate.html.trim().length > 0
        ? s.menuTemplate
        : undefined,
    savedRecipientEmails: Array.isArray(s.savedRecipientEmails)
      ? s.savedRecipientEmails
          .map((e) => String(e ?? '').trim().toLowerCase())
          .filter(Boolean)
      : [],
    auditLogs: Array.isArray(s.auditLogs) ? s.auditLogs : [],
    employees: normalizeEmployeesList(s.employees),
    schoolYearWorkingDays:
      typeof s.schoolYearWorkingDays === 'number' &&
      Number.isFinite(s.schoolYearWorkingDays) &&
      s.schoolYearWorkingDays >= 1
        ? Math.round(s.schoolYearWorkingDays)
        : DEFAULT_SCHOOL_YEAR_WORKING_DAYS,
    customIngredients: s.usesCustomCatalog
      ? Array.isArray(s.customIngredients)
        ? s.customIngredients
        : []
      : undefined,
    customRecipes: s.usesCustomCatalog
      ? Array.isArray(s.customRecipes)
        ? s.customRecipes
        : []
      : undefined,
  }));

  const activeExists = normalizedSchools.some(
    (s) => s.id === candidate.activeSchoolId
  );

  const normalizedDeliveryNotes: ArchivedDeliveryNote[] | undefined = Array.isArray(
    candidate.deliveryNotesArchive
  )
    ? candidate.deliveryNotesArchive.filter(
        (entry): entry is ArchivedDeliveryNote =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof entry.id === 'string' &&
          typeof entry.schoolId === 'string' &&
          Array.isArray(entry.items)
      )
    : undefined;

  return {
    version: 3,
    activeSchoolId: activeExists
      ? candidate.activeSchoolId!
      : normalizedSchools[0]?.id ?? '',
    currentUser: formatUserAuditLabel(user),
    sharedIngredients: Array.isArray(candidate.sharedIngredients)
      ? candidate.sharedIngredients
      : [],
    sharedRecipes: Array.isArray(candidate.sharedRecipes)
      ? candidate.sharedRecipes
      : [],
    schools: normalizedSchools,
    ...(normalizedDeliveryNotes !== undefined
      ? { deliveryNotesArchive: normalizedDeliveryNotes }
      : {}),
  };
}

/** Determina si la cuenta del usuario está en blanco para mostrar el asistente de bienvenida. */
export function isWorkspaceEmpty(state: AppStateData): boolean {
  if ((state.deliveryNotesArchive?.length ?? 0) > 0) return false;
  if (state.schools.length === 0) return true;
  const hasSharedData =
    state.sharedIngredients.length > 0 || state.sharedRecipes.length > 0;
  if (hasSharedData) return false;

  const hasAnySchoolContent = state.schools.some((school) => {
    const hasMenus = Object.keys(school.menusByDate ?? {}).length > 0;
    const hasCustom =
      (school.customIngredients?.length ?? 0) > 0 ||
      (school.customRecipes?.length ?? 0) > 0;
    const hasDocs = (school.normativeDocuments?.length ?? 0) > 0;
    return hasMenus || hasCustom || hasDocs;
  });
  return !hasAnySchoolContent;
}

/** Comprueba si existe caché local guardada para este usuario. */
export function hasLocalUserAppState(
  userId: string,
  storageOverride?: Pick<Storage, 'getItem'>
): boolean {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);
  if (!storage || !userId) return false;
  try {
    return storage.getItem(getUserDatabaseKey(userId)) !== null;
  } catch {
    return false;
  }
}

/**
 * Carga la caché local de respaldo de un usuario (`ceplus_db_<userId>`).
 * Si no existe aún en caché local, inicializa una base de datos completamente vacía.
 */
export function loadUserAppState(
  user: AuthUser,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>
): AppStateData {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);
  const dbKey = getUserDatabaseKey(user.id);

  if (!storage) {
    return createEmptyUserState(user);
  }

  try {
    const rawUserDb = storage.getItem(dbKey);
    if (rawUserDb) {
      return normalizeIsolatedUserState(JSON.parse(rawUserDb), user);
    }

    const emptyState = createEmptyUserState(user);
    saveUserAppState(user.id, emptyState, storage);
    return emptyState;
  } catch {
    return createEmptyUserState(user);
  }
}

export function saveUserAppState(
  userId: string,
  state: AppStateData,
  storageOverride?: Pick<Storage, 'setItem'>
): void {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);
  if (!storage || !userId) return;
  try {
    // RGPD: nunca serializar fichas de Empleados dentro del JSON general de colegios (`ceplus_db_*`)
    const sanitized = stripEmployeesFromPersistedAppState(state);
    storage.setItem(getUserDatabaseKey(userId), JSON.stringify(sanitized));
  } catch {
    // Silenciar errores de cuota
  }
}

export function loadDemoDataForUser(
  user: AuthUser,
  masterCatalog?: MasterCatalogConfig,
  storageOverride?: Pick<Storage, 'setItem'>
): AppStateData {
  const base = createInitialState();
  const baseIngredients =
    masterCatalog && masterCatalog.ingredients.length > 0
      ? structuredClone(masterCatalog.ingredients)
      : base.sharedIngredients;
  const baseRecipes =
    masterCatalog && masterCatalog.recipes.length > 0
      ? structuredClone(masterCatalog.recipes)
      : base.sharedRecipes;
  const baseRules =
    masterCatalog && masterCatalog.rules.length > 0
      ? structuredClone(masterCatalog.rules)
      : INITIAL_RULES;

  const demoState: AppStateData = {
    ...base,
    sharedIngredients: baseIngredients,
    sharedRecipes: baseRecipes,
    schools: base.schools.map((school) => ({
      ...school,
      rules: structuredClone(baseRules),
    })),
    currentUser: formatUserAuditLabel(user),
  };

  // Guardar los empleados de demostración exclusivamente en su respaldo aislado (`ceplus_empleados_*`)
  const demoEmployeesBySchool: Record<string, NonNullable<School['employees']>> = {};
  for (const school of demoState.schools) {
    const normalizedEmps = normalizeEmployeesList(school.employees);
    if (normalizedEmps.length > 0) {
      demoEmployeesBySchool[school.id] = normalizedEmps;
    }
  }
  saveLocalEmployeesBackup(user.id, demoEmployeesBySchool, storageOverride);

  // El JSON general de colegios se guarda siempre SIN empleados
  saveUserAppState(user.id, demoState, storageOverride);
  return demoState;
}
