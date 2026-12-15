import {
  AuthUser,
  Employee,
  EmployeeAttachment,
  EmployeeCategory,
  EmployeeIncident,
  School,
} from '../types';
import {
  normalizeEmployeeAttachments,
  normalizeEmployeesList,
} from '../utils/employeeUtils';
import { isSupabaseConfigured, supabase } from './supabaseClient';

/**
 * ============================================================================
 * CEPlus — Servicio dedicado de Empleados sobre `public.empleados` (Supabase)
 *          con respaldo local aislado (`ceplus_empleados_<userId>`) sin conexión
 * ============================================================================
 * - Columnas exactas en Supabase (`public.empleados`):
 *   id, user_id, colegio_id, nombre, dni, telefono, categoria, fecha_alta,
 *   incidencias, adjuntos
 * - Protección RLS estricta: todas las consultas y mutaciones usan el usuario
 *   autenticado (`auth.uid()`).
 * - Privacidad RGPD: si el Superadministrador está en Modo Soporte Remoto sobre
 *   un colegio ajeno (`isForeignSupportMode === true`), NO se realiza ninguna
 *   consulta a `public.empleados` ni se lee la caché local de empleados.
 * - Los datos de empleados NUNCA se guardan en el JSON general de colegios
 *   (`ceplus_db_*` ni `user_data.data`) ni en copias de seguridad globales.
 */

export const EMPLEADOS_TABLE = 'empleados';

export const EMPLEADOS_SELECT_COLUMNS =
  'id, user_id, colegio_id, nombre, dni, telefono, categoria, fecha_alta, incidencias, adjuntos';

export interface SupabaseEmpleadoRow {
  id: string;
  user_id: string;
  colegio_id: string;
  nombre: string;
  dni: string | null;
  telefono: string;
  categoria: EmployeeCategory;
  fecha_alta: string;
  incidencias: EmployeeIncident[];
  adjuntos: EmployeeAttachment[];
}

export interface SupabaseEmpleadosClientLike {
  auth?: {
    getUser: () => Promise<{
      data: { user: { id: string } | null };
      error: { message: string } | null;
    }>;
  };
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string
      ) => Promise<{
        data: Partial<SupabaseEmpleadoRow>[] | null;
        error: { code?: string; message: string } | null;
      }>;
    };
    upsert: (
      values: SupabaseEmpleadoRow | SupabaseEmpleadoRow[],
      options?: { onConflict?: string }
    ) => Promise<{
      error: { code?: string; message: string } | null;
    }>;
    delete: () => {
      eq: (
        col1: string,
        val1: string
      ) => {
        eq: (
          col2: string,
          val2: string
        ) => Promise<{
          error: { code?: string; message: string } | null;
        }> & {
          eq?: (
            col3: string,
            val3: string
          ) => Promise<{
            error: { code?: string; message: string } | null;
          }>;
        };
      };
    };
  };
}

let employeesClientOverride: SupabaseEmpleadosClientLike | null = null;

/** Permite inyectar un cliente simulado de Supabase en pruebas unitarias (`node:test`). */
export function setSupabaseEmployeesClientForTests(
  client: SupabaseEmpleadosClientLike | null
): void {
  employeesClientOverride = client;
}

function shouldUseRemoteSupabaseEmployees(): boolean {
  return employeesClientOverride !== null || isSupabaseConfigured();
}

function getEmployeesClient(): SupabaseEmpleadosClientLike {
  return (
    employeesClientOverride ??
    (supabase as unknown as SupabaseEmpleadosClientLike)
  );
}

/**
 * Genera un identificador UUID v4 válido compatible con columnas `uuid` o `text`
 * en `public.empleados`.
 */
export function generateEmployeeId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  // Fallback RFC-4122 v4 determinista en estructura UUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Clave de respaldo local sin conexión exclusiva para empleados de un usuario,
 * completamente separada del JSON general de colegios (`ceplus_db_<userId>`).
 */
export function getLocalEmployeesBackupKey(userId: string): string {
  const safeId = String(userId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return `ceplus_empleados_${safeId || 'default'}`;
}

export function mapEmployeeToSupabaseRow(
  employee: Employee,
  userId: string,
  schoolId: string
): SupabaseEmpleadoRow {
  const normalized = normalizeEmployeesList([employee])[0] ?? employee;
  return {
    id: normalized.id || generateEmployeeId(),
    user_id: userId,
    colegio_id: schoolId,
    nombre: normalized.fullName.trim(),
    dni: normalized.dni?.trim() ? normalized.dni.trim() : null,
    telefono: normalized.phone?.trim() ?? '',
    categoria: normalized.category,
    fecha_alta: normalized.hireDate,
    incidencias: Array.isArray(normalized.incidents) ? normalized.incidents : [],
    adjuntos: normalizeEmployeeAttachments(normalized.attachments),
  };
}

export function mapSupabaseRowToEmployee(
  row: Partial<SupabaseEmpleadoRow>
): { schoolId: string; employee: Employee } | null {
  if (!row || typeof row !== 'object') return null;
  const schoolId = typeof row.colegio_id === 'string' ? row.colegio_id.trim() : '';
  const nombre = typeof row.nombre === 'string' ? row.nombre.trim() : '';
  if (!schoolId || !nombre) return null;

  const normalizedList = normalizeEmployeesList([
    {
      id: typeof row.id === 'string' && row.id.trim() ? row.id.trim() : generateEmployeeId(),
      fullName: nombre,
      dni: typeof row.dni === 'string' && row.dni.trim() ? row.dni.trim() : undefined,
      phone: typeof row.telefono === 'string' ? row.telefono.trim() : '',
      category: row.categoria,
      hireDate: typeof row.fecha_alta === 'string' ? row.fecha_alta : undefined,
      incidents: Array.isArray(row.incidencias) ? row.incidencias : [],
      attachments: Array.isArray(row.adjuntos) ? row.adjuntos : [],
    },
  ]);

  if (normalizedList.length === 0) return null;
  return { schoolId, employee: normalizedList[0] };
}

export function loadLocalEmployeesBackup(
  userId: string,
  storageOverride?: Pick<Storage, 'getItem'>
): Record<string, Employee[]> {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);
  if (!storage || !userId) return {};

  try {
    const raw = storage.getItem(getLocalEmployeesBackupKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};

    const result: Record<string, Employee[]> = {};
    for (const [schoolId, list] of Object.entries(parsed)) {
      if (!schoolId) continue;
      result[schoolId] = normalizeEmployeesList(list);
    }
    return result;
  } catch {
    return {};
  }
}

export function saveLocalEmployeesBackup(
  userId: string,
  employeesBySchool: Record<string, Employee[]>,
  storageOverride?: Pick<Storage, 'setItem'>
): void {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null);
  if (!storage || !userId) return;

  try {
    const sanitized: Record<string, Employee[]> = {};
    for (const [schoolId, list] of Object.entries(employeesBySchool)) {
      if (!schoolId) continue;
      sanitized[schoolId] = normalizeEmployeesList(list);
    }
    storage.setItem(
      getLocalEmployeesBackupKey(userId),
      JSON.stringify(sanitized)
    );
  } catch {
    // Silenciar errores de cuota de almacenamiento local
  }
}

/**
 * Migra de forma única y transparente empleados heredados que pudieran existir
 * en una versión anterior dentro de `schools[].employees` hacia la clave
 * separada `ceplus_empleados_<userId>` sin volver a guardarlos en `ceplus_db_*`.
 */
export function extractAndMigrateLegacyEmployees(
  userId: string,
  schools: School[],
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>
): Record<string, Employee[]> {
  const existing = loadLocalEmployeesBackup(userId, storageOverride);
  let changed = false;
  const merged: Record<string, Employee[]> = { ...existing };

  for (const school of schools) {
    const legacy = normalizeEmployeesList(school.employees);
    if (legacy.length > 0 && (!merged[school.id] || merged[school.id].length === 0)) {
      merged[school.id] = legacy;
      changed = true;
    }
  }

  if (changed) {
    saveLocalEmployeesBackup(userId, merged, storageOverride);
  }
  return merged;
}

/**
 * Resuelve el `auth.uid()` real de la sesión de Supabase cuando está activa,
 * garantizando que todas las consultas y escrituras respeten RLS (`user_id = auth.uid()`).
 */
async function resolveAuthenticatedUid(
  fallbackUser: Pick<AuthUser, 'id'>
): Promise<string | null> {
  if (!shouldUseRemoteSupabaseEmployees()) {
    return fallbackUser.id || null;
  }
  try {
    const client = getEmployeesClient();
    if (client.auth && typeof client.auth.getUser === 'function') {
      const { data, error } = await client.auth.getUser();
      if (!error && data?.user?.id) {
        return data.user.id;
      }
    }
  } catch {
    // Fallback controlado si no hay red
  }
  return fallbackUser.id || null;
}

export interface LoadEmployeesResult {
  employeesBySchool: Record<string, Employee[]>;
  source: 'supabase' | 'local' | 'blocked_rgpd';
  error?: string;
}

/**
 * Carga todos los empleados del titular autenticado agrupados por `colegio_id`
 * directamente desde `public.empleados` (o desde el respaldo local sin conexión).
 * RGPD: Si `isForeignSupportMode` es true, NO consulta Supabase ni localStorage.
 */
export async function loadEmployeesBySchool(
  authUser: Pick<AuthUser, 'id'> | null | undefined,
  options?: {
    isForeignSupportMode?: boolean;
    storageOverride?: Pick<Storage, 'getItem' | 'setItem'>;
  }
): Promise<LoadEmployeesResult> {
  if (!authUser || options?.isForeignSupportMode) {
    return {
      employeesBySchool: {},
      source: 'blocked_rgpd',
    };
  }

  const storage = options?.storageOverride;
  if (!shouldUseRemoteSupabaseEmployees()) {
    return {
      employeesBySchool: loadLocalEmployeesBackup(authUser.id, storage),
      source: 'local',
    };
  }

  const uid = await resolveAuthenticatedUid(authUser);
  if (!uid) {
    return {
      employeesBySchool: loadLocalEmployeesBackup(authUser.id, storage),
      source: 'local',
      error: 'No se pudo verificar la sesión autenticada en Supabase.',
    };
  }

  try {
    const { data, error } = await getEmployeesClient()
      .from(EMPLEADOS_TABLE)
      .select(EMPLEADOS_SELECT_COLUMNS)
      .eq('user_id', uid);

    if (error) {
      return {
        employeesBySchool: loadLocalEmployeesBackup(uid, storage),
        source: 'local',
        error: error.message,
      };
    }

    const grouped: Record<string, Employee[]> = {};
    for (const rawRow of data ?? []) {
      const mapped = mapSupabaseRowToEmployee(rawRow);
      if (!mapped) continue;
      if (!grouped[mapped.schoolId]) {
        grouped[mapped.schoolId] = [];
      }
      grouped[mapped.schoolId].push(mapped.employee);
    }

    // Actualizar respaldo local sin conexión
    saveLocalEmployeesBackup(uid, grouped, storage);

    return {
      employeesBySchool: grouped,
      source: 'supabase',
    };
  } catch (err) {
    return {
      employeesBySchool: loadLocalEmployeesBackup(uid, storage),
      source: 'local',
      error:
        err instanceof Error
          ? err.message
          : 'Sin conexión con Supabase. Mostrando respaldo local.',
    };
  }
}

export interface EmployeeSyncResult {
  ok: boolean;
  source: 'supabase' | 'local' | 'blocked_rgpd';
  error?: string;
}

/**
 * Inserta o actualiza un empleado (incluyendo sus incidencias y adjuntos)
 * directamente en `public.empleados` usando `auth.uid()` y actualiza el respaldo local.
 * RGPD: Bloqueado por completo en Modo Soporte Remoto sobre colegios ajenos.
 */
export async function upsertEmployeeRecord(params: {
  authUser: Pick<AuthUser, 'id'> | null | undefined;
  schoolId: string;
  employee: Employee;
  isForeignSupportMode?: boolean;
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>;
}): Promise<EmployeeSyncResult> {
  const { authUser, schoolId, employee, isForeignSupportMode, storageOverride } =
    params;

  if (!authUser || !schoolId || isForeignSupportMode) {
    return {
      ok: false,
      source: 'blocked_rgpd',
      error: 'Operación bloqueada por política RGPD.',
    };
  }

  const uid = await resolveAuthenticatedUid(authUser);
  if (!uid) {
    return {
      ok: false,
      source: 'local',
      error: 'Usuario no autenticado.',
    };
  }

  // Actualizar respaldo local sin conexión
  const currentLocal = loadLocalEmployeesBackup(uid, storageOverride);
  const schoolList = currentLocal[schoolId] ?? [];
  const exists = schoolList.some((e) => e.id === employee.id);
  const nextSchoolList = exists
    ? schoolList.map((e) => (e.id === employee.id ? employee : e))
    : [...schoolList, employee];
  saveLocalEmployeesBackup(
    uid,
    { ...currentLocal, [schoolId]: nextSchoolList },
    storageOverride
  );

  if (!shouldUseRemoteSupabaseEmployees()) {
    return { ok: true, source: 'local' };
  }

  try {
    const row = mapEmployeeToSupabaseRow(employee, uid, schoolId);
    const { error } = await getEmployeesClient()
      .from(EMPLEADOS_TABLE)
      .upsert(row, { onConflict: 'id' });

    if (error) {
      return { ok: false, source: 'local', error: error.message };
    }
    return { ok: true, source: 'supabase' };
  } catch (err) {
    return {
      ok: false,
      source: 'local',
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al sincronizar el empleado con Supabase.',
    };
  }
}

/**
 * Elimina un empleado directamente de `public.empleados` filtrando por `id` y `user_id` (`auth.uid()`),
 * y lo retira del respaldo local sin conexión.
 */
export async function deleteEmployeeRecord(params: {
  authUser: Pick<AuthUser, 'id'> | null | undefined;
  schoolId: string;
  employeeId: string;
  isForeignSupportMode?: boolean;
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>;
}): Promise<EmployeeSyncResult> {
  const { authUser, schoolId, employeeId, isForeignSupportMode, storageOverride } =
    params;

  if (!authUser || !schoolId || !employeeId || isForeignSupportMode) {
    return {
      ok: false,
      source: 'blocked_rgpd',
      error: 'Operación bloqueada por política RGPD.',
    };
  }

  const uid = await resolveAuthenticatedUid(authUser);
  if (!uid) {
    return { ok: false, source: 'local', error: 'Usuario no autenticado.' };
  }

  const currentLocal = loadLocalEmployeesBackup(uid, storageOverride);
  const nextSchoolList = (currentLocal[schoolId] ?? []).filter(
    (e) => e.id !== employeeId
  );
  saveLocalEmployeesBackup(
    uid,
    { ...currentLocal, [schoolId]: nextSchoolList },
    storageOverride
  );

  if (!shouldUseRemoteSupabaseEmployees()) {
    return { ok: true, source: 'local' };
  }

  try {
    const { error } = await getEmployeesClient()
      .from(EMPLEADOS_TABLE)
      .delete()
      .eq('id', employeeId)
      .eq('user_id', uid);

    if (error) {
      return { ok: false, source: 'local', error: error.message };
    }
    return { ok: true, source: 'supabase' };
  } catch (err) {
    return {
      ok: false,
      source: 'local',
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al eliminar el empleado en Supabase.',
    };
  }
}

/**
 * Elimina todos los empleados de un colegio concreto cuando el titular elimina
 * dicho colegio de su propia cuenta.
 */
export async function deleteSchoolEmployeesRecords(params: {
  authUser: Pick<AuthUser, 'id'> | null | undefined;
  schoolId: string;
  isForeignSupportMode?: boolean;
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>;
}): Promise<EmployeeSyncResult> {
  const { authUser, schoolId, isForeignSupportMode, storageOverride } = params;

  if (!authUser || !schoolId || isForeignSupportMode) {
    return { ok: false, source: 'blocked_rgpd' };
  }

  const uid = await resolveAuthenticatedUid(authUser);
  if (!uid) return { ok: false, source: 'local' };

  const currentLocal = loadLocalEmployeesBackup(uid, storageOverride);
  if (schoolId in currentLocal) {
    const nextLocal = { ...currentLocal };
    delete nextLocal[schoolId];
    saveLocalEmployeesBackup(uid, nextLocal, storageOverride);
  }

  if (!shouldUseRemoteSupabaseEmployees()) {
    return { ok: true, source: 'local' };
  }

  try {
    const { error } = await getEmployeesClient()
      .from(EMPLEADOS_TABLE)
      .delete()
      .eq('colegio_id', schoolId)
      .eq('user_id', uid);

    if (error) {
      return { ok: false, source: 'local', error: error.message };
    }
    return { ok: true, source: 'supabase' };
  } catch (err) {
    return {
      ok: false,
      source: 'local',
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al limpiar empleados del colegio en Supabase.',
    };
  }
}

/**
 * Sincroniza un lote de empleados de demostración directamente en `public.empleados`
 * y en el respaldo local aislado (nunca dentro del JSON general de colegios).
 */
export async function syncDemoEmployeesBatch(params: {
  authUser: Pick<AuthUser, 'id'> | null | undefined;
  employeesBySchool: Record<string, Employee[]>;
  isForeignSupportMode?: boolean;
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>;
}): Promise<EmployeeSyncResult> {
  const { authUser, employeesBySchool, isForeignSupportMode, storageOverride } =
    params;
  if (!authUser || isForeignSupportMode) {
    return { ok: false, source: 'blocked_rgpd' };
  }

  const uid = await resolveAuthenticatedUid(authUser);
  if (!uid) return { ok: false, source: 'local' };

  saveLocalEmployeesBackup(uid, employeesBySchool, storageOverride);

  if (!shouldUseRemoteSupabaseEmployees()) {
    return { ok: true, source: 'local' };
  }

  const rows: SupabaseEmpleadoRow[] = [];
  for (const [schoolId, list] of Object.entries(employeesBySchool)) {
    for (const emp of normalizeEmployeesList(list)) {
      rows.push(mapEmployeeToSupabaseRow(emp, uid, schoolId));
    }
  }
  if (rows.length === 0) {
    return { ok: true, source: 'supabase' };
  }

  try {
    const { error } = await getEmployeesClient()
      .from(EMPLEADOS_TABLE)
      .upsert(rows, { onConflict: 'id' });

    if (error) {
      return { ok: false, source: 'local', error: error.message };
    }
    return { ok: true, source: 'supabase' };
  } catch (err) {
    return {
      ok: false,
      source: 'local',
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al guardar los empleados de demostración en Supabase.',
    };
  }
}
