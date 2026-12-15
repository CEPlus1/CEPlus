import {
  Employee,
  EmployeeAttachment,
  EmployeeCategory,
  EMPLOYEE_CATEGORIES,
  EmployeeIncident,
  HolidayEntry,
  IncidentType,
  INCIDENT_TYPES,
} from '../types';
import { formatDateKey, parseDateKey } from './calendarDates';

export const DEFAULT_SCHOOL_YEAR_WORKING_DAYS = 175;

export type AttendanceBaseMode = 'configured' | 'elapsed';

export interface EmployeeAttendanceSummary {
  baseWorkingDays: number;
  justifiedDays: number;
  unjustifiedDays: number;
  totalAbsenceDays: number;
  medicalAppointmentsCount: number;
  medicalAppointmentDays: number;
  attendancePercent: number;
  unjustifiedPercent: number;
  totalAttachmentsCount: number;
}

const VALID_CATEGORIES = new Set<string>(EMPLOYEE_CATEGORIES);
const VALID_INCIDENT_TYPES = new Set<string>(INCIDENT_TYPES);

/**
 * Calcula cuántos días laborables escolares (Lunes a Viernes, excluyendo festivos del centro)
 * comprende un rango de fechas [startDate, endDate] inclusive.
 * Si el usuario introduce una fecha que cae en fin de semana o festivo puntual, cuenta 1 día
 * mínimo para que la incidencia nunca quede en 0.
 */
export function countIncidentWorkingDays(
  startDateKey: string,
  endDateKey?: string,
  holidaysByDate: Record<string, HolidayEntry> = {}
): number {
  const start = parseDateKey(startDateKey);
  if (Number.isNaN(start.getTime())) return 1;

  const rawEnd = endDateKey && endDateKey.trim() ? parseDateKey(endDateKey) : start;
  const end = Number.isNaN(rawEnd.getTime()) || rawEnd < start ? start : rawEnd;

  let workingDays = 0;
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const limit = new Date(end.getFullYear(), end.getMonth(), end.getDate());

  // Protección frente a rangos absurdos (> 400 días)
  let guard = 0;
  while (cursor <= limit && guard < 400) {
    const dow = cursor.getDay();
    const key = formatDateKey(cursor);
    if (dow >= 1 && dow <= 5 && !holidaysByDate[key]) {
      workingDays += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }

  return Math.max(1, workingDays);
}

/**
 * Devuelve la fecha de inicio del curso escolar actual (1 de septiembre).
 * - Si estamos entre septiembre y diciembre, el curso comenzó el 1 de septiembre de ese año.
 * - Si estamos entre enero y agosto, el curso comenzó el 1 de septiembre del año anterior.
 */
export function getSchoolYearStartDate(referenceDate: Date = new Date()): Date {
  const year =
    referenceDate.getMonth() >= 8
      ? referenceDate.getFullYear()
      : referenceDate.getFullYear() - 1;
  return new Date(year, 8, 1); // 1 de septiembre
}

/**
 * Calcula el nombre legible del curso escolar (ej. "2026-2027").
 */
export function getCurrentSchoolYearLabel(referenceDate: Date = new Date()): string {
  const startYear = getSchoolYearStartDate(referenceDate).getFullYear();
  return `${startYear}-${startYear + 1}`;
}

/**
 * Calcula los días lectivos (L-V, excluyendo festivos registrados) transcurridos desde el
 * inicio del curso escolar actual (1 de septiembre) hasta la fecha de referencia (con tope en 175).
 */
export function getElapsedSchoolYearWorkingDays(
  referenceDate: Date = new Date(),
  holidaysByDate: Record<string, HolidayEntry> = {},
  maxDays: number = 365
): number {
  const start = getSchoolYearStartDate(referenceDate);
  const end = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  if (end < start) return 1;

  let count = 0;
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  let guard = 0;
  while (cursor <= end && guard < 400) {
    const dow = cursor.getDay();
    const key = formatDateKey(cursor);
    if (dow >= 1 && dow <= 5 && !holidaysByDate[key]) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }

  return Math.max(1, Math.min(maxDays, count));
}

/** Formatea una fecha en español legible (ej. "14 de diciembre de 2026"). */
export function formatLongSpanishDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * Calcula el resumen compacto de asistencia de un empleado para el curso escolar actual:
 * - % de asistencia sobre el total de días lectivos de referencia
 * - total y % de faltas no justificadas
 * - total de faltas justificadas y contador de citas médicas
 */
export function calculateEmployeeAttendance(
  employee: Employee,
  options?: {
    configuredWorkingDays?: number;
    baseMode?: AttendanceBaseMode;
    holidaysByDate?: Record<string, HolidayEntry>;
    referenceDate?: Date;
  }
): EmployeeAttendanceSummary {
  const referenceDate = options?.referenceDate ?? new Date();
  const holidaysByDate = options?.holidaysByDate ?? {};
  const configured = Math.max(
    1,
    Math.min(
      365,
      Math.round(options?.configuredWorkingDays ?? DEFAULT_SCHOOL_YEAR_WORKING_DAYS)
    )
  );
  const isElapsedMode = options?.baseMode === 'elapsed';
  const baseWorkingDays = isElapsedMode
    ? getElapsedSchoolYearWorkingDays(referenceDate, holidaysByDate, 365)
    : configured;

  const schoolYearStart = getSchoolYearStartDate(referenceDate);
  const referenceDayEnd = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const schoolYearEnd = new Date(schoolYearStart.getFullYear() + 1, 7, 31); // 31 de agosto siguiente
  const periodLimit = isElapsedMode ? referenceDayEnd : schoolYearEnd;
  const referenceDateKey = formatDateKey(referenceDayEnd);

  let justifiedDays = 0;
  let unjustifiedDays = 0;
  let medicalAppointmentsCount = 0;
  let medicalAppointmentDays = 0;
  let incidentAttachmentsCount = 0;

  for (const inc of employee.incidents ?? []) {
    incidentAttachmentsCount += (inc.attachments ?? []).length;

    // Filtrar incidencias pertenecientes al periodo evaluado (curso escolar o hasta hoy)
    const start = parseDateKey(inc.startDate);
    if (!Number.isNaN(start.getTime())) {
      if (start < schoolYearStart || start > periodLimit) {
        continue;
      }
    }

    // En modo tiempo real hasta hoy, acotar rangos que se extiendan más allá de la fecha de corte
    let effectiveEndDate = inc.endDate;
    if (isElapsedMode && effectiveEndDate) {
      const parsedEnd = parseDateKey(effectiveEndDate);
      if (!Number.isNaN(parsedEnd.getTime()) && parsedEnd > referenceDayEnd) {
        effectiveEndDate = referenceDateKey;
      }
    }

    const days = countIncidentWorkingDays(
      inc.startDate,
      effectiveEndDate,
      holidaysByDate
    );

    if (inc.type === 'Falta justificada') {
      justifiedDays += days;
    } else if (inc.type === 'Falta no justificada') {
      unjustifiedDays += days;
    } else if (inc.type === 'Cita médica') {
      medicalAppointmentsCount += 1;
      medicalAppointmentDays += days;
    }
  }

  const totalAbsenceDays = justifiedDays + unjustifiedDays;
  const attendancePercent = Number(
    Math.max(
      0,
      Math.min(100, ((baseWorkingDays - totalAbsenceDays) / baseWorkingDays) * 100)
    ).toFixed(1)
  );
  const unjustifiedPercent = Number(
    Math.max(0, Math.min(100, (unjustifiedDays / baseWorkingDays) * 100)).toFixed(1)
  );

  return {
    baseWorkingDays,
    justifiedDays,
    unjustifiedDays,
    totalAbsenceDays,
    medicalAppointmentsCount,
    medicalAppointmentDays,
    attendancePercent,
    unjustifiedPercent,
    totalAttachmentsCount: (employee.attachments ?? []).length + incidentAttachmentsCount,
  };
}

/** Valida que el data URL de un adjunto pertenezca exclusivamente a imagen segura o PDF. */
export function isSafeAttachmentDataUrl(dataUrl: string): boolean {
  const trimmed = String(dataUrl ?? '').trim();
  return (
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/webp;base64,') ||
    trimmed.startsWith('data:application/pdf;base64,')
  );
}

/** Sanitiza un nombre de archivo para descarga segura. */
export function sanitizeAttachmentFileName(raw: string): string {
  const cleaned = String(raw ?? 'justificante')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .trim();
  return cleaned || 'justificante';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatShortSpanishDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  if (Number.isNaN(d.getTime())) return dateKey;
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

/** Normaliza un array de adjuntos eliminando elementos corruptos o inseguros. */
export function normalizeEmployeeAttachments(raw: unknown): EmployeeAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Partial<EmployeeAttachment> => Boolean(item && typeof item === 'object'))
    .filter((item) => typeof item.dataUrl === 'string' && isSafeAttachmentDataUrl(item.dataUrl))
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `att-${Date.now()}-${idx}`,
      fileName: sanitizeAttachmentFileName(item.fileName ?? `documento-${idx + 1}`),
      mimeType:
        typeof item.mimeType === 'string' && item.mimeType
          ? item.mimeType
          : item.dataUrl!.startsWith('data:application/pdf')
            ? 'application/pdf'
            : 'image/jpeg',
      sizeBytes:
        typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes)
          ? Math.max(0, Math.round(item.sizeBytes))
          : Math.round((item.dataUrl!.length * 3) / 4),
      dataUrl: item.dataUrl!,
      uploadedAt:
        typeof item.uploadedAt === 'string' && item.uploadedAt
          ? item.uploadedAt
          : new Date().toISOString(),
    }));
}

/** Normaliza empleados cargados desde localStorage o migraciones. */
export function normalizeEmployeesList(raw: unknown): Employee[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Partial<Employee> => Boolean(item && typeof item === 'object'))
    .filter((item) => typeof item.fullName === 'string' && item.fullName.trim().length > 0)
    .map((item, idx) => {
      const category: EmployeeCategory = VALID_CATEGORIES.has(String(item.category ?? ''))
        ? (item.category as EmployeeCategory)
        : 'Auxiliar de comedor';

      const incidents: EmployeeIncident[] = Array.isArray(item.incidents)
        ? (item.incidents as unknown[])
            .filter(
              (inc): inc is Partial<EmployeeIncident> =>
                Boolean(
                  inc &&
                    typeof inc === 'object' &&
                    typeof (inc as Partial<EmployeeIncident>).startDate === 'string'
                )
            )
            .map((inc, incIdx) => {
              const type: IncidentType = VALID_INCIDENT_TYPES.has(String(inc.type ?? ''))
                ? (inc.type as IncidentType)
                : 'Falta justificada';
              return {
                id:
                  typeof inc.id === 'string' && inc.id
                    ? inc.id
                    : `inc-${Date.now()}-${idx}-${incIdx}`,
                startDate: inc.startDate!,
                endDate:
                  typeof inc.endDate === 'string' && inc.endDate.trim()
                    ? inc.endDate.trim()
                    : undefined,
                type,
                notes: typeof inc.notes === 'string' ? inc.notes : '',
                attachments: normalizeEmployeeAttachments(inc.attachments),
                createdAt:
                  typeof inc.createdAt === 'string' && inc.createdAt
                    ? inc.createdAt
                    : new Date().toISOString(),
              };
            })
        : [];

      return {
        id: typeof item.id === 'string' && item.id ? item.id : `emp-${Date.now()}-${idx}`,
        fullName: item.fullName!.trim(),
        dni: typeof item.dni === 'string' && item.dni.trim() ? item.dni.trim() : undefined,
        phone: typeof item.phone === 'string' ? item.phone.trim() : '',
        hireDate:
          typeof item.hireDate === 'string' && item.hireDate.trim()
            ? item.hireDate.trim()
            : formatDateKey(new Date()),
        category,
        attachments: normalizeEmployeeAttachments(item.attachments),
        incidents,
      };
    });
}
