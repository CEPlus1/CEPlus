import { AppStateData, AuthUser } from '../types';
import {
  createEmptyUserState,
  hasLocalUserAppState,
  loadDemoDataForUser,
  loadUserAppState,
  normalizeIsolatedUserState,
  saveUserAppState,
} from '../utils/storage';
import { isSeedAdminUser, normalizeEmail } from './authService';
import { extractAndMigrateLegacyEmployees } from './employeesService';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import { stripEmployeesFromPersistedAppState } from '../utils/rgpdPrivacy';

/**
 * ============================================================================
 * CEPlus — Persistencia en la nube por usuario con Supabase (`user_data`)
 *          y respaldo completo en localStorage para modo local
 * ============================================================================
 * - En modo local (sin Supabase configurado): lee y guarda directamente en localStorage.
 *   La cuenta base precargada (`pablorenzogil@gmail.com`) arranca automáticamente con
 *   los datos de ejemplo (colegio, recetario, ingredientes, calendario y empleados).
 * - En modo Supabase activo: carga `data` desde `user_data` y sincroniza mediante upsert
 *   enviando `user_id`, `data`, `updated_at`, `usuario_email` y `nombre_centro`.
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
}

/** Interfaz mínima de Supabase DB para permitir pruebas unitarias deterministas. */
export interface SupabaseUserDataClientLike {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string
      ) => {
        single: () => Promise<{
          data: SupabaseUserDataRow | null;
          error: { code?: string; message: string } | null;
        }>;
      };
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
  source: 'cloud' | 'initialized' | 'cache';
  error?: string;
}

function loadOrInitializeLocalState(
  user: AuthUser,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>
): { state: AppStateData; source: 'cache' | 'initialized' } {
  if (hasLocalUserAppState(user.id, storageOverride)) {
    return {
      state: loadUserAppState(user, storageOverride),
      source: 'cache',
    };
  }

  // Vincular automáticamente la cuenta base de administrador a los datos de prueba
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

export async function loadCloudUserAppState(
  user: AuthUser,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>
): Promise<CloudLoadResult> {
  if (!shouldUseRemoteSupabaseDb()) {
    return loadOrInitializeLocalState(user, storageOverride);
  }

  try {
    const { data, error } = await getDbClient()
      .from(USER_DATA_TABLE)
      .select('data')
      .eq('user_id', user.id)
      .single();

    if (error) {
      // PGRST116 = 0 filas encontradas (.single()): usuario nuevo sin fila en user_data
      const isNotFound =
        error.code === 'PGRST116' ||
        error.message.toLowerCase().includes('0 rows') ||
        error.message.toLowerCase().includes('no rows');

      if (isNotFound) {
        const localInit = loadOrInitializeLocalState(user, storageOverride);
        // Crear la fila inicial en la nube de forma segura (no bloqueante)
        void saveCloudUserAppState(user.id, localInit.state, storageOverride, {
          userEmail: user.email,
          fallbackSchoolName: user.initialSchoolName,
        });

        return {
          state: localInit.state,
          source: 'initialized',
        };
      }

      // Error de red, permisos o clave: usar caché local de respaldo
      const localFallback = loadOrInitializeLocalState(user, storageOverride);
      return {
        state: localFallback.state,
        source: 'cache',
        error: error.message,
      };
    }

    if (data && data.data && typeof data.data === 'object') {
      const normalized = normalizeIsolatedUserState(data.data, user);
      // Migrar empleados heredados si existieran en un JSON antiguo de user_data
      extractAndMigrateLegacyEmployees(user.id, normalized.schools, storageOverride);
      const cleanState = stripEmployeesFromPersistedAppState(normalized);
      saveUserAppState(user.id, cleanState, storageOverride);
      return {
        state: cleanState,
        source: 'cloud',
      };
    }

    const localInit = loadOrInitializeLocalState(user, storageOverride);
    return {
      state: localInit.state,
      source: 'initialized',
    };
  } catch (err) {
    const localFallback = loadOrInitializeLocalState(user, storageOverride);
    return {
      state: localFallback.state,
      source: 'cache',
      error: err instanceof Error ? err.message : 'Error al conectar con Supabase.',
    };
  }
}

export async function saveCloudUserAppState(
  userId: string,
  state: AppStateData,
  storageOverride?: Pick<Storage, 'setItem'>,
  metadata?: CloudSyncMetadata
): Promise<{ ok: boolean; error?: string }> {
  if (!userId) return { ok: false, error: 'Usuario no autenticado.' };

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

  try {
    const { error } = await getDbClient()
      .from(USER_DATA_TABLE)
      .upsert(payload, { onConflict: 'user_id' });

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
              user_id: payload.user_id,
              data: payload.data,
            },
            { onConflict: 'user_id' }
          );
        if (retryRes.error) {
          return { ok: false, error: retryRes.error.message };
        }
        return { ok: true };
      }

      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al guardar en la nube.',
    };
  }
}

export interface DebouncedCloudSaver {
  schedule: (
    userId: string,
    state: AppStateData,
    metadata?: CloudSyncMetadata
  ) => void;
  flush: () => Promise<void>;
  cancel: () => void;
}

/**
 * Crea un sincronizador con debounce (1 segundo por defecto):
 * - Guarda inmediatamente en localStorage como caché rápida de respaldo (sin empleados).
 * - Agrupa modificaciones consecutivas en un único `upsert` en Supabase `user_data` (sin empleados).
 */
export function createDebouncedCloudSaver(
  delayMs: number = CLOUD_SYNC_DEBOUNCE_MS,
  saver: (
    userId: string,
    state: AppStateData,
    metadata?: CloudSyncMetadata
  ) => Promise<{ ok: boolean; error?: string }> = (uid, st, meta) =>
    saveCloudUserAppState(uid, st, undefined, meta),
  storageOverride?: Pick<Storage, 'setItem'>
): DebouncedCloudSaver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: {
    userId: string;
    state: AppStateData;
    metadata?: CloudSyncMetadata;
  } | null = null;

  const executePending = async () => {
    if (!pending) return;
    const job = pending;
    pending = null;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    await saver(job.userId, job.state, job.metadata);
  };

  return {
    schedule(userId: string, state: AppStateData, metadata?: CloudSyncMetadata) {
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
      await executePending();
    },

    cancel() {
      pending = null;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
