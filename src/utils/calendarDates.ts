import { DAYS_OF_WEEK, DayMenu, DayOfWeek, HolidayEntry, WeekMenu } from '../types';

export interface CalendarDayInfo {
  dayOfWeek: DayOfWeek;
  dayName: string;
  dayShortName: string;
  dateKey: string; // YYYY-MM-DD (local)
  year: number;
  month: number; // 0..11
  day: number; // 1..31
  shortDateLabel: string; // Ej. "Lunes 23 nov"
  fullDateLabel: string; // Ej. "Lunes 23 de noviembre"
  inTargetMonth: boolean;
  isToday: boolean;
}

export interface CalendarWeekInfo {
  mondayKey: string; // YYYY-MM-DD del lunes
  rangeLabel: string; // Ej. "Del 2 al 6 de noviembre"
  days: CalendarDayInfo[]; // Siempre 5 elementos: Lunes..Viernes
  containsToday: boolean;
}

const MONTHS_FULL_ES = [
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

const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formatea una fecha local en clave ISO YYYY-MM-DD sin desplazamientos UTC.
 */
export function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Parsea YYYY-MM-DD a fecha local a medianoche.
 */
export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(date: Date, deltaDays: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + deltaDays);
}

/**
 * Devuelve el lunes de la semana lectiva correspondiente a `date`.
 * (Sábado y domingo pertenecen a la semana ISO que termina ese domingo,
 * por lo que lunes está a -5 y -6 días respectivamente.)
 */
export function getMondayOfWeek(date: Date): Date {
  const dow = date.getDay(); // 0=Dom, 1=Lun, ..., 6=Sab
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + diffToMonday);
}

export function getTodayKey(now: Date = new Date()): string {
  return formatDateKey(now);
}

export function formatMonthYearTitle(year: number, month: number): string {
  const name = MONTHS_FULL_ES[month] ?? '';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

export function formatWeekRangeLabel(monday: Date, friday: Date): string {
  const monDay = monday.getDate();
  const friDay = friday.getDate();
  const monMonth = MONTHS_FULL_ES[monday.getMonth()];
  const friMonth = MONTHS_FULL_ES[friday.getMonth()];

  if (monday.getFullYear() !== friday.getFullYear()) {
    return `Del ${monDay} de ${monMonth} de ${monday.getFullYear()} al ${friDay} de ${friMonth} de ${friday.getFullYear()}`;
  }
  if (monday.getMonth() !== friday.getMonth()) {
    return `Del ${monDay} de ${monMonth} al ${friDay} de ${friMonth}`;
  }
  return `Del ${monDay} al ${friDay} de ${monMonth}`;
}

export function buildCalendarWeekInfo(
  monday: Date,
  targetMonth?: number,
  targetYear?: number,
  todayKey: string = getTodayKey()
): CalendarWeekInfo {
  const days: CalendarDayInfo[] = DAYS_OF_WEEK.map((dowMeta, idx) => {
    const d = addDays(monday, idx);
    const dateKey = formatDateKey(d);
    const y = d.getFullYear();
    const m = d.getMonth();
    const dayNum = d.getDate();

    const inTargetMonth =
      targetMonth === undefined || targetYear === undefined
        ? true
        : m === targetMonth && y === targetYear;

    return {
      dayOfWeek: dowMeta.id,
      dayName: dowMeta.label,
      dayShortName: dowMeta.short,
      dateKey,
      year: y,
      month: m,
      day: dayNum,
      shortDateLabel: `${dowMeta.label} ${dayNum} ${MONTHS_SHORT_ES[m]}`,
      fullDateLabel: `${dowMeta.label} ${dayNum} de ${MONTHS_FULL_ES[m]}`,
      inTargetMonth,
      isToday: dateKey === todayKey,
    };
  });

  const friday = addDays(monday, 4);

  return {
    mondayKey: formatDateKey(monday),
    rangeLabel: formatWeekRangeLabel(monday, friday),
    days,
    containsToday: days.some((d) => d.isToday),
  };
}

/**
 * Calcula todas las semanas lectivas (Lunes a Viernes) que contienen al menos un día
 * del mes `(year, month)`. Si el mes empieza a mitad de semana, los días previos del
 * mes anterior vienen marcados con `inTargetMonth = false` para mantener las columnas
 * Lunes–Viernes perfectamente alineadas.
 */
export function getMonthSchoolWeeks(
  year: number,
  month: number,
  todayDate: Date = new Date()
): CalendarWeekInfo[] {
  const todayKey = formatDateKey(todayDate);
  const firstOfMonth = new Date(year, month, 1);
  const lastOfMonth = new Date(year, month + 1, 0);

  // Encontrar el primer día laborable (Lun-Vie) dentro del mes
  let firstWeekday = firstOfMonth;
  while (firstWeekday.getDay() === 0 || firstWeekday.getDay() === 6) {
    firstWeekday = addDays(firstWeekday, 1);
  }

  let cursorMonday = getMondayOfWeek(firstWeekday);
  const weeks: CalendarWeekInfo[] = [];

  while (cursorMonday <= lastOfMonth) {
    const weekInfo = buildCalendarWeekInfo(cursorMonday, month, year, todayKey);
    if (weekInfo.days.some((d) => d.inTargetMonth)) {
      weeks.push(weekInfo);
    }
    cursorMonday = addDays(cursorMonday, 7);
  }

  return weeks;
}

export const EMPTY_DAY_MENU: DayMenu = {
  primeroId: null,
  segundoId: null,
  guarnicionId: null,
  postreId: null,
};

/**
 * Construye el objeto `WeekMenu` compatible con el motor normativo y la explosión
 * de pedidos a partir del mapa `menusByDate` (`YYYY-MM-DD`).
 */
export function buildWeekMenuFromDateMap(
  weekInfo: CalendarWeekInfo,
  menusByDate: Record<string, DayMenu>,
  weekIndex = 0,
  holidaysByDate: Record<string, HolidayEntry> = {}
): WeekMenu {
  const days = {} as Record<DayOfWeek, DayMenu>;
  const holidayDays: Partial<Record<DayOfWeek, HolidayEntry>> = {};

  for (const dayInfo of weekInfo.days) {
    const holiday = holidaysByDate[dayInfo.dateKey];
    if (holiday) {
      holidayDays[dayInfo.dayOfWeek] = holiday;
      days[dayInfo.dayOfWeek] = {
        primeroId: null,
        segundoId: null,
        guarnicionId: null,
        postreId: null,
      };
      continue;
    }

    const stored = menusByDate[dayInfo.dateKey];
    days[dayInfo.dayOfWeek] = stored
      ? {
          primeroId: stored.primeroId ?? null,
          segundoId: stored.segundoId ?? null,
          guarnicionId: stored.guarnicionId ?? null,
          postreId: stored.postreId ?? null,
        }
      : {
          primeroId: null,
          segundoId: null,
          guarnicionId: null,
          postreId: null,
        };
  }

  return {
    weekIndex,
    label: weekInfo.rangeLabel,
    days,
    holidayDays,
  };
}
