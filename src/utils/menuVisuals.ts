import { HolidayEntry } from '../types';
import { CalendarWeekInfo } from './calendarDates';
import { escapeHtml } from './technicalSheetTemplate';

export type MenuSeason = 'primavera' | 'verano' | 'otono' | 'invierno';

export const MENU_SEASON_LABELS: Record<MenuSeason, string> = {
  primavera: 'Primavera',
  verano: 'Verano',
  otono: 'Otoño',
  invierno: 'Invierno',
};

const MONTHS_UPPER_ES = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE',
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
 * Detecta la temporada escolar a partir del mes (0 = enero .. 11 = diciembre).
 */
export function detectSeasonFromMonth(monthIndex: number): MenuSeason {
  const m = ((monthIndex % 12) + 12) % 12;
  if (m >= 2 && m <= 4) return 'primavera';
  if (m >= 5 && m <= 7) return 'verano';
  if (m >= 8 && m <= 10) return 'otono';
  return 'invierno';
}

/**
 * Detecta el mes protagonista de una semana escolar (el que contiene al menos 3 de los 5 días).
 */
export function getPrimaryMonthOfWeek(weekInfo: CalendarWeekInfo): {
  year: number;
  month: number;
} {
  const counts = new Map<string, { year: number; month: number; count: number }>();
  for (const d of weekInfo.days) {
    const key = `${d.year}-${d.month}`;
    const current = counts.get(key);
    if (current) {
      current.count += 1;
    } else {
      counts.set(key, { year: d.year, month: d.month, count: 1 });
    }
  }
  let best: { year: number; month: number; count: number } | null = null;
  for (const item of counts.values()) {
    if (!best || item.count > best.count) {
      best = item;
    }
  }
  if (best) {
    return { year: best.year, month: best.month };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

/**
 * Formatea un rango de fechas compacto y claro para la cabecera del menú:
 * - Mismo mes: "Del 2 al 6 nov"
 * - Distinto mes: "Del 30 nov al 4 dic"
 */
export function formatShortSpanishWeekDateRange(
  weekInfo: CalendarWeekInfo
): string {
  const first = weekInfo.days[0];
  const last = weekInfo.days[weekInfo.days.length - 1];
  if (!first || !last) return weekInfo.rangeLabel;

  const startShort = MONTHS_SHORT_ES[first.month] ?? '';
  const endShort = MONTHS_SHORT_ES[last.month] ?? '';

  if (first.year === last.year && first.month === last.month) {
    return `Del ${first.day} al ${last.day} ${endShort}`;
  }
  return `Del ${first.day} ${startShort} al ${last.day} ${endShort}`;
}

/**
 * Genera el mini-calendario visual del mes de la semana planificada,
 * resaltando en un color vivo los días de comedor de la semana y diferenciando
 * visualmente cualquier día festivo o no lectivo.
 */
export function buildMiniCalendarHtml(
  weekInfo: CalendarWeekInfo,
  holidaysByDate: Record<string, HolidayEntry>
): string {
  const { year, month } = getPrimaryMonthOfWeek(weekInfo);
  const monthTitle = `${MONTHS_UPPER_ES[month] ?? ''} ${year}`;
  const shortRange = formatShortSpanishWeekDateRange(weekInfo);

  const plannedDayKeys = new Set(weekInfo.days.map((d) => d.dateKey));
  const weekHolidayKeys = new Set(
    weekInfo.days
      .filter((d) => Boolean(holidaysByDate[d.dateKey]))
      .map((d) => d.dateKey)
  );
  const hasHolidayThisWeek = weekHolidayKeys.size > 0;

  // Primer día del mes (0 = lunes .. 6 = domingo)
  const firstOfMonth = new Date(year, month, 1);
  const firstWeekdayMon0 = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Construimos exactamente las semanas necesarias (4, 5 o 6 filas)
  const totalCells = Math.ceil((firstWeekdayMon0 + daysInMonth) / 7) * 7;
  const rows: string[] = [];

  for (let i = 0; i < totalCells; i += 7) {
    const cells: string[] = [];
    for (let col = 0; col < 7; col += 1) {
      const cellIndex = i + col;
      const cellDate = new Date(year, month, cellIndex - firstWeekdayMon0 + 1);
      const cellYear = cellDate.getFullYear();
      const cellMonth = cellDate.getMonth();
      const cellDay = cellDate.getDate();
      const dateKey = `${cellYear}-${pad2(cellMonth + 1)}-${pad2(cellDay)}`;

      const isCurrentMonth = cellMonth === month && cellYear === year;
      const isPlanned = plannedDayKeys.has(dateKey);
      const isHoliday = weekHolidayKeys.has(dateKey);
      const isWeekend = col >= 5;

      let chipClass = 'mc-chip';
      if (isPlanned && isHoliday) {
        chipClass += ' mc-day-holiday';
      } else if (isPlanned) {
        chipClass += ' mc-day-selected';
      } else if (!isCurrentMonth) {
        chipClass += ' mc-day-outside';
      } else if (isWeekend) {
        chipClass += ' mc-day-weekend';
      }

      cells.push(
        `<td class="mc-day" data-date="${dateKey}"><span class="${chipClass}">${cellDay}</span></td>`
      );
    }
    rows.push(`<tr>${cells.join('')}</tr>`);
  }

  const holidayLegendHtml = hasHolidayThisWeek
    ? `<span class="mc-legend-dot mc-legend-holiday" title="Día festivo o no lectivo"><span class="mc-dot"></span>Festivo</span>`
    : '';

  return `<div class="ceplus-mini-cal" data-testid="menu-mini-calendar">
    <div class="mc-top-bar">
      <span class="mc-month-name">${escapeHtml(monthTitle)}</span>
      <span class="mc-legend">
        <span class="mc-legend-dot mc-legend-week"><span class="mc-dot"></span>Menú</span>
        ${holidayLegendHtml}
      </span>
    </div>
    <table class="mc-grid" role="presentation">
      <thead>
        <tr>
          <th>L</th><th>M</th><th>X</th><th>J</th><th>V</th><th class="mc-wknd">S</th><th class="mc-wknd">D</th>
        </tr>
      </thead>
      <tbody>
        ${rows.join('')}
      </tbody>
    </table>
    <div class="mc-range-caption">${escapeHtml(shortRange)}</div>
  </div>`;
}

/**
 * Iconos vectoriales compactos y coloridos para cada tiempo del menú (Primero, Segundo, Postre).
 */
export const COURSE_MINI_ICONS_SVG = {
  primero: `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" style="display:inline-block;vertical-align:-2px;margin-right:4px;flex-shrink:0;"><path d="M4 12h16a8 8 0 0 1-16 0z" fill="#f97316"/><path d="M3 12h18" stroke="#c2410c" stroke-width="2" stroke-linecap="round"/><path d="M9 19h6" stroke="#c2410c" stroke-width="2" stroke-linecap="round"/><path d="M9 8c0-1.5 1-2 1-3M13 8c0-1.5 1-2 1-3M16.5 8.5c0-1.2.8-1.6.8-2.5" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  segundo: `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" style="display:inline-block;vertical-align:-2px;margin-right:4px;flex-shrink:0;"><path d="M3 12c2.5-4 7-5.5 11.5-4 2 .7 3.8 2 5 4-1.2 2-3 3.3-5 4C10 17.5 5.5 16 3 12z" fill="#0ea5e9"/><path d="M19 12l3.5-3.2v6.4L19 12z" fill="#0284c7"/><circle cx="8" cy="11" r="1.2" fill="#ffffff"/></svg>`,
  postre: `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" style="display:inline-block;vertical-align:-2px;margin-right:4px;flex-shrink:0;"><path d="M12 7.5c-2.8-1.5-6.5.3-6.5 4.8 0 4.2 2.8 7.7 5.2 7.7 1 0 1.1-.6 1.3-.6s.3.6 1.3.6c2.4 0 5.2-3.5 5.2-7.7 0-4.5-3.7-6.3-6.5-4.8z" fill="#ef4444"/><path d="M12 7.2c0-2 1.2-3.4 2.5-4" fill="none" stroke="#78350f" stroke-width="1.8" stroke-linecap="round"/><path d="M12.3 6.5c1.8-2.5 4.4-2.5 5.2-1.2-.8 1.8-3.2 2.2-5.2 1.2z" fill="#22c55e"/></svg>`,
};

/**
 * Pequeño adorno vectorial de hojas y frutas para la esquina del pie de página (sin solapar texto).
 */
export const FOOTER_FOOD_ACCENT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="58" height="20" viewBox="0 0 58 20" aria-hidden="true" style="display:block;flex-shrink:0;">
  <circle cx="9" cy="11" r="6" fill="#ef4444"/>
  <path d="M9 5c1.5-3 4-3 5-2-1 2-3.2 2.4-5 2z" fill="#22c55e"/>
  <circle cx="7" cy="9.5" r="1.3" fill="#fca5a5"/>
  <path d="M23 15.5l4-10.5 3.5 1.5-4 10.5c-.6 1.3-2 1.8-3 1.2s-1.1-1.5-.5-2.7z" fill="#f97316"/>
  <path d="M28.5 5.5c-.4-2 .4-3.5 1.6-4.2M29.8 6c1.2-1.4 2.6-1.8 3.8-1.4" stroke="#16a34a" stroke-width="1.6" stroke-linecap="round" fill="none"/>
  <circle cx="43" cy="11.5" r="5.5" fill="#fbbf24"/>
  <circle cx="43" cy="11.5" r="3.6" fill="#fef08a"/>
  <path d="M43 8v7M39.5 11.5h7" stroke="#f59e0b" stroke-width="1.1"/>
  <path d="M51 11c1.8-2.6 4.4-3 6-1.5-1.6 2.6-4.2 3-6 1.5z" fill="#10b981"/>
</svg>`;

/**
 * Ilustraciones vectoriales integradas (SVG) de alimentos saludables alegres y coloridos
 * (frutas, verduras, legumbres, pescado y cubiertos) adaptadas a la temporada.
 * 100% vectoriales para máxima nitidez al exportar a PDF y JPG con html2canvas.
 */
export function buildSeasonalFoodBannerSvg(season: MenuSeason): string {
  const seasonalBadge =
    season === 'otono'
      ? `<!-- Calabaza de otoño -->
         <g transform="translate(262, 16)">
           <ellipse cx="22" cy="36" rx="22" ry="18" fill="#f97316"/>
           <ellipse cx="14" cy="36" rx="11" ry="17" fill="#fb923c"/>
           <ellipse cx="30" cy="36" rx="11" ry="17" fill="#ea580c"/>
           <ellipse cx="22" cy="36" rx="8" ry="18" fill="#fdba74" opacity="0.45"/>
           <path d="M21 19c0-5 3-8 6-9" fill="none" stroke="#15803d" stroke-width="4" stroke-linecap="round"/>
           <path d="M24 18c4-4 10-3 11 1-4 2-8 2-11-1z" fill="#22c55e"/>
           <circle cx="17" cy="34" r="1.8" fill="#7c2d12"/>
           <circle cx="27" cy="34" r="1.8" fill="#7c2d12"/>
           <path d="M19 40c1.8 2 4.2 2 6 0" fill="none" stroke="#7c2d12" stroke-width="1.8" stroke-linecap="round"/>
         </g>`
      : season === 'primavera'
        ? `<!-- Fresa alegre de primavera -->
           <g transform="translate(266, 16)">
             <path d="M22 14c12 0 18 8 15 20-2.5 10-10 18-15 18s-12.5-8-15-18C4 22 10 14 22 14z" fill="#ef4444"/>
             <path d="M12 16c4-4 16-4 20 0-4 3-7 2-10 5-3-3-6-2-10-5z" fill="#22c55e"/>
             <path d="M22 13v-5" stroke="#15803d" stroke-width="3" stroke-linecap="round"/>
             <circle cx="14" cy="26" r="1.3" fill="#fef08a"/>
             <circle cx="29" cy="27" r="1.3" fill="#fef08a"/>
             <circle cx="22" cy="44" r="1.3" fill="#fef08a"/>
             <circle cx="17" cy="34" r="1.8" fill="#450a0a"/>
             <circle cx="27" cy="34" r="1.8" fill="#450a0a"/>
             <path d="M19.5 39c1.5 1.8 3.5 1.8 5 0" fill="none" stroke="#450a0a" stroke-width="1.8" stroke-linecap="round"/>
           </g>`
        : season === 'verano'
          ? `<!-- Rodaja de sandía de verano -->
             <g transform="translate(256, 20)">
               <path d="M4 22a24 24 0 0 0 48 0z" fill="#16a34a"/>
               <path d="M8 22a20 20 0 0 0 40 0z" fill="#bbf7d0"/>
               <path d="M11 22a17 17 0 0 0 34 0z" fill="#f43f5e"/>
               <circle cx="21" cy="29" r="1.6" fill="#1e293b"/>
               <circle cx="28" cy="34" r="1.6" fill="#1e293b"/>
               <circle cx="35" cy="29" r="1.6" fill="#1e293b"/>
               <circle cx="25" cy="25" r="1.2" fill="#ffffff" opacity="0.7"/>
               <path d="M24 31c2 1.8 6 1.8 8 0" fill="none" stroke="#881337" stroke-width="1.6" stroke-linecap="round"/>
             </g>`
          : `<!-- Mandarina/Naranja de invierno -->
             <g transform="translate(264, 16)">
               <circle cx="22" cy="35" r="19" fill="#fb923c"/>
               <circle cx="20" cy="33" r="16" fill="#fdba74" opacity="0.35"/>
               <path d="M22 16c0-4 2.5-6.5 5-7.5" fill="none" stroke="#78350f" stroke-width="3" stroke-linecap="round"/>
               <path d="M23 15c4-4 11-3.5 13 0.5-4 3-9.5 3-13-.5z" fill="#22c55e"/>
               <circle cx="16.5" cy="34" r="1.8" fill="#7c2d12"/>
               <circle cx="27.5" cy="34" r="1.8" fill="#7c2d12"/>
               <path d="M19 40c1.8 2 4.2 2 6 0" fill="none" stroke="#7c2d12" stroke-width="1.8" stroke-linecap="round"/>
               <circle cx="13" cy="38" r="2.2" fill="#f97316" opacity="0.5"/>
               <circle cx="31" cy="38" r="2.2" fill="#f97316" opacity="0.5"/>
             </g>`;

  const bgAccentColor =
    season === 'otono'
      ? '#fef3c7'
      : season === 'primavera'
        ? '#dcfce7'
        : season === 'verano'
          ? '#e0f2fe'
          : '#ecfdf5';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 84" width="330" height="84" role="img" aria-label="Ilustración saludable de frutas, verduras, legumbres, pescado y cubiertos" style="display:block;max-width:100%;height:auto;">
    <!-- Fondo suave orgánico de cápsula -->
    <rect x="2" y="4" width="326" height="76" rx="18" fill="${bgAccentColor}" opacity="0.72"/>
    <circle cx="48" cy="20" r="3" fill="#fbbf24" opacity="0.75"/>
    <circle cx="154" cy="14" r="2.6" fill="#34d399" opacity="0.8"/>
    <circle cx="246" cy="16" r="3" fill="#38bdf8" opacity="0.75"/>
    <circle cx="314" cy="66" r="2.6" fill="#fb7185" opacity="0.7"/>

    <!-- 1. Manzana roja brillante -->
    <g transform="translate(12, 16)">
      <path d="M21 15c-6-3-14 .8-14 11 0 10.5 6.5 21 12 21 2.2 0 2.5-1.5 3-1.5s.8 1.5 3 1.5c5.5 0 12-10.5 12-21 0-10.2-8-14-14-11z" fill="#ef4444"/>
      <ellipse cx="14" cy="25" rx="3" ry="6" fill="#fca5a5" opacity="0.55" transform="rotate(-14 14 25)"/>
      <path d="M21 15c0-5 2.5-8 5.5-9.5" fill="none" stroke="#78350f" stroke-width="3" stroke-linecap="round"/>
      <path d="M22 13c4-5.5 10.5-5.5 12.5-2-2.2 4.2-7.5 5-12.5 2z" fill="#22c55e"/>
      <circle cx="17" cy="31" r="1.7" fill="#450a0a"/>
      <circle cx="26" cy="31" r="1.7" fill="#450a0a"/>
      <path d="M19.2 35.5c1.3 1.6 3.3 1.6 4.6 0" fill="none" stroke="#450a0a" stroke-width="1.6" stroke-linecap="round"/>
    </g>

    <!-- 2. Zanahoria y Brócoli saludables -->
    <g transform="translate(64, 15)">
      <!-- Brócoli -->
      <path d="M25 36h9l-1.5 14h-6z" fill="#86efac"/>
      <circle cx="22" cy="28" r="9.5" fill="#16a34a"/>
      <circle cx="32" cy="24" r="10.5" fill="#22c55e"/>
      <circle cx="40" cy="30" r="8.5" fill="#15803d"/>
      <circle cx="29" cy="33" r="8" fill="#16a34a"/>
      <circle cx="30" cy="22" r="2.2" fill="#86efac" opacity="0.6"/>
      <!-- Zanahoria inclinada -->
      <g transform="rotate(-24 14 35)">
        <path d="M7 22c0-3 2.5-5 6.5-5s6.5 2 6.5 5l-4.5 28c-.4 2.2-3.6 2.2-4 0L7 22z" fill="#f97316"/>
        <path d="M10 25h5M11 32h4M11.5 39h3" stroke="#fed7aa" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M13.5 17c-2-5-6-7-8-6M13.5 17c0-6 1-9 3-10M13.5 17c3-4 6.5-5.5 8.5-4" fill="none" stroke="#16a34a" stroke-width="2.6" stroke-linecap="round"/>
      </g>
    </g>

    <!-- 3. Cuenco caliente de legumbres con cubiertos -->
    <g transform="translate(124, 14)">
      <!-- Tenedor izquierdo -->
      <path d="M5 10v10M9 10v10M13 10v10M5 18c0 3 2 4 4 4s4-1 4-4M9 22v28" fill="none" stroke="#64748b" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Cuchara derecha -->
      <ellipse cx="66" cy="17" rx="5" ry="7.5" fill="#94a3b8"/>
      <path d="M66 24.5V50" stroke="#64748b" stroke-width="2.4" stroke-linecap="round"/>
      <!-- Vapor cálido -->
      <path d="M30 14c0-3 2.5-3.5 2.5-6.5M38 12c0-3 2.5-3.5 2.5-6.5M46 14c0-3 2.5-3.5 2.5-6.5" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/>
      <!-- Legumbres asomando -->
      <ellipse cx="38" cy="30" rx="20" ry="7" fill="#d97706"/>
      <circle cx="28" cy="28" r="3.4" fill="#fbbf24"/>
      <circle cx="35" cy="26" r="3.2" fill="#b45309"/>
      <circle cx="42" cy="27" r="3.5" fill="#22c55e"/>
      <circle cx="48" cy="29" r="3" fill="#f97316"/>
      <circle cx="32" cy="30" r="2.8" fill="#fef08a"/>
      <!-- Cuenco -->
      <path d="M16 30h44a22 21 0 0 1-44 0z" fill="#0f766e"/>
      <path d="M22 36h32" stroke="#5eead4" stroke-width="2.2" stroke-linecap="round" opacity="0.8"/>
      <rect x="29" y="50" width="18" height="4" rx="2" fill="#115e59"/>
    </g>

    <!-- 4. Pescado azul mediterráneo alegre -->
    <g transform="translate(202, 22)">
      <path d="M3 22c6-12 19-16 32-11 6 2.3 10 6 13 11-3 5-7 8.7-13 11C22 38 9 34 3 22z" fill="#0ea5e9"/>
      <path d="M44 22l12-10v20L44 22z" fill="#0284c7"/>
      <path d="M20 11c4-4 9-5 13-3l-5 5z" fill="#38bdf8"/>
      <path d="M24 33c3 3 7 3.5 10 2l-4-4z" fill="#38bdf8"/>
      <path d="M23 16c-2 4-2 8 0 12M30 17c-2 3.5-2 6.5 0 10" fill="none" stroke="#bae6fd" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="14" cy="19" r="3" fill="#ffffff"/>
      <circle cx="13.5" cy="19" r="1.5" fill="#0f172a"/>
      <path d="M10 25c2 1.6 4.5 1.6 6.2.2" fill="none" stroke="#0c4a6e" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="1" cy="11" r="2" fill="#7dd3fc"/>
      <circle cx="5" cy="6" r="1.4" fill="#bae6fd"/>
    </g>

    <!-- 5. Fruta/hortaliza de temporada -->
    ${seasonalBadge}
  </svg>`;
}

/**
 * Sanitiza estrictamente una ilustración SVG generada por IA para asegurar
 * que sea segura (sin scripts, foreignObject, enlaces ni manejadores) y escalable.
 */
export function sanitizeAiFoodBannerSvg(rawInput: string): string | null {
  let raw = String(rawInput ?? '').trim();
  if (!raw) return null;

  // Extraer solo el bloque <svg ...>...</svg> si viene rodeado de texto o markdown
  const match = raw.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!match) return null;
  raw = match[0];

  // Eliminar elementos y atributos peligrosos
  raw = raw
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|image|use|a|animate|set)\b[\s\S]*?(?:<\/\1>|\/?>)/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/url\s*\(\s*["']?\s*(?:https?:|javascript:|data:)[^)]*\)/gi, '')
    .replace(/@import\s+[^;]+;/gi, '');

  // Asegurar viewBox y dimensiones responsivas dentro de la cabecera
  if (!/viewBox\s*=/i.test(raw)) {
    raw = raw.replace(/<svg\b/i, '<svg viewBox="0 0 330 84"');
  }
  raw = raw.replace(
    /<svg\b([^>]*)>/i,
    (_full, attrs: string) => {
      const cleanedAttrs = attrs
        .replace(/\b(?:width|height|style)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .trim();
      return `<svg ${cleanedAttrs} width="330" height="84" preserveAspectRatio="xMidYMid meet" style="display:block;max-width:100%;max-height:84px;height:auto;">`;
    }
  );

  // Verificar que contiene primitivas vectoriales reales
  if (!/<(path|circle|ellipse|rect|polygon|polyline|g)\b/i.test(raw)) {
    return null;
  }

  return raw;
}
