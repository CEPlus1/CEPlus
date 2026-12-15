import {
  AppStateData,
  AuthUser,
  GlobalAppConfig,
  ModuleId,
  SupportSessionState,
} from '../types';

/**
 * Mensaje normativo estándar de bloqueo RGPD para el módulo de Empleados
 * cuando el Superadministrador inspecciona un centro escolar perteneciente a otro titular.
 */
export const RGPD_EMPLOYEES_BLOCKED_MESSAGE =
  'Sección restringida por Ley de Protección de Datos (RGPD). Solo accesible por el titular de la cuenta.';

/**
 * Determina si existe una sesión activa de Modo Soporte Remoto sobre la cuenta
 * de OTRO usuario (distinto del Superadministrador autenticado).
 */
export function isForeignSupportSession(
  authUser: Pick<AuthUser, 'id' | 'role'> | null | undefined,
  supportSession: Pick<SupportSessionState, 'targetUserId'> | null | undefined
): boolean {
  if (!authUser || !supportSession) return false;
  return supportSession.targetUserId !== authUser.id;
}

/**
 * Control de acceso por rol (RBAC) y privacidad RGPD para módulos principales:
 * - 'admin': exclusivo para Superadministrador (`role === 'admin'`).
 * - 'schools': exclusivo para Superadministrador (`role === 'admin'`).
 * - 'employees': bloqueado siempre durante el Modo Soporte Remoto sobre un centro ajeno (RGPD).
 */
export function canAccessModule(
  module: ModuleId,
  authUser: Pick<AuthUser, 'id' | 'role'> | null | undefined,
  supportSession: Pick<SupportSessionState, 'targetUserId'> | null | undefined
): boolean {
  if (!authUser) return false;
  const isAdmin = authUser.role === 'admin';

  if (module === 'admin' || module === 'schools') {
    return isAdmin;
  }

  if (module === 'employees' && isForeignSupportSession(authUser, supportSession)) {
    return false;
  }

  return true;
}

/**
 * Elimina la propiedad `employees` de todos los colegios antes de serializar
 * el JSON general de colegios (`ceplus_db_*` o `user_data.data` en Supabase),
 * garantizando que los empleados vivan exclusivamente bajo la tabla `public.empleados`
 * con su política RLS (o su clave de respaldo offline aislada).
 */
export function stripEmployeesFromPersistedAppState(
  state: AppStateData
): AppStateData {
  return {
    ...state,
    schools: state.schools.map((school) => {
      const { employees: _omitEmployees, ...schoolWithoutEmployees } = school;
      return {
        ...schoolWithoutEmployees,
        auditLogs: Array.isArray(schoolWithoutEmployees.auditLogs)
          ? schoolWithoutEmployees.auditLogs.filter(
              (entry) => entry.scope !== 'employees'
            )
          : [],
      };
    }),
  };
}

/**
 * Elimina completamente de memoria todos los datos personales de Empleados
 * (fichas, DNI, teléfonos, faltas, citas médicas, justificantes adjuntos y logs de ámbito 'employees')
 * antes de cargar el espacio de otro usuario en el Modo Soporte Remoto del Superadministrador.
 */
export function stripEmployeesForRemoteSupport(state: AppStateData): AppStateData {
  return {
    ...state,
    schools: state.schools.map((school) => ({
      ...school,
      employees: [],
      auditLogs: Array.isArray(school.auditLogs)
        ? school.auditLogs.filter((entry) => entry.scope !== 'employees')
        : [],
    })),
  };
}

/**
 * Al persistir cambios realizados por el Superadministrador en Modo Soporte Remoto
 * (por ejemplo, editar un menú, festivo, receta o pedido), re-combina de forma transparente
 * las fichas de Empleados y los registros de auditoría privados (`scope === 'employees'`)
 * del titular original almacenados en disco para que NUNCA se borren ni sobrescriban.
 */
export function mergeProtectedOwnerEmployees(
  sanitizedRemoteState: AppStateData,
  existingOwnerState: Partial<AppStateData> | null | undefined
): AppStateData {
  if (!existingOwnerState || !Array.isArray(existingOwnerState.schools)) {
    return sanitizedRemoteState;
  }

  const ownerSchoolById = new Map(
    existingOwnerState.schools.map((school) => [school.id, school])
  );

  return {
    ...sanitizedRemoteState,
    schools: sanitizedRemoteState.schools.map((school) => {
      const original = ownerSchoolById.get(school.id);
      if (!original) return school;

      const preservedEmployees = Array.isArray(original.employees)
        ? original.employees
        : [];
      const preservedEmployeeLogs = Array.isArray(original.auditLogs)
        ? original.auditLogs.filter((entry) => entry.scope === 'employees')
        : [];

      const remoteNonEmployeeLogs = Array.isArray(school.auditLogs)
        ? school.auditLogs.filter((entry) => entry.scope !== 'employees')
        : [];

      const seenLogIds = new Set<string>();
      const mergedLogs = [...remoteNonEmployeeLogs, ...preservedEmployeeLogs]
        .filter((entry) => {
          if (seenLogIds.has(entry.id)) return false;
          seenLogIds.add(entry.id);
          return true;
        })
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

      return {
        ...school,
        employees: preservedEmployees,
        auditLogs: mergedLogs,
      };
    }),
  };
}

/**
 * Garantiza que la exportación JSON global de configuración de plataforma
 * no contenga nunca registros de auditoría de ámbito 'employees' ni listas de empleados.
 */
export function sanitizeGlobalConfigForExport(
  config: GlobalAppConfig
): GlobalAppConfig {
  return {
    ...config,
    adminAuditLogs: Array.isArray(config.adminAuditLogs)
      ? config.adminAuditLogs.filter((entry) => entry.scope !== 'employees')
      : [],
  };
}
