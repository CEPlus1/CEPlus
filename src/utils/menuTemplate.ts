import {
  ALLERGENS,
  AllergenId,
  DAYS_OF_WEEK,
  DayOfWeek,
  HolidayEntry,
  Ingredient,
  Recipe,
  School,
  WeekMenu,
} from '../types';
import {
  renderDishAllergenIconsHtml,
  renderHeaderAllergenLegendHtml,
} from './allergenIcons';
import { CalendarWeekInfo } from './calendarDates';
import { getRecipeAllergens } from './calculations';
import {
  COURSE_MINI_ICONS_SVG,
  FOOTER_FOOD_ACCENT_SVG,
  MENU_SEASON_LABELS,
  MenuSeason,
  buildMiniCalendarHtml,
  buildSeasonalFoodBannerSvg,
  detectSeasonFromMonth,
  formatShortSpanishWeekDateRange,
  getPrimaryMonthOfWeek,
  sanitizeAiFoodBannerSvg,
} from './menuVisuals';
import {
  COURSE_CARTOON_ILLUSTRATIONS_SVG,
  HERO_MASCOTS,
  buildHeroMascotBannerHtml,
} from './menuCharacters';
import {
  DEFAULT_MENU_FORMAT_ID,
  MENU_FORMAT_OPTIONS,
  MenuFormatId,
  MenuFormatOption,
  getMenuFormatOption,
  getMenuFormatTemplateHtml,
} from './menuFormatTemplates';
import { formatSecondWithSideDish } from './sideDishUtils';
import { getHolidayDisplayMeta } from './spanishSchoolCalendar';
import { escapeHtml } from './technicalSheetTemplate';

export {
  COURSE_CARTOON_ILLUSTRATIONS_SVG,
  DEFAULT_MENU_FORMAT_ID,
  HERO_MASCOTS,
  MENU_FORMAT_OPTIONS,
  buildHeroMascotBannerHtml,
  getMenuFormatOption,
  getMenuFormatTemplateHtml,
};
export type { MenuFormatId, MenuFormatOption };

export interface MenuTemplatePlaceholderInfo {
  token: string;
  label: string;
  description: string;
}

export const MENU_TEMPLATE_PLACEHOLDERS: MenuTemplatePlaceholderInfo[] = [
  {
    token: '{{logo_colegio}}',
    label: 'Logo colegio',
    description: 'Logotipo personalizado del centro escolar activo',
  },
  {
    token: '{{nombre_colegio}}',
    label: 'Nombre colegio',
    description: 'Nombre oficial del centro escolar',
  },
  {
    token: '{{ilustracion_alimentos}}',
    label: 'Ilustración alimentos',
    description: 'Banner vectorial colorido de alimentos saludables de temporada',
  },
  {
    token: '{{mini_calendario}}',
    label: 'Mini-calendario visual',
    description: 'Calendario mensual con la semana planificada y festivos resaltados',
  },
  {
    token: '{{rango_fechas}}',
    label: 'Rango semanal completo',
    description: 'Ej.: "Del 30 de noviembre al 4 de diciembre de 2026"',
  },
  {
    token: '{{rango_fechas_corto}}',
    label: 'Rango semanal corto',
    description: 'Ej.: "Del 30 nov al 4 dic"',
  },
  {
    token: '{{lunes_fecha}}',
    label: 'Fecha Lunes (…Viernes)',
    description: 'Fecha exacta de cada día (lunes_fecha … viernes_fecha)',
  },
  {
    token: '{{lunes_primero}}',
    label: 'Primero Lunes (…Viernes)',
    description: 'Primer plato de cada día (o aviso de FESTIVO)',
  },
  {
    token: '{{lunes_segundo}}',
    label: 'Segundo Lunes (…Viernes)',
    description: 'Segundo plato de cada día',
  },
  {
    token: '{{lunes_postre}}',
    label: 'Postre Lunes (…Viernes)',
    description: 'Postre de cada día',
  },
  {
    token: '{{lunes_alergenos}}',
    label: 'Alérgenos Lunes (…Viernes)',
    description: 'Alérgenos presentes en los platos de cada día',
  },
  {
    token: '{{lunes_contenido}}',
    label: 'Columna completa día',
    description: 'Bloque estructurado de platos o columna FESTIVO (lunes_contenido … viernes_contenido)',
  },
  {
    token: '{{leyenda_alergenos_visual}}',
    label: 'Leyenda visual alérgenos (14 SVG)',
    description: 'Cuadrícula compacta con los 14 pictogramas circulares oficiales en SVG',
  },
  {
    token: '{{filas_menu_semanal}}',
    label: 'Filas Primero/Segundo/Postre',
    description: 'Filas con columna izquierda de tiempos, platos, iconos de alérgenos y festivos',
  },
  {
    token: '{{leyenda_alergenos}}',
    label: 'Leyenda alérgenos (texto)',
    description: 'Resumen en texto de los 14 alérgenos UE 1169/2011 (para plantillas heredadas)',
  },
  {
    token: '{{notas_pie}}',
    label: 'Notas al pie',
    description: 'Nota breve de aceite de oliva virgen extra y dietas adaptadas',
  },
];

export const A4_LANDSCAPE_WIDTH_PX = 1123;
export const A4_LANDSCAPE_HEIGHT_PX = 794;

const FALLBACK_CEPLUS_LOGO_HTML = `<svg xmlns="http://www.w3.org/2000/svg" width="54" height="54" viewBox="0 0 40 40" role="img" aria-label="CEPlus"><rect width="40" height="40" rx="8" fill="#0F2942"/><circle cx="19" cy="21" r="10.5" fill="none" stroke="#FFFFFF" stroke-width="2"/><path d="M13 24.5C13 17.5 19.5 14 25.5 14C25.5 21.5 20.5 26 14 25.5Z" fill="#10B981"/><path d="M29.5 8.5V15.5M26 12H33" stroke="#10B981" stroke-width="2.4" stroke-linecap="round"/></svg>`;

/**
 * Plantilla visual por defecto (Formato 1 — Multicolor Escolar), optimizada para caber SIEMPRE
 * en una sola hoja A4 horizontal (297mm × 210mm / 1123×794px).
 */
export const DEFAULT_MENU_TEMPLATE_HTML = getMenuFormatTemplateHtml(
  DEFAULT_MENU_FORMAT_ID
);

function dayInfoToDate(
  dayInfo: CalendarWeekInfo['days'][number] | undefined
): Date | null {
  if (!dayInfo) return null;
  if (
    typeof dayInfo.year === 'number' &&
    typeof dayInfo.month === 'number' &&
    typeof dayInfo.day === 'number'
  ) {
    return new Date(dayInfo.year, dayInfo.month, dayInfo.day);
  }
  return null;
}

/**
 * Formatea el rango de fechas de una semana escolar en español natural:
 * - Mismo mes: "Del 2 al 6 de noviembre de 2026"
 * - Distinto mes: "Del 30 de noviembre al 4 de diciembre de 2026"
 * - Distinto año: "Del 28 de diciembre de 2026 al 1 de enero de 2027"
 */
export function formatSpanishWeekDateRange(weekInfo: CalendarWeekInfo): string {
  const first = dayInfoToDate(weekInfo.days[0]);
  const last = dayInfoToDate(weekInfo.days[weekInfo.days.length - 1]);
  if (!first || !last) return weekInfo.rangeLabel;

  const monthFmt = new Intl.DateTimeFormat('es-ES', { month: 'long' });
  const startDay = first.getDate();
  const endDay = last.getDate();
  const startMonth = monthFmt.format(first).toLowerCase();
  const endMonth = monthFmt.format(last).toLowerCase();
  const startYear = first.getFullYear();
  const endYear = last.getFullYear();

  if (startYear === endYear && first.getMonth() === last.getMonth()) {
    return `Del ${startDay} al ${endDay} de ${endMonth} de ${endYear}`;
  }
  if (startYear === endYear) {
    return `Del ${startDay} de ${startMonth} al ${endDay} de ${endMonth} de ${endYear}`;
  }
  return `Del ${startDay} de ${startMonth} de ${startYear} al ${endDay} de ${endMonth} de ${endYear}`;
}

/**
 * Sanitiza plantillas HTML/CSS de menús (generadas por IA, subidas como HTML o editadas)
 * eliminando scripts, iframes, formularios, manejadores inline y esquemas peligrosos.
 */
export function sanitizeMenuTemplateHtml(rawHtml: string): string {
  let clean = String(rawHtml ?? '').trim();
  if (!clean) return DEFAULT_MENU_TEMPLATE_HTML;

  clean = clean
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '')
    .replace(
      /<(iframe|object|embed|applet|form|base|link)\b[\s\S]*?(?:<\/\1>|\/?>)/gi,
      ''
    )
    .replace(/<meta\b[^>]*http-equiv[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /(href|src|action)\s*=\s*(["'])\s*(?:javascript|vbscript):[^"']*\2/gi,
      '$1="#"'
    )
    .replace(
      /(href|src|action)\s*=\s*(?:javascript|vbscript):[^\s>]+/gi,
      '$1="#"'
    )
    .replace(/@import\s+[^;]+;/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\s*\(\s*["']?\s*(?:javascript|vbscript):[^)]*\)/gi, '');

  return clean;
}

function buildSafeSchoolLogoHtml(school: School): string {
  if (
    typeof school.logoDataUrl === 'string' &&
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(
      school.logoDataUrl.trim()
    )
  ) {
    return `<img src="${school.logoDataUrl.trim()}" alt="Logotipo de ${escapeHtml(school.name)}" style="max-height:54px;max-width:220px;width:auto;height:auto;object-fit:contain;display:block;" />`;
  }
  return FALLBACK_CEPLUS_LOGO_HTML;
}

function buildDayAllergensSummary(
  recipes: Array<Recipe | undefined>,
  ingredientsMap: Map<string, Ingredient>
): { codesText: string; fullText: string } {
  const allergenSet = new Set<string>();
  for (const r of recipes) {
    if (!r) continue;
    for (const a of getRecipeAllergens(r, ingredientsMap)) {
      allergenSet.add(a);
    }
  }
  if (allergenSet.size === 0) {
    return {
      codesText: 'Sin alérgenos declarados',
      fullText: 'Sin alérgenos declarados',
    };
  }
  const matched = ALLERGENS.filter((def) => allergenSet.has(def.id));
  return {
    codesText: matched.map((a) => `${a.shortCode} (${a.label})`).join(' · '),
    fullText: matched.map((a) => a.label).join(', '),
  };
}

function buildHolidayBlockHtml(holiday: HolidayEntry): string {
  const meta = getHolidayDisplayMeta(holiday);
  const reasonHtml = holiday.reason?.trim()
    ? `<div class="ceplus-holiday-reason">${escapeHtml(holiday.reason.trim())}</div>`
    : '';
  return `<div class="ceplus-holiday-box" data-holiday="${holiday.type}">
    <div class="ceplus-holiday-title">${escapeHtml(meta.badgeLabel)}</div>
    ${reasonHtml}
    <div class="ceplus-holiday-sub">Sin servicio de comedor</div>
  </div>`;
}

function buildDayContentHtml(params: {
  primero?: Recipe;
  segundo?: Recipe;
  guarnicion?: Recipe;
  postre?: Recipe;
  holiday?: HolidayEntry;
  ingredientsMap: Map<string, Ingredient>;
}): string {
  if (params.holiday) {
    return buildHolidayBlockHtml(params.holiday);
  }
  const hasAny = Boolean(
    params.primero || params.segundo || params.guarnicion || params.postre
  );
  if (!hasAny) {
    return `<div style="padding:24px 8px;text-align:center;color:#94a3b8;font-size:12px;font-style:italic;">Sin menú asignado para este día</div>`;
  }

  const renderCourseSnippet = (
    courseClass: string,
    iconSvg: string,
    label: string,
    displayName: string,
    allergens: AllergenId[]
  ) => {
    const hasDish = Boolean(displayName);
    const iconsHtml = renderDishAllergenIconsHtml(allergens, 18);
    return `<div class="course-block">
      <div class="course-label ${courseClass}">${iconSvg}<span>${label}</span></div>
      <div class="course-dish${hasDish ? '' : ' empty'}">${escapeHtml(displayName || 'Sin asignar')}</div>
      ${iconsHtml}
    </div>`;
  };

  const primeroAllergens = params.primero
    ? getRecipeAllergens(params.primero, params.ingredientsMap)
    : [];
  const segundoAllergens = Array.from(
    new Set([
      ...(params.segundo ? getRecipeAllergens(params.segundo, params.ingredientsMap) : []),
      ...(params.guarnicion
        ? getRecipeAllergens(params.guarnicion, params.ingredientsMap)
        : []),
    ])
  );
  const postreAllergens = params.postre
    ? getRecipeAllergens(params.postre, params.ingredientsMap)
    : [];

  return (
    renderCourseSnippet(
      'course-primero',
      COURSE_MINI_ICONS_SVG.primero,
      'Primero',
      params.primero?.name ?? '',
      primeroAllergens
    ) +
    renderCourseSnippet(
      'course-segundo',
      COURSE_MINI_ICONS_SVG.segundo,
      'Segundo',
      formatSecondWithSideDish(params.segundo?.name, params.guarnicion?.name),
      segundoAllergens
    ) +
    renderCourseSnippet(
      'course-postre',
      COURSE_MINI_ICONS_SVG.postre,
      'Postre',
      params.postre?.name ?? '',
      postreAllergens
    )
  );
}

interface DayComputedData {
  dayKey: DayOfWeek;
  dayLabel: string;
  shortDate: string;
  holiday?: HolidayEntry;
  primero?: Recipe;
  segundo?: Recipe;
  guarnicion?: Recipe;
  segundoDisplayName: string;
  postre?: Recipe;
  primeroAllergens: AllergenId[];
  segundoAllergens: AllergenId[];
  postreAllergens: AllergenId[];
}

function buildWeeklyMenuTableRowsHtml(daysData: DayComputedData[]): string {
  const courseRows: Array<{
    key: 'primero' | 'segundo' | 'postre';
    label: string;
    iconSvg: string;
    rowIndex: number;
  }> = [
    { key: 'primero', label: 'Primero', iconSvg: COURSE_CARTOON_ILLUSTRATIONS_SVG.primero, rowIndex: 0 },
    { key: 'segundo', label: 'Segundo', iconSvg: COURSE_CARTOON_ILLUSTRATIONS_SVG.segundo, rowIndex: 1 },
    { key: 'postre', label: 'Postre', iconSvg: COURSE_CARTOON_ILLUSTRATIONS_SVG.postre, rowIndex: 2 },
  ];

  return courseRows
    .map((course) => {
      const cellsHtml = daysData
        .map((day) => {
          if (day.holiday) {
            if (course.rowIndex > 0) {
              // Ocupado por rowspan="3" desde la fila de Primero
              return '';
            }
            const holidayClass = getHolidayDisplayMeta(day.holiday).exportCellClass;
            return `<td rowspan="3" class="${holidayClass}" data-day="${day.dayKey}">${buildHolidayBlockHtml(day.holiday)}</td>`;
          }

          const displayName =
            course.key === 'primero'
              ? day.primero?.name ?? ''
              : course.key === 'segundo'
                ? day.segundoDisplayName
                : day.postre?.name ?? '';
          const allergens =
            course.key === 'primero'
              ? day.primeroAllergens
              : course.key === 'segundo'
                ? day.segundoAllergens
                : day.postreAllergens;

          const dishTitleHtml = `<div class="dish-title-wrap"><div class="dish-title${displayName ? '' : ' empty'}">${escapeHtml(displayName || 'Sin asignar')}</div></div>`;
          const allergenIconsHtml = renderDishAllergenIconsHtml(allergens, 19);

          return `<td class="dish-cell ceplus-school-day" data-day="${day.dayKey}" data-course="${course.key}"><div class="dish-cell-inner">${dishTitleHtml}${allergenIconsHtml}</div></td>`;
        })
        .join('');

      return `<tr class="course-row-${course.key}">
        <th scope="row" class="course-col-cell course-col-${course.key}">
          <div class="course-pill-card">
            <span class="course-pill-icon">${course.iconSvg}</span>
            <span class="course-pill-name">${course.label}</span>
          </div>
        </th>
        ${cellsHtml}
      </tr>`;
    })
    .join('\n');
}

function buildWeeklyMenuCardsHtml(daysData: DayComputedData[]): string {
  return daysData
    .map((day) => {
      const headerHtml = `<div class="day-card-header">
        <span class="day-card-name">${escapeHtml(day.dayLabel)}</span>
        <span class="day-card-date">${escapeHtml(day.shortDate)}</span>
      </div>`;

      if (day.holiday) {
        const holidayModifier =
          day.holiday.type === 'festivo_nacional'
            ? ' day-card-holiday-nacional'
            : day.holiday.type === 'vacaciones'
              ? ' day-card-holiday-vacaciones'
              : day.holiday.type === 'no_lectivo'
                ? ' day-card-holiday-no-lectivo'
                : ' day-card-holiday-festivo';
        return `<article class="day-card day-card-${day.dayKey}${holidayModifier}" data-day="${day.dayKey}">
          ${headerHtml}
          <div class="day-card-holiday-wrap">${buildHolidayBlockHtml(day.holiday)}</div>
        </article>`;
      }

      const renderSlot = (
        key: 'primero' | 'segundo' | 'postre',
        label: string,
        iconSvg: string,
        displayName: string,
        allergens: AllergenId[]
      ) => {
        const dishTitleHtml = `<div class="dish-title-wrap"><div class="dish-title${displayName ? '' : ' empty'}">${escapeHtml(displayName || 'Sin asignar')}</div></div>`;
        const iconsHtml = renderDishAllergenIconsHtml(allergens, 19);
        return `<div class="card-course-slot card-course-${key}" data-course="${key}">
          <div class="card-course-label">${iconSvg}<span>${label}</span></div>
          <div class="dish-cell-inner">
            ${dishTitleHtml}
            ${iconsHtml}
          </div>
        </div>`;
      };

      const bodyHtml = `<div class="day-card-body">
        ${renderSlot('primero', 'Primero', COURSE_CARTOON_ILLUSTRATIONS_SVG.primero, day.primero?.name ?? '', day.primeroAllergens)}
        ${renderSlot('segundo', 'Segundo', COURSE_CARTOON_ILLUSTRATIONS_SVG.segundo, day.segundoDisplayName, day.segundoAllergens)}
        ${renderSlot('postre', 'Postre', COURSE_CARTOON_ILLUSTRATIONS_SVG.postre, day.postre?.name ?? '', day.postreAllergens)}
      </div>`;

      return `<article class="day-card day-card-${day.dayKey}" data-day="${day.dayKey}">
        ${headerHtml}
        ${bodyHtml}
      </article>`;
    })
    .join('\n');
}

/**
 * Reglas CSS garantizadas para impresión A4 Horizontal en una sola hoja,
 * columnas de igual ancho en tablas, mini-calendario visual y estilos diferenciados de días festivos
 * incluso en plantillas personalizadas generadas por IA.
 */
const ENFORCED_LANDSCAPE_AND_HOLIDAY_CSS = `
  @page { size: A4 landscape; margin: 0; }
  html, body {
    width: ${A4_LANDSCAPE_WIDTH_PX}px !important;
    height: ${A4_LANDSCAPE_HEIGHT_PX}px !important;
    margin: 0 !important;
    overflow: hidden !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  table { table-layout: fixed; }
  /* Alineación uniforme de celdas/bloques de plato en los 4 formatos (vista previa, PDF y JPG) */
  /* height: 1px en <td> permite que .dish-cell-inner { height: 100% } ocupe toda la fila manteniendo las 3 filas iguales (33.333%) incluso con festivos rowspan="3" */
  table.ceplus-menu-table tbody td.dish-cell {
    height: 1px;
  }
  .dish-cell-inner {
    width: 100%;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: center;
    text-align: center;
  }
  .dish-title-wrap {
    flex: 1 1 auto;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .dish-title-wrap .dish-title {
    width: 100%;
    text-align: center;
  }
  .dish-cell-inner .dish-allergens-row {
    margin-top: auto;
    padding-top: 6px;
    padding-bottom: 2px;
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }
  .ceplus-holiday-cell {
    background-color: #fffbeb !important;
    color: #92400e !important;
    text-align: center !important;
    vertical-align: middle !important;
  }
  table.ceplus-menu-table tbody td.ceplus-holiday-nacional,
  .ceplus-holiday-nacional {
    background: #fff1f2 !important;
    background-color: #fff1f2 !important;
    color: #9f1239 !important;
  }
  .ceplus-holiday-nacional .ceplus-holiday-box,
  .day-card-holiday-nacional .ceplus-holiday-box {
    border-color: #e11d48 !important;
    background: #ffe4e6 !important;
    color: #9f1239 !important;
  }
  table.ceplus-menu-table tbody td.ceplus-holiday-vacaciones,
  .ceplus-holiday-vacaciones {
    background: #f0f9ff !important;
    background-color: #f0f9ff !important;
    color: #075985 !important;
  }
  .ceplus-holiday-vacaciones .ceplus-holiday-box,
  .day-card-holiday-vacaciones .ceplus-holiday-box {
    border-color: #0284c7 !important;
    background: #e0f2fe !important;
    color: #075985 !important;
  }
  table.ceplus-menu-table tbody td.ceplus-holiday-no-lectivo,
  .ceplus-holiday-no-lectivo {
    background: #f1f5f9 !important;
    background-color: #f1f5f9 !important;
    color: #334155 !important;
  }
  .ceplus-holiday-no-lectivo .ceplus-holiday-box,
  .day-card-holiday-no-lectivo .ceplus-holiday-box {
    border-color: #64748b !important;
    background: #e2e8f0 !important;
    color: #334155 !important;
  }
  .ceplus-holiday-title {
    font-size: 13.5px !important;
    line-height: 1.2 !important;
  }
  .ceplus-holiday-inline-badge {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 4px;
    background: #fef3c7;
    border: 1px dashed #d97706;
    color: #92400e;
    font-weight: 800;
    font-size: 12px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .ceplus-holiday-inline-reason {
    margin-top: 5px;
    font-size: 11px;
    font-weight: 600;
    color: #78350f;
  }
  /* Estilos compactos y nítidos del mini-calendario visual en cabecera (optimizado para navegador y html2canvas) */
  .ceplus-mini-cal {
    width: 196px;
    background: #ffffff;
    border: 1.5px solid #cbd5e1;
    border-radius: 10px;
    padding: 5px 7px 6px 7px;
    box-shadow: 0 2px 6px rgba(15, 41, 66, 0.06);
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    color: #0f172a;
  }
  .ceplus-mini-cal .mc-top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    margin-bottom: 4px;
    padding-bottom: 3px;
    border-bottom: 1px solid #e2e8f0;
  }
  .ceplus-mini-cal .mc-month-name {
    font-size: 8.5px;
    line-height: 1.2;
    font-weight: 800;
    letter-spacing: 0.04em;
    color: #0f2942;
    white-space: nowrap;
  }
  .ceplus-mini-cal .mc-legend {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .ceplus-mini-cal .mc-legend-dot {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 7px;
    line-height: 1.2;
    font-weight: 700;
    color: #475569;
  }
  .ceplus-mini-cal .mc-legend-dot .mc-dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    border-radius: 2px;
    vertical-align: middle;
  }
  .ceplus-mini-cal .mc-legend-week .mc-dot {
    background: #059669;
  }
  .ceplus-mini-cal .mc-legend-holiday .mc-dot {
    background: #f59e0b;
  }
  .ceplus-mini-cal table.mc-grid {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  .ceplus-mini-cal table.mc-grid th {
    font-size: 7.5px;
    line-height: 1.2;
    font-weight: 800;
    color: #64748b;
    text-align: center;
    padding: 0 0 3px 0;
    border: 0;
    background: transparent;
  }
  .ceplus-mini-cal table.mc-grid th.mc-wknd {
    color: #94a3b8;
  }
  .ceplus-mini-cal table.mc-grid td.mc-day {
    padding: 1px 1px;
    border: 0;
    text-align: center;
    vertical-align: middle;
    background: transparent;
  }
  .ceplus-mini-cal .mc-chip {
    display: block;
    font-size: 8px;
    line-height: 1.25;
    padding: 1px 0 2px 0;
    font-weight: 600;
    text-align: center;
    border-radius: 3px;
    color: #334155;
    background: transparent;
  }
  .ceplus-mini-cal .mc-chip.mc-day-outside {
    color: #cbd5e1;
    font-weight: 500;
  }
  .ceplus-mini-cal .mc-chip.mc-day-weekend {
    color: #94a3b8;
  }
  .ceplus-mini-cal .mc-chip.mc-day-selected {
    background: #059669 !important;
    color: #ffffff !important;
    font-weight: 800 !important;
  }
  .ceplus-mini-cal .mc-chip.mc-day-holiday {
    background: #f59e0b !important;
    color: #78350f !important;
    font-weight: 800 !important;
  }
  .ceplus-mini-cal .mc-range-caption {
    margin-top: 4px;
    padding: 3px 6px 4px 6px;
    border-radius: 5px;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    text-align: center;
    font-size: 9px;
    line-height: 1.2;
    font-weight: 800;
    color: #065f46;
    white-space: nowrap;
  }
  /* Leyenda visual de los 14 alérgenos oficiales en la zona central de la cabecera */
  .ceplus-header-allergens {
    width: 100%;
    background: #ffffff;
    border: 1.5px solid #d1e7dd;
    border-radius: 10px;
    padding: 6px 10px 6px 10px;
    box-shadow: 0 2px 6px rgba(15, 41, 66, 0.04);
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 4px;
  }
  .ceplus-header-allergens .hl-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 4px;
    border-bottom: 1px solid #e2ece8;
  }
  .ceplus-header-allergens .hl-title {
    font-size: 9px;
    line-height: 1.3;
    font-weight: 800;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: #065f46;
    white-space: nowrap;
  }
  .ceplus-header-allergens .hl-sub {
    font-size: 8px;
    line-height: 1.3;
    font-weight: 600;
    color: #64748b;
    white-space: nowrap;
  }
  .ceplus-header-allergens table.hl-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  .ceplus-header-allergens td.hl-cell {
    padding: 1.5px 2px;
    border: 0;
    vertical-align: middle;
    overflow: visible;
  }
  .ceplus-header-allergens .hl-item {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 4px;
    border-radius: 5px;
    border: 1px solid transparent;
    overflow: visible;
  }
  .ceplus-header-allergens .hl-item-active {
    background: #ecfdf5;
    border-color: #6ee7b7;
  }
  .ceplus-header-allergens .hl-item-muted {
    opacity: 0.5;
  }
  .ceplus-header-allergens .hl-icon {
    display: inline-block;
    width: 15px;
    height: 15px;
    line-height: 0;
    flex-shrink: 0;
  }
  .ceplus-header-allergens .hl-name {
    font-size: 8.5px;
    line-height: 1.4;
    font-weight: 600;
    color: #334155;
    white-space: nowrap;
    overflow: visible;
  }
  .ceplus-header-allergens .hl-item-active .hl-name {
    color: #064e3b;
    font-weight: 800;
  }
  /* Personaje estilo SuperThings + etiqueta cómic debajo del logotipo del centro */
  .ceplus-hero-banner {
    width: 100%;
    height: 100%;
    border-radius: 12px;
    border: 1.5px solid #cbd5e1;
    padding: 2px 9px 2px 6px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    overflow: hidden;
  }
  .ceplus-hero-figure {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    line-height: 0;
  }
  .ceplus-hero-figure svg {
    width: 76px !important;
    height: 58px !important;
    display: block;
  }
  .ceplus-hero-tag-wrap {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .ceplus-hero-comic-tag {
    display: inline-block;
    padding: 5px 8px 6px 8px;
    border-radius: 9px;
    border: 2px solid #facc15;
    box-shadow: 2.5px 2.5px 0 #0f172a;
    font-size: 11.5px;
    line-height: 1.15;
    font-weight: 900;
    letter-spacing: 0.015em;
    text-transform: uppercase;
    white-space: nowrap;
    transform: rotate(-2deg);
    text-shadow: 1px 1px 0 rgba(15, 23, 42, 0.45);
  }
  /* Compensación fina de línea base de texto exclusivamente al rasterizar con html2canvas (PDF/JPG) */
  .ceplus-h2c-export .ceplus-hero-comic-tag {
    padding: 3px 8px 8px 8px !important;
  }
  .ceplus-h2c-export .ceplus-mini-cal .mc-chip {
    padding: 0 0 4px 0 !important;
    line-height: 10px !important;
  }
  .ceplus-h2c-export .ceplus-mini-cal .mc-range-caption {
    padding: 1px 6px 5px 6px !important;
  }
  .ceplus-h2c-export .ceplus-header-allergens .hl-item {
    padding: 1px 4px 3px 4px !important;
  }
  .ceplus-h2c-export .ceplus-header-allergens .hl-name {
    line-height: 1.35 !important;
    padding-bottom: 1px !important;
  }
`;

export interface RenderWeeklyMenuParams {
  templateHtml?: string;
  formatId?: MenuFormatId;
  school: School;
  weekInfo: CalendarWeekInfo;
  weekMenu: WeekMenu;
  holidaysByDate: Record<string, HolidayEntry>;
  recipesMap: Map<string, Recipe>;
  ingredientsMap: Map<string, Ingredient>;
  seasonOverride?: MenuSeason;
  customFoodBannerSvg?: string | null;
}

/**
 * Rellena la plantilla base de menú del colegio (o uno de los 4 formatos visuales A4 horizontales)
 * con los platos, fechas reales, logotipo, ilustraciones de alimentos, mini-calendario,
 * alérgenos y días festivos de la semana planificada.
 * Omite siempre el código del centro y la localidad en la cabecera exportada.
 */
export function renderWeeklyMenuHtml(params: RenderWeeklyMenuParams): string {
  const {
    school,
    weekInfo,
    weekMenu,
    holidaysByDate,
    recipesMap,
    ingredientsMap,
    seasonOverride,
    customFoodBannerSvg,
    formatId,
  } = params;

  const resolvedFormatId: MenuFormatId = formatId ?? DEFAULT_MENU_FORMAT_ID;
  const selectedBuiltInTemplate = getMenuFormatTemplateHtml(resolvedFormatId);

  const baseTemplate = sanitizeMenuTemplateHtml(
    params.templateHtml && params.templateHtml.trim().length > 0
      ? params.templateHtml
      : selectedBuiltInTemplate
  );

  const weekRangeLabel = formatSpanishWeekDateRange(weekInfo);
  const shortWeekRangeLabel = formatShortSpanishWeekDateRange(weekInfo);
  const primaryMonth = getPrimaryMonthOfWeek(weekInfo);
  const firstDate = dayInfoToDate(weekInfo.days[0]) ?? new Date();
  const monthYearLabel = new Intl.DateTimeFormat('es-ES', {
    month: 'long',
    year: 'numeric',
  }).format(firstDate);

  const activeSeason: MenuSeason =
    seasonOverride ?? detectSeasonFromMonth(primaryMonth.month);
  const sanitizedCustomSvg = customFoodBannerSvg
    ? sanitizeAiFoodBannerSvg(customFoodBannerSvg)
    : null;
  const foodBannerHtml =
    sanitizedCustomSvg ?? buildSeasonalFoodBannerSvg(activeSeason);
  const heroMascotHtml = buildHeroMascotBannerHtml(resolvedFormatId);
  const miniCalendarHtml = buildMiniCalendarHtml(weekInfo, holidaysByDate);

  const allergenLegendText = ALLERGENS.map(
    (a) => `${a.shortCode}: ${a.label}`
  ).join(' · ');

  const defaultNotes =
    'Menú elaborado con aceite de oliva virgen extra y pan integral. Disponibles dietas adaptadas para alergias e intolerancias bajo prescripción médica.';

  const replacements: Record<string, string> = {
    '{{logo_colegio}}': buildSafeSchoolLogoHtml(school),
    '{{nombre_colegio}}': escapeHtml(school.name),
    // Se eliminan por completo código del centro y ciudad/localidad de la cabecera exportada
    '{{codigo_colegio}}': '',
    '{{localidad_colegio}}': '',
    '{{rango_fechas}}': escapeHtml(weekRangeLabel),
    '{{rango_fechas_corto}}': escapeHtml(shortWeekRangeLabel),
    '{{temporada_menu}}': escapeHtml(MENU_SEASON_LABELS[activeSeason]),
    '{{ilustracion_alimentos}}': foodBannerHtml,
    '{{personaje_formato}}': heroMascotHtml,
    '{{mini_calendario}}': miniCalendarHtml,
    '{{adorno_pie}}': FOOTER_FOOD_ACCENT_SVG,
    '{{mes_anio}}': escapeHtml(
      monthYearLabel.charAt(0).toUpperCase() + monthYearLabel.slice(1)
    ),
    '{{leyenda_alergenos}}': escapeHtml(allergenLegendText),
    '{{notas_pie}}': escapeHtml(defaultNotes),
  };

  const daysData: DayComputedData[] = [];
  const presentAllergensInWeek = new Set<AllergenId>();

  for (const dayDef of DAYS_OF_WEEK) {
    const dayKey: DayOfWeek = dayDef.id;
    const dayInfo = weekInfo.days.find((d) => d.dayOfWeek === dayKey);
    const dateKey = dayInfo?.dateKey ?? '';
    const holiday = dateKey ? holidaysByDate[dateKey] : undefined;
    const dayMenu = weekMenu.days[dayKey];

    const primero = dayMenu?.primeroId ? recipesMap.get(dayMenu.primeroId) : undefined;
    const segundo = dayMenu?.segundoId ? recipesMap.get(dayMenu.segundoId) : undefined;
    const guarnicion = dayMenu?.guarnicionId
      ? recipesMap.get(dayMenu.guarnicionId)
      : undefined;
    const postre = dayMenu?.postreId ? recipesMap.get(dayMenu.postreId) : undefined;

    const segundoDisplayName = formatSecondWithSideDish(
      segundo?.name,
      guarnicion?.name
    );

    const primeroAllergens = !holiday && primero ? getRecipeAllergens(primero, ingredientsMap) : [];
    const segundoAllergens = !holiday
      ? Array.from(
          new Set([
            ...(segundo ? getRecipeAllergens(segundo, ingredientsMap) : []),
            ...(guarnicion ? getRecipeAllergens(guarnicion, ingredientsMap) : []),
          ])
        )
      : [];
    const postreAllergens = !holiday && postre ? getRecipeAllergens(postre, ingredientsMap) : [];

    for (const a of [...primeroAllergens, ...segundoAllergens, ...postreAllergens]) {
      presentAllergensInWeek.add(a);
    }

    const dayDate = dayInfoToDate(dayInfo);
    const shortDate = dayDate
      ? new Intl.DateTimeFormat('es-ES', {
          day: 'numeric',
          month: 'short',
        }).format(dayDate)
      : '';

    daysData.push({
      dayKey,
      dayLabel: dayDef.label,
      shortDate,
      holiday,
      primero,
      segundo,
      guarnicion,
      segundoDisplayName,
      postre,
      primeroAllergens,
      segundoAllergens,
      postreAllergens,
    });

    const allergens = buildDayAllergensSummary(
      [primero, segundo, guarnicion, postre],
      ingredientsMap
    );

    if (holiday) {
      const holidayMeta = getHolidayDisplayMeta(holiday);
      const reasonText = holiday.reason?.trim() || 'Día no lectivo';
      const holidayInlineHtml = `<div class="ceplus-holiday-inline-badge">${escapeHtml(holidayMeta.badgeLabel)}</div>${
        holiday.reason?.trim()
          ? `<div class="ceplus-holiday-inline-reason">${escapeHtml(holiday.reason.trim())}</div>`
          : ''
      }`;

      replacements[`{{${dayKey}_fecha}}`] = escapeHtml(shortDate);
      replacements[`{{${dayKey}_clase}}`] = holidayMeta.exportCellClass;
      replacements[`{{${dayKey}_primero}}`] = holidayInlineHtml;
      replacements[`{{${dayKey}_segundo}}`] = escapeHtml(reasonText);
      replacements[`{{${dayKey}_guarnicion}}`] = '';
      replacements[`{{${dayKey}_postre}}`] = 'Sin servicio de comedor';
      replacements[`{{${dayKey}_alergenos}}`] = 'Sin servicio';
      replacements[`{{${dayKey}_contenido}}`] = buildHolidayBlockHtml(holiday);
    } else {
      replacements[`{{${dayKey}_fecha}}`] = escapeHtml(shortDate);
      replacements[`{{${dayKey}_clase}}`] = 'ceplus-school-day';
      replacements[`{{${dayKey}_primero}}`] = `${escapeHtml(
        primero?.name ?? 'Sin asignar'
      )}${renderDishAllergenIconsHtml(primeroAllergens, 18)}`;
      replacements[`{{${dayKey}_segundo}}`] = `${escapeHtml(
        segundoDisplayName || 'Sin asignar'
      )}${renderDishAllergenIconsHtml(segundoAllergens, 18)}`;
      replacements[`{{${dayKey}_guarnicion}}`] = escapeHtml(
        guarnicion?.name ?? 'Sin guarnición'
      );
      replacements[`{{${dayKey}_postre}}`] = `${escapeHtml(
        postre?.name ?? 'Sin asignar'
      )}${renderDishAllergenIconsHtml(postreAllergens, 18)}`;
      replacements[`{{${dayKey}_alergenos}}`] = escapeHtml(allergens.fullText);
      replacements[`{{${dayKey}_contenido}}`] = buildDayContentHtml({
        primero,
        segundo,
        guarnicion,
        postre,
        ingredientsMap,
      });
    }
  }

  replacements['{{leyenda_alergenos_visual}}'] = renderHeaderAllergenLegendHtml(
    presentAllergensInWeek
  );
  replacements['{{filas_menu_semanal}}'] = buildWeeklyMenuTableRowsHtml(daysData);
  replacements['{{tarjetas_menu_semanal}}'] = buildWeeklyMenuCardsHtml(daysData);

  let output = baseTemplate;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }

  // Envolver si es un fragmento HTML sin <html>
  if (!/<html[\s>]/i.test(output)) {
    output = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8" /><title>Menú Semanal — ${escapeHtml(school.name)}</title><style>${ENFORCED_LANDSCAPE_AND_HOLIDAY_CSS}</style></head><body><div id="ceplus-a4-sheet" style="width:${A4_LANDSCAPE_WIDTH_PX}px;height:${A4_LANDSCAPE_HEIGHT_PX}px;padding:24px;box-sizing:border-box;background:#fff;">${output}</div></body></html>`;
  } else if (/<\/head>/i.test(output)) {
    output = output.replace(
      /<\/head>/i,
      `<style data-ceplus-enforced="true">${ENFORCED_LANDSCAPE_AND_HOLIDAY_CSS}</style></head>`
    );
  }

  return output;
}

/**
 * Construye un resumen limpio en texto plano del menú semanal para el cuerpo del correo.
 */
export function buildWeeklyMenuPlainTextSummary(params: {
  school: School;
  weekInfo: CalendarWeekInfo;
  weekMenu: WeekMenu;
  holidaysByDate: Record<string, HolidayEntry>;
  recipesMap: Map<string, Recipe>;
}): string {
  const { school, weekInfo, weekMenu, holidaysByDate, recipesMap } = params;
  const rangeLabel = formatSpanishWeekDateRange(weekInfo);
  const lines: string[] = [
    `Estimadas familias y dirección de ${school.name},`,
    '',
    `Adjuntamos el menú semanal del comedor escolar correspondiente a la semana: ${rangeLabel}.`,
    '',
  ];

  for (const dayDef of DAYS_OF_WEEK) {
    const dayInfo = weekInfo.days.find((d) => d.dayOfWeek === dayDef.id);
    const dateKey = dayInfo?.dateKey ?? '';
    const dateStr = dayInfo?.shortDateLabel ?? dayDef.label;
    const holiday = dateKey ? holidaysByDate[dateKey] : undefined;

    if (holiday) {
      const holidayMeta = getHolidayDisplayMeta(holiday);
      const reason = holiday.reason?.trim() ? ` (${holiday.reason.trim()})` : '';
      lines.push(
        `- ${dateStr}: ${holidayMeta.plainTextLabel}${reason} — Sin servicio de comedor`
      );
      continue;
    }

    const dayMenu = weekMenu.days[dayDef.id];
    const p = dayMenu?.primeroId ? recipesMap.get(dayMenu.primeroId)?.name : 'Sin asignar';
    const sRaw = dayMenu?.segundoId ? recipesMap.get(dayMenu.segundoId)?.name : undefined;
    const gRaw = dayMenu?.guarnicionId ? recipesMap.get(dayMenu.guarnicionId)?.name : undefined;
    const s = formatSecondWithSideDish(sRaw, gRaw) || 'Sin asignar';
    const d = dayMenu?.postreId ? recipesMap.get(dayMenu.postreId)?.name : 'Sin asignar';
    lines.push(`- ${dateStr}: 1.º ${p} | 2.º ${s} | Postre: ${d}`);
  }

  lines.push(
    '',
    'Para cualquier consulta sobre dietas especiales o alérgenos, por favor contacten con la coordinación del comedor.',
    `Un saludo,\nEquipo de comedor — ${school.name}`
  );

  return lines.join('\n');
}
