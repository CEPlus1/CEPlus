import {
  INITIAL_INGREDIENTS,
  INITIAL_RECIPES,
  INITIAL_RULES,
} from '../data/seedData';
import {
  AnnouncementTone,
  AppStateData,
  AuditLogEntry,
  AuthUser,
  GlobalAppConfig,
  GlobalAuditRow,
  GlobalBrandingConfig,
  GlobalFeatureFlags,
  Ingredient,
  ManagedSchoolSummary,
  ManagedUserRecord,
  MasterCatalogConfig,
  Recipe,
  RegulatoryRule,
  UserRole,
} from '../types';
import {
  getUserDatabaseKey,
  normalizeIsolatedUserState,
  saveUserAppState,
} from '../utils/storage';
import {
  DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML,
  isLegacyStandardTechnicalSheetHtml,
  sanitizeTemplateHtml,
} from '../utils/technicalSheetTemplate';
import { getConfiguredAdminEmail, normalizeEmail } from './authService';
import { saveCloudUserAppState } from './cloudStorageService';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import {
  mergeProtectedOwnerEmployees,
  sanitizeGlobalConfigForExport,
  stripEmployeesForRemoteSupport,
} from '../utils/rgpdPrivacy';

/**
 * ============================================================================
 * CEPlus — Configuración Global de Administración (globalConfigService.ts)
 * ============================================================================
 * - Almacena toda la configuración global del software de forma separada a los
 *   espacios privados de cada usuario:
 *     * localStorage: clave `ceplus_global_config`
 *     * Supabase: tabla `app_config` (`id = 'global'`, columna JSONB `data`)
 * - Incluye: Branding global, Feature Flags, Catálogo Maestro y Normativas Base,
 *   directorio de usuarios/centros gestionados y Auditoría Global.
 */

export const GLOBAL_CONFIG_STORAGE_KEY = 'ceplus_global_config';
const APP_CONFIG_TABLE = 'app_config';
const GLOBAL_CONFIG_ROW_ID = 'global';

export const DEFAULT_BRANDING_CONFIG: GlobalBrandingConfig = {
  platformName: 'CEPlus',
  subtitle: 'Comedores Escolares Plus',
  primaryColor: '#064E3B',
  accentColor: '#0F2942',
  logoDataUrl: undefined,
  announcementEnabled: false,
  announcementMessage: '',
  announcementTone: 'info',
};

export const DEFAULT_FEATURE_FLAGS: GlobalFeatureFlags = {
  deliveryNoteAI: true,
  bulkRecipeImport: true,
  normativePdfAI: true,
  openRegistration: true,
};

export interface SupabaseAppConfigClientLike {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string
      ) => {
        single: () => Promise<{
          data: { id?: string; data: unknown } | null;
          error: { code?: string; message: string } | null;
        }>;
      };
    };
    upsert: (
      values: { id: string; data: GlobalAppConfig },
      options?: { onConflict?: string }
    ) => Promise<{
      error: { code?: string; message: string } | null;
    }>;
  };
}

let appConfigClientOverride: SupabaseAppConfigClientLike | null = null;

function getAppConfigClient(): SupabaseAppConfigClientLike {
  return (
    appConfigClientOverride ??
    (supabase as unknown as SupabaseAppConfigClientLike)
  );
}

function shouldUseRemoteAppConfig(): boolean {
  return appConfigClientOverride !== null || isSupabaseConfigured();
}

/** Permite inyectar un cliente simulado de Supabase `app_config` en pruebas unitarias. */
export function setSupabaseAppConfigClientForTests(
  client: SupabaseAppConfigClientLike | null
): void {
  appConfigClientOverride = client;
}

export function sanitizeHexColor(raw: unknown, fallback: string): string {
  const val = String(raw ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(val)) {
    return val.toUpperCase();
  }
  return fallback;
}

function sanitizeLogoDataUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/webp;base64,')
  ) {
    return trimmed;
  }
  return undefined;
}

function normalizeAnnouncementTone(raw: unknown): AnnouncementTone {
  if (raw === 'warning' || raw === 'maintenance') return raw;
  return 'info';
}

export function createDefaultMasterCatalog(): MasterCatalogConfig {
  return {
    ingredients: structuredClone(INITIAL_INGREDIENTS),
    recipes: structuredClone(INITIAL_RECIPES),
    rules: structuredClone(INITIAL_RULES),
    defaultTechnicalSheetHtml: DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML,
  };
}

export function createBaseAdminUserRecord(
  adminEmail: string = getConfiguredAdminEmail()
): ManagedUserRecord {
  const normalized = normalizeEmail(adminEmail) || 'pablorenzogil@gmail.com';
  return {
    id:
      normalized === 'pablorenzogil@gmail.com'
        ? 'local-admin-pablorenzogil'
        : `base-admin-${normalized.replace(/[^a-z0-9]/g, '_')}`,
    fullName:
      normalized === 'pablorenzogil@gmail.com'
        ? 'Pablo Lorenzo'
        : 'Superadministrador CEPlus',
    email: normalized,
    role: 'admin',
    active: true,
    createdAt: new Date().toISOString(),
    schools: [],
    isBaseAdmin: true,
  };
}

export function createDefaultGlobalConfig(
  adminEmail: string = getConfiguredAdminEmail()
): GlobalAppConfig {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    branding: { ...DEFAULT_BRANDING_CONFIG },
    featureFlags: { ...DEFAULT_FEATURE_FLAGS },
    masterCatalog: createDefaultMasterCatalog(),
    users: [createBaseAdminUserRecord(adminEmail)],
    adminAuditLogs: [],
  };
}

function normalizeSchoolSummaries(raw: unknown): ManagedSchoolSummary[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s) => s && typeof s === 'object')
    .map((s: Record<string, unknown>, idx) => ({
      id: String(s.id ?? `school-${idx}`),
      name: String(s.name ?? `Centro ${idx + 1}`).trim() || `Centro ${idx + 1}`,
      code: String(s.code ?? '').trim(),
      city: String(s.city ?? '').trim(),
      totalDiners: Math.max(0, Math.round(Number(s.totalDiners) || 0)),
    }));
}

function normalizeUsers(
  rawUsers: unknown,
  adminEmail: string
): ManagedUserRecord[] {
  const normalizedAdmin = normalizeEmail(adminEmail);
  const byEmail = new Map<string, ManagedUserRecord>();

  if (Array.isArray(rawUsers)) {
    for (const item of rawUsers) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const email = normalizeEmail(String(rec.email ?? ''));
      if (!email) continue;
      const isBase = email === normalizedAdmin;
      const role: UserRole = isBase
        ? 'admin'
        : rec.role === 'admin'
          ? 'admin'
          : 'user';
      const active = isBase ? true : rec.active !== false;

      byEmail.set(email, {
        id: String(rec.id ?? `usr-${email}`),
        fullName: String(rec.fullName ?? email.split('@')[0] ?? 'Usuario').trim(),
        email,
        role,
        active,
        createdAt:
          typeof rec.createdAt === 'string' && rec.createdAt
            ? rec.createdAt
            : new Date().toISOString(),
        lastLoginAt:
          typeof rec.lastLoginAt === 'string' && rec.lastLoginAt
            ? rec.lastLoginAt
            : undefined,
        schools: normalizeSchoolSummaries(rec.schools),
        passwordResetRequestedAt:
          typeof rec.passwordResetRequestedAt === 'string' &&
          rec.passwordResetRequestedAt
            ? rec.passwordResetRequestedAt
            : undefined,
        isBaseAdmin: isBase,
      });
    }
  }

  if (!byEmail.has(normalizedAdmin)) {
    byEmail.set(normalizedAdmin, createBaseAdminUserRecord(normalizedAdmin));
  }

  return Array.from(byEmail.values()).sort((a, b) => {
    if (a.isBaseAdmin && !b.isBaseAdmin) return -1;
    if (!a.isBaseAdmin && b.isBaseAdmin) return 1;
    if (a.role === 'admin' && b.role !== 'admin') return -1;
    if (a.role !== 'admin' && b.role === 'admin') return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function normalizeAuditLogs(raw: unknown): AuditLogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry) => entry && typeof entry === 'object')
    .slice(0, 500)
    .map((entry: Record<string, unknown>, idx) => ({
      id: String(entry.id ?? `adm-aud-${idx}`),
      timestamp:
        typeof entry.timestamp === 'string' && entry.timestamp
          ? entry.timestamp
          : new Date().toISOString(),
      author: String(entry.author ?? 'Superadministrador'),
      schoolId: String(entry.schoolId ?? 'global'),
      schoolName: String(entry.schoolName ?? 'Plataforma Global'),
      scope:
        entry.scope === 'planner' ||
        entry.scope === 'recipes' ||
        entry.scope === 'ingredients' ||
        entry.scope === 'rules' ||
        entry.scope === 'employees' ||
        entry.scope === 'admin'
          ? entry.scope
          : 'admin',
      action:
        entry.action === 'create' ||
        entry.action === 'update' ||
        entry.action === 'delete' ||
        entry.action === 'generate' ||
        entry.action === 'clear'
          ? entry.action
          : 'update',
      entityName: String(entry.entityName ?? 'Configuración global'),
      summary: String(entry.summary ?? ''),
      details: Array.isArray(entry.details)
        ? entry.details.map((d) => String(d))
        : undefined,
    }));
}

export function normalizeGlobalConfig(
  raw: unknown,
  adminEmail: string = getConfiguredAdminEmail()
): GlobalAppConfig {
  const defaults = createDefaultGlobalConfig(adminEmail);
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const candidate = raw as Partial<GlobalAppConfig>;
  const rawBranding = (candidate.branding ?? {}) as Partial<GlobalBrandingConfig>;
  const rawFlags = (candidate.featureFlags ?? {}) as Partial<GlobalFeatureFlags>;
  const rawCatalog = (candidate.masterCatalog ?? {}) as Partial<MasterCatalogConfig>;

  const branding: GlobalBrandingConfig = {
    platformName:
      typeof rawBranding.platformName === 'string' &&
      rawBranding.platformName.trim()
        ? rawBranding.platformName.trim().slice(0, 48)
        : DEFAULT_BRANDING_CONFIG.platformName,
    subtitle:
      typeof rawBranding.subtitle === 'string' && rawBranding.subtitle.trim()
        ? rawBranding.subtitle.trim().slice(0, 80)
        : DEFAULT_BRANDING_CONFIG.subtitle,
    primaryColor: sanitizeHexColor(
      rawBranding.primaryColor,
      DEFAULT_BRANDING_CONFIG.primaryColor
    ),
    accentColor: sanitizeHexColor(
      rawBranding.accentColor,
      DEFAULT_BRANDING_CONFIG.accentColor
    ),
    logoDataUrl: sanitizeLogoDataUrl(rawBranding.logoDataUrl),
    announcementEnabled: Boolean(rawBranding.announcementEnabled),
    announcementMessage:
      typeof rawBranding.announcementMessage === 'string'
        ? rawBranding.announcementMessage.trim().slice(0, 320)
        : '',
    announcementTone: normalizeAnnouncementTone(rawBranding.announcementTone),
  };

  const featureFlags: GlobalFeatureFlags = {
    deliveryNoteAI:
      typeof rawFlags.deliveryNoteAI === 'boolean'
        ? rawFlags.deliveryNoteAI
        : DEFAULT_FEATURE_FLAGS.deliveryNoteAI,
    bulkRecipeImport:
      typeof rawFlags.bulkRecipeImport === 'boolean'
        ? rawFlags.bulkRecipeImport
        : DEFAULT_FEATURE_FLAGS.bulkRecipeImport,
    normativePdfAI:
      typeof rawFlags.normativePdfAI === 'boolean'
        ? rawFlags.normativePdfAI
        : DEFAULT_FEATURE_FLAGS.normativePdfAI,
    openRegistration:
      typeof rawFlags.openRegistration === 'boolean'
        ? rawFlags.openRegistration
        : DEFAULT_FEATURE_FLAGS.openRegistration,
  };

  const masterIngredients: Ingredient[] = Array.isArray(rawCatalog.ingredients)
    ? rawCatalog.ingredients
    : defaults.masterCatalog.ingredients;
  const masterRecipes: Recipe[] = Array.isArray(rawCatalog.recipes)
    ? rawCatalog.recipes
    : defaults.masterCatalog.recipes;
  const masterRules: RegulatoryRule[] =
    Array.isArray(rawCatalog.rules) && rawCatalog.rules.length > 0
      ? rawCatalog.rules
      : defaults.masterCatalog.rules;
  const rawTemplateHtml =
    typeof rawCatalog.defaultTechnicalSheetHtml === 'string' &&
    rawCatalog.defaultTechnicalSheetHtml.trim().length > 20 &&
    !isLegacyStandardTechnicalSheetHtml(rawCatalog.defaultTechnicalSheetHtml)
      ? sanitizeTemplateHtml(rawCatalog.defaultTechnicalSheetHtml)
      : DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML;

  return {
    version: 1,
    updatedAt:
      typeof candidate.updatedAt === 'string' && candidate.updatedAt
        ? candidate.updatedAt
        : new Date().toISOString(),
    branding,
    featureFlags,
    masterCatalog: {
      ingredients: masterIngredients,
      recipes: masterRecipes,
      rules: masterRules,
      defaultTechnicalSheetHtml: rawTemplateHtml,
    },
    users: normalizeUsers(candidate.users, adminEmail),
    adminAuditLogs: normalizeAuditLogs(candidate.adminAuditLogs),
  };
}

export function loadLocalGlobalConfig(
  storageOverride?: Pick<Storage, 'getItem'>,
  adminEmail: string = getConfiguredAdminEmail()
): GlobalAppConfig {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);
  if (!storage) {
    return createDefaultGlobalConfig(adminEmail);
  }
  try {
    const raw = storage.getItem(GLOBAL_CONFIG_STORAGE_KEY);
    if (!raw) return createDefaultGlobalConfig(adminEmail);
    return normalizeGlobalConfig(JSON.parse(raw), adminEmail);
  } catch {
    return createDefaultGlobalConfig(adminEmail);
  }
}

export function saveLocalGlobalConfig(
  config: GlobalAppConfig,
  storageOverride?: Pick<Storage, 'setItem'>
): void {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);
  if (!storage) return;
  try {
    storage.setItem(GLOBAL_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Silenciar errores de cuota
  }
}

export async function loadGlobalConfig(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>,
  adminEmail: string = getConfiguredAdminEmail()
): Promise<{ config: GlobalAppConfig; source: 'cloud' | 'local' }> {
  const localConfig = loadLocalGlobalConfig(storageOverride, adminEmail);
  if (!shouldUseRemoteAppConfig()) {
    saveLocalGlobalConfig(localConfig, storageOverride);
    return { config: localConfig, source: 'local' };
  }
  try {
    const { data, error } = await getAppConfigClient()
      .from(APP_CONFIG_TABLE)
      .select('data')
      .eq('id', GLOBAL_CONFIG_ROW_ID)
      .single();

    if (!error && data && data.data && typeof data.data === 'object') {
      const normalized = normalizeGlobalConfig(data.data, adminEmail);
      // Preferir el registro más reciente si la caché local tiene cambios locales sin sincronizar
      const cloudTime = Date.parse(normalized.updatedAt) || 0;
      const localTime = Date.parse(localConfig.updatedAt) || 0;
      if (cloudTime >= localTime || localConfig.users.length <= 1) {
        saveLocalGlobalConfig(normalized, storageOverride);
        return { config: normalized, source: 'cloud' };
      }
      return { config: localConfig, source: 'local' };
    }
  } catch {
    // Usar caché local si la tabla app_config aún no existe o sin conexión
  }
  saveLocalGlobalConfig(localConfig, storageOverride);
  return { config: localConfig, source: 'local' };
}

export async function saveGlobalConfig(
  config: GlobalAppConfig,
  storageOverride?: Pick<Storage, 'setItem'>,
  adminEmail: string = getConfiguredAdminEmail()
): Promise<{ ok: boolean; config: GlobalAppConfig; cloudSynced: boolean; error?: string }> {
  const stamped: GlobalAppConfig = normalizeGlobalConfig(
    {
      ...config,
      updatedAt: new Date().toISOString(),
    },
    adminEmail
  );

  saveLocalGlobalConfig(stamped, storageOverride);

  if (!shouldUseRemoteAppConfig()) {
    return { ok: true, config: stamped, cloudSynced: false };
  }

  try {
    const { error } = await getAppConfigClient()
      .from(APP_CONFIG_TABLE)
      .upsert(
        {
          id: GLOBAL_CONFIG_ROW_ID,
          data: stamped,
        },
        { onConflict: 'id' }
      );
    if (error) {
      return {
        ok: true,
        config: stamped,
        cloudSynced: false,
        error: error.message,
      };
    }
    return { ok: true, config: stamped, cloudSynced: true };
  } catch (err) {
    return {
      ok: true,
      config: stamped,
      cloudSynced: false,
      error: err instanceof Error ? err.message : 'Sin conexión con Supabase app_config.',
    };
  }
}

export function extractSchoolSummaries(state: AppStateData): ManagedSchoolSummary[] {
  return (state.schools ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    code: s.code,
    city: s.city,
    totalDiners:
      (s.diners?.infantil ?? 0) +
      (s.diners?.primaria1 ?? 0) +
      (s.diners?.primaria2 ?? 0),
  }));
}

/**
 * Registra o actualiza un usuario en el directorio global de administración
 * junto con el resumen actualizado de sus centros escolares.
 */
export function syncUserIntoGlobalConfig(
  config: GlobalAppConfig,
  user: AuthUser,
  userState?: AppStateData | null,
  adminEmail: string = getConfiguredAdminEmail()
): GlobalAppConfig {
  const normalizedEmail = normalizeEmail(user.email);
  const normalizedAdmin = normalizeEmail(adminEmail);
  const isBase = normalizedEmail === normalizedAdmin;
  const nowIso = new Date().toISOString();

  const existing = config.users.find(
    (u) => normalizeEmail(u.email) === normalizedEmail || u.id === user.id
  );

  const nextRecord: ManagedUserRecord = {
    id: user.id,
    fullName: user.fullName || existing?.fullName || normalizedEmail.split('@')[0],
    email: normalizedEmail,
    role: isBase ? 'admin' : existing?.role ?? user.role,
    active: isBase ? true : existing?.active ?? true,
    createdAt: existing?.createdAt ?? user.createdAt ?? nowIso,
    lastLoginAt: nowIso,
    schools: userState
      ? extractSchoolSummaries(userState)
      : existing?.schools ?? [],
    passwordResetRequestedAt: existing?.passwordResetRequestedAt,
    isBaseAdmin: isBase,
  };

  const remaining = config.users.filter(
    (u) => normalizeEmail(u.email) !== normalizedEmail && u.id !== user.id
  );

  return normalizeGlobalConfig(
    {
      ...config,
      users: [nextRecord, ...remaining],
    },
    adminEmail
  );
}

export function exportGlobalConfigJson(config: GlobalAppConfig): string {
  const sanitized = sanitizeGlobalConfigForExport(config);
  return JSON.stringify(
    {
      format: 'ceplus_global_backup_v1',
      exportedAt: new Date().toISOString(),
      config: sanitized,
    },
    (key, value) => (key === 'employees' || key === 'empleados' ? undefined : value),
    2
  );
}

export function parseAndValidateGlobalConfigImport(
  rawText: string,
  adminEmail: string = getConfiguredAdminEmail()
):
  | { ok: true; config: GlobalAppConfig; summary: { usersCount: number; ingredientsCount: number; recipesCount: number; rulesCount: number } }
  | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'El archivo JSON no contiene un objeto válido.' };
    }

    const candidate =
      parsed.format === 'ceplus_global_backup_v1' &&
      parsed.config &&
      typeof parsed.config === 'object'
        ? parsed.config
        : parsed.branding || parsed.featureFlags || parsed.masterCatalog
          ? parsed
          : null;

    if (!candidate) {
      return {
        ok: false,
        error:
          'El archivo JSON no corresponde a una copia de seguridad válida de configuración global de CEPlus.',
      };
    }

    const normalized = normalizeGlobalConfig(candidate, adminEmail);
    return {
      ok: true,
      config: normalized,
      summary: {
        usersCount: normalized.users.length,
        ingredientsCount: normalized.masterCatalog.ingredients.length,
        recipesCount: normalized.masterCatalog.recipes.length,
        rulesCount: normalized.masterCatalog.rules.length,
      },
    };
  } catch {
    return {
      ok: false,
      error: 'No se pudo leer el archivo JSON. Verifica que su sintaxis sea válida.',
    };
  }
}

/**
 * Carga el espacio de datos de cualquier usuario gestionado para entrar en Modo Soporte.
 * RGPD: Por defecto (`stripEmployeesForRgpd = true`), excluye y omite por completo
 * las fichas de Empleados y sus registros de auditoría personales antes de devolver el estado.
 */
export function loadTargetUserWorkspaceLocal(
  targetUser: ManagedUserRecord,
  storageOverride?: Pick<Storage, 'getItem'>,
  options?: { stripEmployeesForRgpd?: boolean }
): AppStateData {
  const stripForRgpd = options?.stripEmployeesForRgpd ?? true;
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);

  const fakeAuthUser: Pick<AuthUser, 'fullName' | 'email' | 'initialSchoolName'> = {
    fullName: targetUser.fullName,
    email: targetUser.email,
    initialSchoolName: targetUser.schools[0]?.name,
  };

  let loaded: AppStateData;
  if (!storage) {
    loaded = normalizeIsolatedUserState(null, fakeAuthUser);
  } else {
    try {
      const raw = storage.getItem(getUserDatabaseKey(targetUser.id));
      loaded = raw
        ? normalizeIsolatedUserState(JSON.parse(raw), fakeAuthUser)
        : normalizeIsolatedUserState(null, fakeAuthUser);
    } catch {
      loaded = normalizeIsolatedUserState(null, fakeAuthUser);
    }
  }

  return stripForRgpd ? stripEmployeesForRemoteSupport(loaded) : loaded;
}

/**
 * Combina el estado sanitizado editado en Modo Soporte Remoto con las fichas
 * protegidas de Empleados del titular almacenadas en localStorage, para que
 * ninguna edición remota de menús/recetas/normativas sobrescriba ni borre empleados.
 */
export function mergeStateWithStoredOwnerEmployees(
  targetUserId: string,
  sanitizedState: AppStateData,
  storageOverride?: Pick<Storage, 'getItem'>
): AppStateData {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);

  if (!storage) return sanitizedState;

  try {
    const raw = storage.getItem(getUserDatabaseKey(targetUserId));
    if (!raw) return sanitizedState;
    const existingOwnerState = JSON.parse(raw) as Partial<AppStateData>;
    return mergeProtectedOwnerEmployees(sanitizedState, existingOwnerState);
  } catch {
    return sanitizedState;
  }
}

export async function saveTargetUserWorkspace(
  targetUserId: string,
  state: AppStateData,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>,
  options?: { preserveOwnerEmployees?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const stateToPersist =
    options?.preserveOwnerEmployees ?? true
      ? mergeStateWithStoredOwnerEmployees(targetUserId, state, storageOverride)
      : state;
  saveUserAppState(targetUserId, stateToPersist, storageOverride);
  return saveCloudUserAppState(targetUserId, stateToPersist, storageOverride);
}

/**
 * Recopila todas las entradas de auditoría globales:
 * 1. Acciones del Panel de Administración (`config.adminAuditLogs`)
 * 2. Registros de auditoría de todos los colegios almacenados en cada espacio de usuario (`ceplus_db_*`)
 */
export function collectGlobalAuditEntries(
  config: GlobalAppConfig,
  storageOverride?: Storage
): GlobalAuditRow[] {
  const rows: GlobalAuditRow[] = [];
  const seenIds = new Set<string>();

  for (const entry of config.adminAuditLogs ?? []) {
    // RGPD: excluir cualquier entrada de ámbito personal de empleados
    if (entry.scope === 'employees') continue;
    if (seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    rows.push({
      ...entry,
      userId: 'admin-global',
      userEmail: getConfiguredAdminEmail(),
      userName: entry.author,
    });
  }

  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);

  if (storage) {
    const userById = new Map(config.users.map((u) => [u.id, u]));
    const inspectedKeys = new Set<string>();

    // Revisar claves explícitas de usuarios del directorio
    for (const user of config.users) {
      inspectedKeys.add(getUserDatabaseKey(user.id));
    }
    // También explorar cualquier otra clave ceplus_db_* en localStorage
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith('ceplus_db_')) {
        inspectedKeys.add(k);
      }
    }

    for (const key of inspectedKeys) {
      try {
        const raw = storage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Partial<AppStateData>;
        const userId = key.replace(/^ceplus_db_/, '');
        const managedUser = userById.get(userId);
        const userEmail = managedUser?.email ?? parsed.currentUser ?? userId;
        const userName = managedUser?.fullName ?? parsed.currentUser ?? userId;

        if (!Array.isArray(parsed.schools)) continue;
        for (const school of parsed.schools) {
          if (!Array.isArray(school.auditLogs)) continue;
          for (const log of school.auditLogs) {
            // RGPD: nunca exponer datos ni historial de Empleados en la auditoría global
            if (log.scope === 'employees') continue;
            const compositeId = `${userId}:${log.id}`;
            if (seenIds.has(compositeId)) continue;
            seenIds.add(compositeId);
            rows.push({
              ...log,
              schoolId: log.schoolId || school.id,
              schoolName: log.schoolName || school.name,
              userId,
              userEmail,
              userName,
            });
          }
        }
      } catch {
        // Ignorar clave corrupta
      }
    }
  }

  return rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export interface GlobalAuditFilters {
  userFilter?: string; // 'all' o email/userId
  schoolFilter?: string; // 'all' o schoolName
  scopeFilter?: string; // 'all' o AuditScope
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD
  search?: string;
}

export function filterGlobalAuditEntries(
  entries: GlobalAuditRow[],
  filters: GlobalAuditFilters
): GlobalAuditRow[] {
  const q = (filters.search ?? '').trim().toLowerCase();
  const userF = (filters.userFilter ?? 'all').trim().toLowerCase();
  const schoolF = (filters.schoolFilter ?? 'all').trim().toLowerCase();
  const scopeF = (filters.scopeFilter ?? 'all').trim().toLowerCase();
  const from = (filters.dateFrom ?? '').trim();
  const to = (filters.dateTo ?? '').trim();

  return entries.filter((entry) => {
    if (
      userF !== 'all' &&
      entry.userEmail.toLowerCase() !== userF &&
      entry.userId.toLowerCase() !== userF &&
      !entry.author.toLowerCase().includes(userF)
    ) {
      return false;
    }
    if (schoolF !== 'all' && entry.schoolName.toLowerCase() !== schoolF) {
      return false;
    }
    if (scopeF !== 'all' && entry.scope.toLowerCase() !== scopeF) {
      return false;
    }
    const dayKey = entry.timestamp.slice(0, 10);
    if (from && dayKey < from) {
      return false;
    }
    if (to && dayKey > to) {
      return false;
    }
    if (q) {
      const hay = [
        entry.entityName,
        entry.summary,
        entry.author,
        entry.userEmail,
        entry.schoolName,
        ...(entry.details ?? []),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
