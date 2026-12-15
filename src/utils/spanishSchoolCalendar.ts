import {
  HolidayEntry,
  HolidayType,
  School,
  SchoolCalendarConfig,
} from '../types';
import { addDays, formatDateKey } from './calendarDates';

export const DEFAULT_COURSE_START_MONTH_DAY = '09-08'; // Clases empiezan 8 sept -> verano hasta 7 sept
export const DEFAULT_COURSE_END_MONTH_DAY = '06-22'; // Clases acaban 22 jun -> verano desde 23 jun

const MONTHS_ES_LOWER = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const FIXED_NATIONAL_HOLIDAYS: ReadonlyArray<{
  month: number; // 1..12
  day: number; // 1..31
  name: string;
  period?: 'navidad' | 'verano';
}> = [
  { month: 1, day: 1, name: 'Año Nuevo', period: 'navidad' },
  { month: 1, day: 6, name: 'Epifanía del Señor (Reyes)', period: 'navidad' },
  { month: 5, day: 1, name: 'Día del Trabajo' },
  { month: 8, day: 15, name: 'Asunción de la Virgen', period: 'verano' },
  { month: 10, day: 12, name: 'Fiesta Nacional de España' },
  { month: 11, day: 1, name: 'Todos los Santos' },
  { month: 12, day: 6, name: 'Día de la Constitución' },
  { month: 12, day: 8, name: 'Inmaculada Concepción' },
  { month: 12, day: 25, name: 'Navidad', period: 'navidad' },
];

export function createDefaultSchoolCalendarConfig(): SchoolCalendarConfig {
  return {
    spanishNationalEnabled: true,
    includeEasterMonday: false,
    courseStartMonthDay: DEFAULT_COURSE_START_MONTH_DAY,
    courseEndMonthDay: DEFAULT_COURSE_END_MONTH_DAY,
    workingDayOverrides: [],
  };
}

/**
 * Valida y normaliza un texto MM-DD (o YYYY-MM-DD) a formato MM-DD válido.
 */
export function normalizeMonthDay(
  raw: string | undefined,
  fallback: string
): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  let mmStr = '';
  let ddStr = '';

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    mmStr = isoMatch[2];
    ddStr = isoMatch[3];
  } else {
    const mdMatch = /^(\d{1,2})-(\d{1,2})$/.exec(trimmed);
    if (!mdMatch) return fallback;
    mmStr = mdMatch[1].padStart(2, '0');
    ddStr = mdMatch[2].padStart(2, '0');
  }

  const month = Number(mmStr);
  const day = Number(ddStr);
  if (!Number.isInteger(month) || month < 1 || month > 12) return fallback;
  const maxDay = new Date(2024, month, 0).getDate(); // Año bisiesto de referencia para validar 1..31
  if (!Number.isInteger(day) || day < 1 || day > maxDay) return fallback;

  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function normalizeSchoolCalendarConfig(
  raw?: Partial<SchoolCalendarConfig> | null
): SchoolCalendarConfig {
  if (!raw || typeof raw !== 'object') {
    return createDefaultSchoolCalendarConfig();
  }
  const overrides = Array.isArray(raw.workingDayOverrides)
    ? Array.from(
        new Set(
          raw.workingDayOverrides
            .filter((k): k is string => typeof k === 'string')
            .map((k) => k.trim())
            .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
        )
      ).sort()
    : [];

  return {
    spanishNationalEnabled: true,
    includeEasterMonday: Boolean(raw.includeEasterMonday),
    courseStartMonthDay: normalizeMonthDay(
      raw.courseStartMonthDay,
      DEFAULT_COURSE_START_MONTH_DAY
    ),
    courseEndMonthDay: normalizeMonthDay(
      raw.courseEndMonthDay,
      DEFAULT_COURSE_END_MONTH_DAY
    ),
    workingDayOverrides: overrides,
  };
}

/**
 * Calcula dinámicamente el Domingo de Pascua (Resurrección) para cualquier año
 * gregoriano mediante el algoritmo de Meeus/Jones/Butcher.
 */
export function computeEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = Marzo, 4 = Abril
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function parseMonthDayForYear(year: number, monthDay: string): Date {
  const [mStr, dStr] = monthDay.split('-');
  const m = Number(mStr) || 1;
  const d = Number(dStr) || 1;
  return new Date(year, m - 1, d);
}

export function formatMonthDaySpanish(monthDay: string): string {
  const normalized = normalizeMonthDay(monthDay, '01-01');
  const [mStr, dStr] = normalized.split('-');
  const mIdx = (Number(mStr) || 1) - 1;
  const day = Number(dStr) || 1;
  return `${day} de ${MONTHS_ES_LOWER[mIdx] ?? ''}`;
}

export function getSummerBreakBounds(
  year: number,
  config?: Partial<SchoolCalendarConfig> | null
): { start: Date; end: Date; startKey: string; endKey: string } {
  const norm = normalizeSchoolCalendarConfig(config);
  const courseEnd = parseMonthDayForYear(
    year,
    norm.courseEndMonthDay ?? DEFAULT_COURSE_END_MONTH_DAY
  );
  const courseStart = parseMonthDayForYear(
    year,
    norm.courseStartMonthDay ?? DEFAULT_COURSE_START_MONTH_DAY
  );
  // Las vacaciones de verano van desde el día siguiente al fin de curso hasta el día anterior al inicio de curso
  const start = addDays(courseEnd, 1);
  const end = addDays(courseStart, -1);
  return {
    start,
    end,
    startKey: formatDateKey(start),
    endKey: formatDateKey(end),
  };
}

/**
 * Genera el mapa completo de fechas no lectivas estándar del Calendario Escolar Nacional de España
 * para un año civil dado (`YYYY-MM-DD` -> `HolidayEntry`).
 *
 * Incluye:
 * - 9 festivos nacionales fijos (1 ene, 6 ene, 1 may, 15 ago, 12 oct, 1 nov, 6 dic, 8 dic, 25 dic)
 * - 2 festivos nacionales móviles (Jueves Santo y Viernes Santo)
 * - Vacaciones de Navidad (23 dic al 7 ene inclusive)
 * - Vacaciones de Semana Santa (Lunes Santo a Viernes Santo + Lunes de Pascua opcional)
 * - Vacaciones de Verano (por defecto 23 jun al 7 sep inclusive, ajustable con inicio/fin de curso)
 *
 * Prioridad cuando coinciden: FESTIVO NACIONAL prevalece visualmente sobre VACACIONES
 * (ej. 25 dic muestra FESTIVO NACIONAL · Navidad; 24 dic muestra VACACIONES · Navidad).
 */
export function generateSpanishSchoolCalendarForYear(
  year: number,
  config?: Partial<SchoolCalendarConfig> | null
): Record<string, HolidayEntry> {
  const norm = normalizeSchoolCalendarConfig(config);
  const result: Record<string, HolidayEntry> = {};

  const markRange = (
    start: Date,
    end: Date,
    entry: HolidayEntry
  ) => {
    if (start > end) return;
    let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const limit = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    while (cursor <= limit) {
      if (cursor.getFullYear() === year) {
        result[formatDateKey(cursor)] = { ...entry };
      }
      cursor = addDays(cursor, 1);
    }
  };

  // 1. Vacaciones de Navidad: 1 al 7 de enero y 23 al 31 de diciembre (ambos inclusive)
  markRange(new Date(year, 0, 1), new Date(year, 0, 7), {
    type: 'vacaciones',
    reason: 'Navidad',
    source: 'national_calendar',
    period: 'navidad',
  });
  markRange(new Date(year, 11, 23), new Date(year, 11, 31), {
    type: 'vacaciones',
    reason: 'Navidad',
    source: 'national_calendar',
    period: 'navidad',
  });

  // 2. Vacaciones de Semana Santa: Lunes Santo (Pascua - 6) a Viernes Santo (Pascua - 2)
  const easter = computeEasterSunday(year);
  const palmMonday = addDays(easter, -6);
  const goodFriday = addDays(easter, -2);
  markRange(palmMonday, goodFriday, {
    type: 'vacaciones',
    reason: 'Semana Santa',
    source: 'national_calendar',
    period: 'semana_santa',
  });
  if (norm.includeEasterMonday) {
    const easterMonday = addDays(easter, 1);
    if (easterMonday.getFullYear() === year) {
      result[formatDateKey(easterMonday)] = {
        type: 'vacaciones',
        reason: 'Semana Santa (Lunes de Pascua)',
        source: 'national_calendar',
        period: 'semana_santa',
      };
    }
  }

  // 3. Vacaciones de Verano (por defecto 23 junio al 7 septiembre inclusive, personalizable por centro)
  const summer = getSummerBreakBounds(year, norm);
  if (summer.start <= summer.end) {
    markRange(summer.start, summer.end, {
      type: 'vacaciones',
      reason: 'Verano',
      source: 'national_calendar',
      period: 'verano',
    });
  }

  // 4. Festivos nacionales móviles: Jueves Santo y Viernes Santo (prevalecen sobre etiqueta general de Semana Santa)
  const maundyThursday = addDays(easter, -3);
  if (maundyThursday.getFullYear() === year) {
    result[formatDateKey(maundyThursday)] = {
      type: 'festivo_nacional',
      reason: 'Jueves Santo',
      source: 'national_calendar',
      period: 'semana_santa',
    };
  }
  if (goodFriday.getFullYear() === year) {
    result[formatDateKey(goodFriday)] = {
      type: 'festivo_nacional',
      reason: 'Viernes Santo',
      source: 'national_calendar',
      period: 'semana_santa',
    };
  }

  // 5. Festivos nacionales fijos de España (prevalecen sobre vacaciones si coinciden)
  for (const fixed of FIXED_NATIONAL_HOLIDAYS) {
    const key = formatDateKey(new Date(year, fixed.month - 1, fixed.day));
    result[key] = {
      type: 'festivo_nacional',
      reason: fixed.name,
      source: 'national_calendar',
      period: fixed.period,
    };
  }

  return result;
}

/**
 * Resuelve el mapa efectivo de días no lectivos de un colegio para una lista de años,
 * combinando:
 * 1) Calendario Escolar Nacional de España (si está activo para el centro)
 * 2) Excepciones `workingDayOverrides` (días convertidos manualmente en lectivos)
 * 3) Festivos locales / libre disposición añadidos manualmente en `school.holidaysByDate`
 */
export function resolveSchoolHolidaysForYears(
  school: Pick<School, 'holidaysByDate' | 'calendarConfig'>,
  years: number[]
): Record<string, HolidayEntry> {
  const config = normalizeSchoolCalendarConfig(school.calendarConfig);
  const overrideSet = new Set(config.workingDayOverrides ?? []);
  const merged: Record<string, HolidayEntry> = {};

  // Precarga automática y permanente del Calendario Escolar Nacional de España
  const standardConfig: SchoolCalendarConfig = {
    spanishNationalEnabled: true,
    includeEasterMonday: false,
    courseStartMonthDay: DEFAULT_COURSE_START_MONTH_DAY,
    courseEndMonthDay: DEFAULT_COURSE_END_MONTH_DAY,
    workingDayOverrides: config.workingDayOverrides,
  };
  const uniqueYears = Array.from(new Set(years.filter((y) => Number.isFinite(y))));
  for (const year of uniqueYears) {
    const autoYear = generateSpanishSchoolCalendarForYear(year, standardConfig);
    for (const [dateKey, entry] of Object.entries(autoYear)) {
      if (!overrideSet.has(dateKey)) {
        merged[dateKey] = entry;
      }
    }
  }

  // Los festivos/no lectivos manuales del centro siempre prevalecen sobre el calendario base
  const manual = school.holidaysByDate ?? {};
  for (const [dateKey, entry] of Object.entries(manual)) {
    if (!entry) continue;
    merged[dateKey] = {
      ...entry,
      source: entry.source ?? 'manual',
    };
  }

  return merged;
}

/**
 * Resuelve si una fecha concreta YYYY-MM-DD es festivo/vacaciones para el colegio.
 */
export function resolveSchoolHolidayForDate(
  school: Pick<School, 'holidaysByDate' | 'calendarConfig'>,
  dateKey: string
): HolidayEntry | undefined {
  const manual = school.holidaysByDate?.[dateKey];
  if (manual) {
    return { ...manual, source: manual.source ?? 'manual' };
  }
  const config = normalizeSchoolCalendarConfig(school.calendarConfig);
  if ((config.workingDayOverrides ?? []).includes(dateKey)) return undefined;

  const year = Number(dateKey.slice(0, 4));
  if (!Number.isFinite(year)) return undefined;
  const yearMap = generateSpanishSchoolCalendarForYear(year, {
    spanishNationalEnabled: true,
    includeEasterMonday: false,
    courseStartMonthDay: DEFAULT_COURSE_START_MONTH_DAY,
    courseEndMonthDay: DEFAULT_COURSE_END_MONTH_DAY,
    workingDayOverrides: config.workingDayOverrides,
  });
  return yearMap[dateKey];
}

export interface HolidayDisplayMeta {
  /** Etiqueta principal en MAYÚSCULAS para calendario, planificador y exportación */
  badgeLabel: string;
  /** Etiqueta compacta para texto plano / avisos */
  shortLabel: string;
  /** Etiqueta para resumen en texto plano de correo (mantiene retrocompatibilidad en festivos locales) */
  plainTextLabel: string;
  /** Indica si procede del calendario escolar nacional automático */
  isAutomatic: boolean;
  /** Clase CSS para exportación HTML/PDF/JPG */
  exportCellClass: string;
  /** Clases Tailwind para tarjeta/celda en vista mensual y semanal */
  uiCellClass: string;
  uiCardClass: string;
  uiTitleTextClass: string;
  uiHeaderTextClass: string;
  uiDotClass: string;
}

/**
 * Devuelve la etiqueta en MAYÚSCULAS y diferenciación visual coherente para cada tipo de día no lectivo.
 */
export function getHolidayDisplayMeta(holiday: HolidayEntry): HolidayDisplayMeta {
  const isAutomatic = holiday.source === 'national_calendar';
  switch (holiday.type) {
    case 'festivo_nacional':
      return {
        badgeLabel: 'FESTIVO NACIONAL',
        shortLabel: 'Festivo nacional',
        plainTextLabel: 'FESTIVO NACIONAL',
        isAutomatic,
        exportCellClass: 'ceplus-holiday-cell ceplus-holiday-nacional',
        uiCellClass: 'bg-rose-50/85 ring-1 ring-inset ring-rose-300/90',
        uiCardClass: 'border-rose-300 bg-rose-50/75',
        uiTitleTextClass: 'text-rose-900',
        uiHeaderTextClass: 'text-rose-950',
        uiDotClass: 'bg-rose-600',
      };
    case 'vacaciones':
      return {
        badgeLabel: 'VACACIONES',
        shortLabel: 'Vacaciones',
        plainTextLabel: 'VACACIONES',
        isAutomatic,
        exportCellClass: 'ceplus-holiday-cell ceplus-holiday-vacaciones',
        uiCellClass: 'bg-sky-50/85 ring-1 ring-inset ring-sky-300/90',
        uiCardClass: 'border-sky-300 bg-sky-50/75',
        uiTitleTextClass: 'text-sky-900',
        uiHeaderTextClass: 'text-sky-950',
        uiDotClass: 'bg-sky-500',
      };
    case 'no_lectivo':
      return {
        badgeLabel: 'LIBRE DISPOSICIÓN',
        shortLabel: 'Libre disposición',
        plainTextLabel: 'LIBRE DISPOSICIÓN',
        isAutomatic: false,
        exportCellClass: 'ceplus-holiday-cell ceplus-holiday-no-lectivo',
        uiCellClass: 'bg-slate-100/95 ring-1 ring-inset ring-slate-300',
        uiCardClass: 'border-slate-300 bg-slate-100/80',
        uiTitleTextClass: 'text-slate-800',
        uiHeaderTextClass: 'text-slate-700',
        uiDotClass: 'bg-slate-500',
      };
    case 'festivo':
    default:
      return {
        badgeLabel: 'FESTIVO LOCAL',
        shortLabel: 'Festivo local',
        plainTextLabel: 'FESTIVO',
        isAutomatic: false,
        exportCellClass: 'ceplus-holiday-cell ceplus-holiday-festivo',
        uiCellClass: 'bg-amber-50/85 ring-1 ring-inset ring-amber-300/90',
        uiCardClass: 'border-amber-300 bg-amber-50/75',
        uiTitleTextClass: 'text-amber-900',
        uiHeaderTextClass: 'text-amber-950',
        uiDotClass: 'bg-amber-500',
      };
  }
}

export function isManualHolidayType(type: HolidayType): boolean {
  return type === 'festivo' || type === 'no_lectivo';
}
