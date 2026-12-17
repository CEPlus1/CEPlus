import { AppStateData, AuthUser, CloudUserDataDirectoryRow } from '../types';
import {
  loadDeliveryNotesArchive,
  persistDeliveryNotesArchive,
} from '../utils/deliveryNotesArchive';
import {
  createEmptyUserState,
  getUserDatabaseKey,
  hasLocalUserAppState,
  loadDemoDataForUser,
  loadUserAppState,
  normalizeIsolatedUserState,
  saveUserAppState,
} from '../utils/storage';
import {
  isSeedAdminUser,
  LOCAL_SEED_ADMIN_EMAIL,
  LOCAL_SEED_ADMIN_ID,
  LOCAL_SEED_TINCER_EMAIL,
  LOCAL_SEED_TINCER_ID,
  normalizeEmail,
} from './authService';
import { extractAndMigrateLegacyEmployees } from './employeesService';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { stripEmployeesFromPersistedAppState } from '../utils/rgpdPrivacy';

/**
 * ============================================================================
 * CEPlus — Persistencia en la nube por usuario con Supabase (`public.user_data`)
 *          y caché secundaria en `localStorage`
 * ============================================================================
 * - En modo Supabase activo (`VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`):
 *   1. Verifica siempre sesión activa real en Supabase (`supabase.auth.getUser()`)
 *      antes de leer o escribir en `public.user_data`.
 *   2. Carga primero desde la nube (`user_id = user.id`). Si existe fila con datos,
 *      la nube manda siempre sobre `localStorage` y actualiza la caché local.
 *   3. Si no existe fila en Supabase (o está vacía) pero el navegador actual ya tiene
 *      datos en `localStorage` para esta cuenta, los migra automáticamente a la nube
 *      mediante `upsert(..., { onConflict: 'user_id' })`.
 *   4. Nunca silencia errores: registra cada fallo con `console.error` y devuelve el
 *      mensaje exacto para mostrar una notificación discreta en pantalla.
 */

export const CLOUD_SYNC_DEBOUNCE_MS = 1000;
const USER_DATA_TABLE = 'user_data';

export interface SupabaseUserDataRow {
  user_id?: string;
  data: unknown;
  updated_at?: string;
  usuario_email?: string;
  nombre_centro?: string;
}

export interface SupabaseUserDataUpsertRow {
  user_id: string;
  data: AppStateData;
  updated_at: string;
  usuario_email: string;
  nombre_centro: string;
}

export interface CloudSyncMetadata {
  userEmail?: string | null;
  fallbackSchoolName?: string | null;
  isSupportMode?: boolean;
}

export interface CloudSyncResult {
  ok: boolean;
  error?: string;
}

export interface CloudDirectoryFetchResult {
  ok: boolean;
  rows: CloudUserDataDirectoryRow[];
  authenticatedEmail: string | null;
  authenticatedUserId: string | null;
  isLocalMode: boolean;
  error?: string;
}

/** Interfaz mínima de Supabase DB + Auth para permitir pruebas unitarias deterministas. */
export interface SupabaseUserDataClientLike {
  auth?: {
    getUser: () => Promise<{
      data: { user: { id: string; email?: string | null } | null };
      error: { message: string } | null;
    }>;
  };
  from: (table: string) => {
    select: (columns: string) => {
      eq?: (
        column: string,
        value: string
      ) => {
        single: () => Promise<{
          data: SupabaseUserDataRow | null;
          error: { code?: string; message: string } | null;
        }>;
      };
      order?: (
        column: string,
        options?: { ascending?: boolean }
      ) => Promise<{
        data: SupabaseUserDataRow[] | null;
        error: { code?: string; message: string } | null;
      }>;
    };
    upsert: (
      values:
        | SupabaseUserDataUpsertRow
        | { user_id: string; data: AppStateData; updated_at?: string },
      options?: { onConflict?: string }
    ) => Promise<{
      error: { code?: string; message: string } | null;
    }>;
  };
}

let dbClientOverride: SupabaseUserDataClientLike | null = null;

function getDbClient(): SupabaseUserDataClientLike {
  return dbClientOverride ?? (supabase as unknown as SupabaseUserDataClientLike);
}

function shouldUseRemoteSupabaseDb(): boolean {
  return dbClientOverride !== null || isSupabaseConfigured();
}

/** Permite inyectar un cliente simulado de Supabase DB en tests unitarios (node:test). */
export function setSupabaseDbClientForTests(
  client: SupabaseUserDataClientLike | null
): void {
  dbClientOverride = client;
}

/**
 * Determina si el campo `data` recuperado de `public.user_data` contiene un estado
 * real de CEPlus (y no `null`, `undefined` ni un objeto vacío `{}`).
 */
export function isCloudDataPopulated(rawData: unknown): boolean {
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return false;
  }
  const record = rawData as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) {
    return false;
  }
  if (typeof record.version === 'number' && Array.isArray(record.schools)) {
    return true;
  }
  if (Array.isArray(record.schools) && record.schools.length > 0) {
    return true;
  }
  if (Array.isArray(record.sharedRecipes) && record.sharedRecipes.length > 0) {
    return true;
  }
  if (
    Array.isArray(record.sharedIngredients) &&
    record.sharedIngredients.length > 0
  ) {
    return true;
  }
  if (
    Array.isArray(record.deliveryNotesArchive) &&
    record.deliveryNotesArchive.length > 0
  ) {
    return true;
  }
  return false;
}

/**
 * Verifica que exista una sesión activa real en Supabase (`supabase.auth.getUser()`)
 * antes de leer o escribir en `public.user_data`.
 */
async function verifyActiveSupabaseSession(
  targetUserId: string,
  options?: { allowDifferentUserId?: boolean }
): Promise<
  | { ok: true; authUserId: string; authEmail?: string }
  | { ok: false; error: string }
> {
  const client = getDbClient();
  // En pruebas unitarias con mock mínimo sin `.auth`, permitir el mock explícito;
  // en producción el cliente real de Supabase siempre expone `auth.getUser()`.
  if (!client.auth || typeof client.auth.getUser !== 'function') {
    if (dbClientOverride !== null) {
      return { ok: true, authUserId: targetUserId };
    }
    const msg =
      'Cliente de autenticación de Supabase no disponible para verificar la sesión.';
    console.error('[CEPlus Supabase Sync]', msg);
    return { ok: false, error: msg };
  }

  try {
    const { data, error } = await client.auth.getUser();
    if (error) {
      const msg =
        error.message || 'No se pudo validar la sesión activa en Supabase.';
      console.error(
        '[CEPlus Supabase Sync] Error al verificar sesión con supabase.auth.getUser():',
        error
      );
      return { ok: false, error: msg };
    }

    const activeAuthUser = data?.user;
    if (!activeAuthUser?.id) {
      const msg =
        'No hay sesión activa en Supabase. Vuelve a iniciar sesión para sincronizar tus datos.';
      console.error('[CEPlus Supabase Sync]', msg);
      return { ok: false, error: msg };
    }

    if (
      !options?.allowDifferentUserId &&
      targetUserId &&
      activeAuthUser.id !== targetUserId
    ) {
      const msg =
        'La sesión activa en Supabase no corresponde con el usuario actual. Vuelve a iniciar sesión.';
      console.error('[CEPlus Supabase Sync]', msg, {
        activeAuthUserId: activeAuthUser.id,
        targetUserId,
      });
      return { ok: false, error: msg };
    }

    return {
      ok: true,
      authUserId: activeAuthUser.id,
      authEmail: activeAuthUser.email ?? undefined,
    };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Error de red al comprobar la sesión activa en Supabase.';
    console.error(
      '[CEPlus Supabase Sync] Excepción en supabase.auth.getUser():',
      err
    );
    return { ok: false, error: msg };
  }
}

/**
 * Extrae el correo normalizado del usuario para la columna `usuario_email`.
 * Prioriza el correo explícito de sesión y, si no se facilita, extrae el email de `state.currentUser`.
 */
export function resolveUserDataEmail(
  state: Pick<AppStateData, 'currentUser'>,
  explicitEmail?: string | null
): string {
  const direct = normalizeEmail(explicitEmail ?? '');
  if (direct) return direct;

  const rawLabel = String(state.currentUser ?? '').trim();
  if (!rawLabel) return '';

  const match = rawLabel.match(/([^\s()<>]+@[^\s()<>]+)/);
  return match ? normalizeEmail(match[1]) : '';
}

/**
 * Construye la etiqueta de centro(s) para la columna `nombre_centro` de `public.user_data`:
 * - Si el usuario tiene un colegio activo, aparece en primer lugar.
 * - Si tiene varios colegios, los une separados por coma sin duplicados.
 * - Si aún no tiene centros creados, usa `fallbackSchoolName` si existe o cadena vacía.
 */
export function resolveUserDataSchoolNames(
  state: Pick<AppStateData, 'schools' | 'activeSchoolId'>,
  fallbackSchoolName?: string | null
): string {
  const schools = Array.isArray(state.schools) ? state.schools : [];
  const activeSchool = schools.find((s) => s.id === state.activeSchoolId);

  const orderedNames: string[] = [];
  const seen = new Set<string>();

  const pushName = (raw: string | undefined | null) => {
    const clean = String(raw ?? '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    orderedNames.push(clean);
  };

  if (activeSchool) {
    pushName(activeSchool.name);
  }
  for (const school of schools) {
    pushName(school.name);
  }

  if (orderedNames.length > 0) {
    return orderedNames.join(', ');
  }

  return String(fallbackSchoolName ?? '').trim();
}

/**
 * Construye el payload completo y sanitizado para el `upsert` en `public.user_data`.
 */
export function buildUserDataUpsertPayload(params: {
  userId: string;
  state: AppStateData;
  metadata?: CloudSyncMetadata;
  updatedAt?: string;
}): SupabaseUserDataUpsertRow {
  const sanitizedState = stripEmployeesFromPersistedAppState(params.state);
  return {
    user_id: params.userId,
    data: sanitizedState,
    updated_at: params.updatedAt ?? new Date().toISOString(),
    usuario_email: resolveUserDataEmail(
      sanitizedState,
      params.metadata?.userEmail
    ),
    nombre_centro: resolveUserDataSchoolNames(
      sanitizedState,
      params.metadata?.fallbackSchoolName
    ),
  };
}

export interface CloudLoadResult {
  state: AppStateData;
  source: 'cloud' | 'migrated' | 'initialized' | 'cache';
  error?: string;
}

function getStorageHandle(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>
): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (storageOverride) return storageOverride;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

/**
 * Busca datos locales existentes pertenecientes EXCLUSIVAMENTE a este usuario para
 * migrarlos automáticamente a Supabase si su fila en `public.user_data` aún no existe
 * o está vacía:
 * 1. Primero comprueba `ceplus_db_<user.id>`.
 * 2. Si el usuario trabajó previamente en modo local (antes de activar Supabase) con el
 *    mismo correo exacto (p. ej. `local-user-ceiptincer`), recupera únicamente su propia
 *    caché local verificando coincidencia exacta de correo.
 * 3. Adjunta el histórico local de albaranes de ese usuario si aún no estaba dentro del estado.
 */
function findLocalStateForMigration(
  user: AuthUser,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>
): { state: AppStateData | null; hasExistingLocalData: boolean } {
  const storage = getStorageHandle(storageOverride);
  const localNotes = loadDeliveryNotesArchive(user.email, storageOverride);

  if (hasLocalUserAppState(user.id, storageOverride)) {
    const loaded = loadUserAppState(user, storageOverride);
    const merged: AppStateData =
      loaded.deliveryNotesArchive === undefined && localNotes.length > 0
        ? { ...loaded, deliveryNotesArchive: localNotes }
        : loaded;
    return { state: merged, hasExistingLocalData: true };
  }

  // Comprobar posible caché creada en modo local para exactamente el mismo correo
  const normalizedUserEmail = normalizeEmail(user.email);
  if (storage && normalizedUserEmail) {
    const candidateIds: string[] = [];
    if (normalizedUserEmail === LOCAL_SEED_TINCER_EMAIL) {
      candidateIds.push(LOCAL_SEED_TINCER_ID);
    }
    if (normalizedUserEmail === LOCAL_SEED_ADMIN_EMAIL) {
      candidateIds.push(LOCAL_SEED_ADMIN_ID);
    }

    for (const candidateId of candidateIds) {
      if (candidateId === user.id) continue;
      try {
        const raw = storage.getItem(getUserDatabaseKey(candidateId));
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Partial<AppStateData>;
        const storedEmail = resolveUserDataEmail({
          currentUser: String(parsed?.currentUser ?? ''),
        });
        if (storedEmail && storedEmail !== normalizedUserEmail) {
          continue;
        }
        const normalized = normalizeIsolatedUserState(parsed, user);
        const merged: AppStateData =
          normalized.deliveryNotesArchive === undefined && localNotes.length > 0
            ? { ...normalized, deliveryNotesArchive: localNotes }
            : normalized;
        saveUserAppState(user.id, merged, storageOverride);
        return { state: merged, hasExistingLocalData: true };
      } catch {
        // Ignorar JSON corrupto en caché antigua
      }
    }
  }

  if (localNotes.length > 0) {
    const baseEmpty = createEmptyUserState(user);
    const withNotes: AppStateData = {
      ...baseEmpty,
      deliveryNotesArchive: localNotes,
    };
    saveUserAppState(user.id, withNotes, storageOverride);
    return { state: withNotes, hasExistingLocalData: true };
  }

  return { state: null, hasExistingLocalData: false };
}

function loadOrInitializeLocalState(
  user: AuthUser,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>
): { state: AppStateData; source: 'cache' | 'initialized' } {
  const existing = findLocalStateForMigration(user, storageOverride);
  if (existing.hasExistingLocalData && existing.state) {
    return {
      state: existing.state,
      source: 'cache',
    };
  }

  // Vincular automáticamente la cuenta base de administrador a los datos de prueba en modo local
  if (isSeedAdminUser(user)) {
    const demoState = loadDemoDataForUser(user, undefined, storageOverride);
    return {
      state: demoState,
      source: 'initialized',
    };
  }

  const emptyState = createEmptyUserState(user);
  saveUserAppState(user.id, emptyState, storageOverride);
  return {
    state: emptyState,
    source: 'initialized',
  };
}

async function migrateOrInitializeMissingCloudRow(params: {
  user: AuthUser;
  effectiveUserId: string;
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>;
}): Promise<CloudLoadResult> {
  const { user, effectiveUserId, storageOverride } = params;
  const localMigration = findLocalStateForMigration(user, storageOverride);

  if (localMigration.hasExistingLocalData && localMigration.state) {
    const cleanState = stripEmployeesFromPersistedAppState(localMigration.state);
    saveUserAppState(effectiveUserId, cleanState, storageOverride);

    const uploadRes = await saveCloudUserAppState(
      effectiveUserId,
      cleanState,
      storageOverride,
      {
        userEmail: user.email,
        fallbackSchoolName: user.initialSchoolName,
      }
    );

    return {
      state: cleanState,
      source: 'migrated',
      ...(uploadRes.ok ? {} : { error: uploadRes.error }),
    };
  }

  const localInit = loadOrInitializeLocalState(user, storageOverride);
  const cleanInit = stripEmployeesFromPersistedAppState(localInit.state);
  const initSyncRes = await saveCloudUserAppState(
    effectiveUserId,
    cleanInit,
    storageOverride,
    {
      userEmail: user.email,
      fallbackSchoolName: user.initialSchoolName,
    }
  );

  return {
    state: cleanInit,
    source: 'initialized',
    ...(initSyncRes.ok ? {} : { error: initSyncRes.error }),
  };
}

export async function loadCloudUserAppState(
  user: AuthUser,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>
): Promise<CloudLoadResult> {
  if (!shouldUseRemoteSupabaseDb()) {
    return loadOrInitializeLocalState(user, storageOverride);
  }

  const sessionCheck = await verifyActiveSupabaseSession(user.id);
  if (!sessionCheck.ok) {
    const localFallback = loadOrInitializeLocalState(user, storageOverride);
    return {
      state: localFallback.state,
      source: 'cache',
      error: sessionCheck.error,
    };
  }

  const effectiveUserId = sessionCheck.authUserId;

  try {
    const selectBuilder = getDbClient()
      .from(USER_DATA_TABLE)
      .select('data');
    if (typeof selectBuilder.eq !== 'function') {
      throw new Error('Cliente de consulta de Supabase no disponible.');
    }
    const { data, error } = await selectBuilder
      .eq('user_id', effectiveUserId)
      .single();

    if (error) {
      // PGRST116 = 0 filas encontradas (.single()): usuario nuevo sin fila en user_data
      const msgLower = String(error.message ?? '').toLowerCase();
      const isNotFound =
        error.code === 'PGRST116' ||
        msgLower.includes('0 rows') ||
        msgLower.includes('no rows');

      if (isNotFound) {
        return migrateOrInitializeMissingCloudRow({
          user,
          effectiveUserId,
          storageOverride,
        });
      }

      // Error real de red, RLS o credenciales: registrar en consola y notificar al usuario
      console.error(
        '[CEPlus Supabase Sync] Error al leer public.user_data:',
        error
      );
      const localFallback = loadOrInitializeLocalState(user, storageOverride);
      return {
        state: localFallback.state,
        source: 'cache',
        error: error.message || 'No se pudieron leer los datos desde Supabase.',
      };
    }

    if (data && isCloudDataPopulated(data.data)) {
      const normalized = normalizeIsolatedUserState(data.data, user);
      // Migrar empleados heredados si existieran en un JSON antiguo de user_data
      extractAndMigrateLegacyEmployees(
        effectiveUserId,
        normalized.schools,
        storageOverride
      );
      const cleanState = stripEmployeesFromPersistedAppState(normalized);
      // La nube manda siempre: actualizar localStorage como caché secundaria
      saveUserAppState(effectiveUserId, cleanState, storageOverride);
      if (Array.isArray(cleanState.deliveryNotesArchive)) {
        persistDeliveryNotesArchive(
          cleanState.deliveryNotesArchive,
          user.email,
          storageOverride
        );
      }
      return {
        state: cleanState,
        source: 'cloud',
      };
    }

    // Existe fila en Supabase pero su campo `data` está vacío/nulo: migrar datos locales si existen
    return migrateOrInitializeMissingCloudRow({
      user,
      effectiveUserId,
      storageOverride,
    });
  } catch (err) {
    console.error(
      '[CEPlus Supabase Sync] Excepción inesperada al leer public.user_data:',
      err
    );
    const localFallback = loadOrInitializeLocalState(user, storageOverride);
    return {
      state: localFallback.state,
      source: 'cache',
      error:
        err instanceof Error
          ? err.message
          : 'Error al conectar con Supabase.',
    };
  }
}

export async function saveCloudUserAppState(
  userId: string,
  state: AppStateData,
  storageOverride?: Pick<Storage, 'setItem'>,
  metadata?: CloudSyncMetadata
): Promise<CloudSyncResult> {
  if (!userId) {
    const msg = 'Usuario no autenticado.';
    console.error('[CEPlus Supabase Sync] No se puede guardar:', msg);
    return { ok: false, error: msg };
  }

  // RGPD: eliminar siempre el bloque de Empleados antes de persistir el JSON general de colegios
  const payload = buildUserDataUpsertPayload({
    userId,
    state,
    metadata,
  });

  // Caché rápida local siempre sincronizada al instante (sin empleados)
  saveUserAppState(userId, payload.data, storageOverride);

  if (!shouldUseRemoteSupabaseDb()) {
    return { ok: true };
  }

  const sessionCheck = await verifyActiveSupabaseSession(userId, {
    allowDifferentUserId: Boolean(metadata?.isSupportMode),
  });
  if (!sessionCheck.ok) {
    return { ok: false, error: sessionCheck.error };
  }

  const effectivePayload: SupabaseUserDataUpsertRow = metadata?.isSupportMode
    ? {
        ...payload,
        // Crítico en modo soporte remoto: guardar SIEMPRE en el user_id del cliente, nunca en el del Superadmin
        user_id: userId.trim(),
      }
    : {
        ...payload,
        user_id: sessionCheck.authUserId,
        usuario_email:
          payload.usuario_email ||
          normalizeEmail(sessionCheck.authEmail ?? ''),
      };

  try {
    const { error } = await getDbClient()
      .from(USER_DATA_TABLE)
      .upsert(effectivePayload, { onConflict: 'user_id' });

    if (error) {
      // Compatibilidad retroactiva: si un entorno Supabase aún no tuviera las columnas
      // opcionales (usuario_email / nombre_centro / updated_at), reintentar con payload base.
      const msgLower = String(error.message ?? '').toLowerCase();
      const isMissingColumnError =
        error.code === '42703' ||
        error.code === 'PGRST204' ||
        (msgLower.includes('column') &&
          (msgLower.includes('usuario_email') ||
            msgLower.includes('nombre_centro') ||
            msgLower.includes('updated_at')));

      if (isMissingColumnError) {
        const retryRes = await getDbClient()
          .from(USER_DATA_TABLE)
          .upsert(
            {
              user_id: effectivePayload.user_id,
              data: effectivePayload.data,
            },
            { onConflict: 'user_id' }
          );
        if (retryRes.error) {
          console.error(
            '[CEPlus Supabase Sync] Error al guardar en public.user_data (reintento base):',
            retryRes.error
          );
          return { ok: false, error: retryRes.error.message };
        }
        return { ok: true };
      }

      console.error(
        '[CEPlus Supabase Sync] Error al guardar en public.user_data (upsert):',
        error
      );
      return {
        ok: false,
        error: error.message || 'Error al guardar los datos en Supabase.',
      };
    }
    return { ok: true };
  } catch (err) {
    console.error(
      '[CEPlus Supabase Sync] Excepción de red al guardar en public.user_data:',
      err
    );
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al guardar en la nube.',
    };
  }
}

/**
 * Extrae el nombre o nombres de colegio de una fila de `public.user_data`.
 * Si la columna `nombre_centro` está vacía, inspecciona `data.schools`.
 */
export function extractCloudRowSchoolNames(
  row: Pick<CloudUserDataDirectoryRow, 'nombre_centro' | 'data'>
): string {
  const direct = String(row.nombre_centro ?? '').trim();
  if (direct) return direct;

  if (!row.data || typeof row.data !== 'object' || Array.isArray(row.data)) {
    return '';
  }

  const rawRecord = row.data as {
    schools?: unknown;
    activeSchoolId?: unknown;
  };
  if (!Array.isArray(rawRecord.schools)) {
    return '';
  }

  const schools = rawRecord.schools
    .filter((s): s is { id?: unknown; name?: unknown } => Boolean(s && typeof s === 'object'))
    .map((s) => ({
      id: typeof s.id === 'string' ? s.id : '',
      name: typeof s.name === 'string' ? s.name.trim() : '',
    }))
    .filter((s) => s.name.length > 0);

  if (schools.length === 0) return '';

  const activeId =
    typeof rawRecord.activeSchoolId === 'string' ? rawRecord.activeSchoolId : '';
  const ordered: string[] = [];
  const activeSchool = schools.find((s) => s.id && s.id === activeId);
  if (activeSchool) {
    ordered.push(activeSchool.name);
  }
  for (const s of schools) {
    if (!ordered.includes(s.name)) {
      ordered.push(s.name);
    }
  }
  return ordered.join(', ');
}

export interface CloudRowSchoolMeta {
  schoolName: string;
  hasConfiguredSchool: boolean;
  schoolCount: number;
  city: string;
  totalDiners: number;
  activeSchoolId: string;
}

/**
 * Extrae información resumida (nombre del centro, localidad, comensales, nº centros)
 * de una fila global de `public.user_data` para el panel de Superadministrador.
 */
export function extractCloudRowSchoolMeta(
  row: Pick<CloudUserDataDirectoryRow, 'nombre_centro' | 'data'>
): CloudRowSchoolMeta {
  const schoolNames = extractCloudRowSchoolNames(row);
  let schoolCount = 0;
  let city = '';
  let totalDiners = 0;
  let activeSchoolId = '';

  if (row.data && typeof row.data === 'object' && !Array.isArray(row.data)) {
    const record = row.data as {
      schools?: unknown;
      activeSchoolId?: unknown;
    };
    const rawSchools = Array.isArray(record.schools) ? record.schools : [];
    const validSchools = rawSchools.filter(
      (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object')
    );
    schoolCount = validSchools.length;

    const candidateActiveId =
      typeof record.activeSchoolId === 'string' ? record.activeSchoolId : '';
    const primarySchool =
      validSchools.find((s) => s.id === candidateActiveId) ?? validSchools[0];

    if (primarySchool) {
      activeSchoolId =
        typeof primarySchool.id === 'string' ? primarySchool.id : '';
      const rawCity =
        typeof primarySchool.city === 'string' ? primarySchool.city.trim() : '';
      if (rawCity && rawCity.toLowerCase() !== 'sin especificar') {
        city = rawCity;
      }
    }

    for (const s of validSchools) {
      const diners = s.diners as
        | { infantil?: unknown; primaria1?: unknown; primaria2?: unknown }
        | undefined;
      if (diners && typeof diners === 'object') {
        totalDiners +=
          (Number(diners.infantil) || 0) +
          (Number(diners.primaria1) || 0) +
          (Number(diners.primaria2) || 0);
      }
    }
  }

  return {
    schoolName: schoolNames || 'Sin centro configurado aún',
    hasConfiguredSchool: Boolean(schoolNames),
    schoolCount,
    city,
    totalDiners,
    activeSchoolId,
  };
}

/**
 * Extrae el correo del usuario de una fila de `public.user_data`
 * (usa `usuario_email` y, si estuviera vacío, busca un correo en `data.currentUser`).
 */
export function extractCloudRowEmail(
  row: Pick<CloudUserDataDirectoryRow, 'usuario_email' | 'data'>
): string {
  const direct = normalizeEmail(row.usuario_email ?? '');
  if (direct) return direct;

  if (row.data && typeof row.data === 'object' && !Array.isArray(row.data)) {
    const rawCurrentUser = (row.data as { currentUser?: unknown }).currentUser;
    if (typeof rawCurrentUser === 'string') {
      return resolveUserDataEmail({ currentUser: rawCurrentUser });
    }
  }
  return '';
}

/**
 * Determina si una fila de `public.user_data` corresponde a la propia cuenta del Superadministrador.
 */
export function isOwnCloudDirectoryRow(
  row: Pick<CloudUserDataDirectoryRow, 'user_id' | 'usuario_email' | 'data'>,
  authUser?: Pick<AuthUser, 'id' | 'email'> | null,
  authenticatedEmail?: string | null,
  authenticatedUserId?: string | null
): boolean {
  const rowId = String(row.user_id ?? '').trim();
  if (authUser?.id && rowId && rowId === authUser.id) return true;
  if (authenticatedUserId && rowId && rowId === authenticatedUserId) return true;

  const rowEmail = extractCloudRowEmail(row);
  if (!rowEmail) return false;

  const normalizedAuthEmail = normalizeEmail(authUser?.email ?? '');
  if (normalizedAuthEmail && rowEmail === normalizedAuthEmail) return true;

  const normalizedSessionEmail = normalizeEmail(authenticatedEmail ?? '');
  if (normalizedSessionEmail && rowEmail === normalizedSessionEmail) return true;

  return false;
}

/**
 * Consulta global directa a `public.user_data` en Supabase SIN filtro por `user_id`
 * y SIN lectura desde `localStorage`, exclusiva del panel "Control global de centros escolares"
 * del Superadministrador.
 */
export async function fetchAllCloudUserDataRows(): Promise<CloudDirectoryFetchResult> {
  if (!shouldUseRemoteSupabaseDb()) {
    return {
      ok: true,
      rows: [],
      authenticatedEmail: null,
      authenticatedUserId: null,
      isLocalMode: true,
    };
  }

  const client = getDbClient();
  let authenticatedEmail: string | null = null;
  let authenticatedUserId: string | null = null;

  if (client.auth && typeof client.auth.getUser === 'function') {
    try {
      const authRes = await client.auth.getUser();
      if (authRes.data?.user) {
        authenticatedUserId = authRes.data.user.id || null;
        authenticatedEmail = authRes.data.user.email
          ? normalizeEmail(authRes.data.user.email)
          : null;
      }
    } catch (err) {
      console.error(
        '[CEPlus Supabase Global Directory] Error al consultar supabase.auth.getUser():',
        err
      );
    }
  }

  try {
    const selectBuilder = client
      .from(USER_DATA_TABLE)
      .select('user_id, usuario_email, nombre_centro, data, updated_at');

    if (typeof selectBuilder.order !== 'function') {
      return {
        ok: false,
        rows: [],
        authenticatedEmail,
        authenticatedUserId,
        isLocalMode: false,
        error: 'El cliente de Supabase no soporta ordenación en la consulta global.',
      };
    }

    const { data, error } = await selectBuilder.order('updated_at', {
      ascending: false,
    });

    if (error) {
      console.error(
        '[CEPlus Supabase Global Directory] Error al consultar todas las cuentas en public.user_data:',
        error
      );
      return {
        ok: false,
        rows: [],
        authenticatedEmail,
        authenticatedUserId,
        isLocalMode: false,
        error:
          error.message ||
          'No se pudo obtener el listado global desde public.user_data.',
      };
    }

    const rows: CloudUserDataDirectoryRow[] = (Array.isArray(data) ? data : [])
      .filter(
        (r): r is SupabaseUserDataRow =>
          Boolean(r && typeof r.user_id === 'string' && r.user_id.trim().length > 0)
      )
      .map((r) => ({
        user_id: String(r.user_id).trim(),
        usuario_email: typeof r.usuario_email === 'string' ? r.usuario_email.trim() : '',
        nombre_centro: typeof r.nombre_centro === 'string' ? r.nombre_centro.trim() : '',
        data: r.data ?? null,
        updated_at: typeof r.updated_at === 'string' ? r.updated_at : '',
      }));

    return {
      ok: true,
      rows,
      authenticatedEmail,
      authenticatedUserId,
      isLocalMode: false,
    };
  } catch (err) {
    console.error(
      '[CEPlus Supabase Global Directory] Excepción inesperada al consultar public.user_data:',
      err
    );
    return {
      ok: false,
      rows: [],
      authenticatedEmail,
      authenticatedUserId,
      isLocalMode: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al consultar public.user_data en Supabase.',
    };
  }
}

export interface DebouncedCloudSaver {
  schedule: (
    userId: string,
    state: AppStateData,
    metadata?: CloudSyncMetadata
  ) => void;
  flush: () => Promise<CloudSyncResult | null>;
  retryLastFailed: () => Promise<CloudSyncResult | null>;
  cancel: () => void;
}

/**
 * Crea un sincronizador con debounce (1 segundo por defecto):
 * - Guarda inmediatamente en `localStorage` como caché secundaria (sin empleados).
 * - Agrupa modificaciones consecutivas en un único `upsert` en Supabase `public.user_data`.
 * - Nunca silencia fallos: propaga el resultado a `onSyncResult` y permite reintento manual.
 */
export function createDebouncedCloudSaver(
  delayMs: number = CLOUD_SYNC_DEBOUNCE_MS,
  saver: (
    userId: string,
    state: AppStateData,
    metadata?: CloudSyncMetadata
  ) => Promise<CloudSyncResult> = (uid, st, meta) =>
    saveCloudUserAppState(uid, st, undefined, meta),
  storageOverride?: Pick<Storage, 'setItem'>,
  onSyncResult?: (result: CloudSyncResult) => void
): DebouncedCloudSaver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: {
    userId: string;
    state: AppStateData;
    metadata?: CloudSyncMetadata;
  } | null = null;
  let lastFailedJob: {
    userId: string;
    state: AppStateData;
    metadata?: CloudSyncMetadata;
  } | null = null;

  const runJob = async (job: {
    userId: string;
    state: AppStateData;
    metadata?: CloudSyncMetadata;
  }): Promise<CloudSyncResult> => {
    try {
      const result = await saver(job.userId, job.state, job.metadata);
      if (!result.ok) {
        lastFailedJob = job;
        console.error(
          '[CEPlus Supabase Sync] Fallo en sincronización automática:',
          result.error
        );
      } else {
        lastFailedJob = null;
      }
      onSyncResult?.(result);
      return result;
    } catch (err) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : 'Error inesperado al sincronizar con la nube.';
      lastFailedJob = job;
      console.error(
        '[CEPlus Supabase Sync] Excepción en sincronización automática:',
        err
      );
      const failure: CloudSyncResult = { ok: false, error: errorMsg };
      onSyncResult?.(failure);
      return failure;
    }
  };

  const executePending = async (): Promise<CloudSyncResult | null> => {
    if (!pending) return null;
    const job = pending;
    pending = null;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    return runJob(job);
  };

  return {
    schedule(
      userId: string,
      state: AppStateData,
      metadata?: CloudSyncMetadata
    ) {
      if (!userId) return;
      const sanitizedState = stripEmployeesFromPersistedAppState(state);
      // Caché rápida local inmediata (sin empleados)
      saveUserAppState(userId, sanitizedState, storageOverride);
      pending = { userId, state: sanitizedState, metadata };
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        void executePending();
      }, delayMs);
    },

    async flush() {
      return executePending();
    },

    async retryLastFailed() {
      if (pending) {
        return executePending();
      }
      if (!lastFailedJob) return null;
      const job = lastFailedJob;
      return runJob(job);
    },

    cancel() {
      pending = null;
      lastFailedJob = null;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
