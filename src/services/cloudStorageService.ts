import { AppStateData, AuthUser } from '../types';
import {
  createEmptyUserState,
  hasLocalUserAppState,
  loadDemoDataForUser,
  loadUserAppState,
  normalizeIsolatedUserState,
  saveUserAppState,
} from '../utils/storage';
import { isSeedAdminUser } from './authService';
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
 * - En modo Supabase activo: carga `data` desde `user_data` y sincroniza mediante upsert.
 */

export const CLOUD_SYNC_DEBOUNCE_MS = 1000;
const USER_DATA_TABLE = 'user_data';

export interface SupabaseUserDataRow {
  user_id?: string;
  data: unknown;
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
      values: { user_id: string; data: AppStateData },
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
        void saveCloudUserAppState(user.id, localInit.state, storageOverride);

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
  storageOverride?: Pick<Storage, 'setItem'>
): Promise<{ ok: boolean; error?: string }> {
  if (!userId) return { ok: false, error: 'Usuario no autenticado.' };

  // RGPD: eliminar siempre el bloque de Empleados antes de persistir el JSON general de colegios
  const sanitizedState = stripEmployeesFromPersistedAppState(state);

  // Caché rápida local siempre sincronizada al instante (sin empleados)
  saveUserAppState(userId, sanitizedState, storageOverride);

  if (!shouldUseRemoteSupabaseDb()) {
    return { ok: true };
  }

  try {
    const { error } = await getDbClient()
      .from(USER_DATA_TABLE)
      .upsert(
        {
          user_id: userId,
          data: sanitizedState,
        },
        { onConflict: 'user_id' }
      );

    if (error) {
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
  schedule: (userId: string, state: AppStateData) => void;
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
  saver: (userId: string, state: AppStateData) => Promise<{ ok: boolean; error?: string }> = saveCloudUserAppState,
  storageOverride?: Pick<Storage, 'setItem'>
): DebouncedCloudSaver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { userId: string; state: AppStateData } | null = null;

  const executePending = async () => {
    if (!pending) return;
    const job = pending;
    pending = null;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    await saver(job.userId, job.state);
  };

  return {
    schedule(userId: string, state: AppStateData) {
      if (!userId) return;
      const sanitizedState = stripEmployeesFromPersistedAppState(state);
      // Caché rápida local inmediata (sin empleados)
      saveUserAppState(userId, sanitizedState, storageOverride);
      pending = { userId, state: sanitizedState };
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
