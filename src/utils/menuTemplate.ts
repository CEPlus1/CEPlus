import {
  ALLERGENS,
  DAYS_OF_WEEK,
  DayOfWeek,
  HolidayEntry,
  Ingredient,
  Recipe,
  School,
  WeekMenu,
} from '../types';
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
import { escapeHtml } from './technicalSheetTemplate';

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
    token: '{{leyenda_alergenos}}',
    label: 'Leyenda alérgenos',
    description: 'Leyenda compacta de los 14 alérgenos UE 1169/2011',
  },
  {
    token: '{{notas_pie}}',
    label: 'Notas al pie',
    description: 'Nota legal de alérgenos y adaptaciones dietéticas',
  },
];

export const A4_LANDSCAPE_WIDTH_PX = 1123;
export const A4_LANDSCAPE_HEIGHT_PX = 794;

const FALLBACK_CEPLUS_LOGO_HTML = `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 40 40" role="img" aria-label="CEPlus"><rect width="40" height="40" rx="8" fill="#0F2942"/><circle cx="19" cy="21" r="10.5" fill="none" stroke="#FFFFFF" stroke-width="2"/><path d="M13 24.5C13 17.5 19.5 14 25.5 14C25.5 21.5 20.5 26 14 25.5Z" fill="#10B981"/><path d="M29.5 8.5V15.5M26 12H33" stroke="#10B981" stroke-width="2.4" stroke-linecap="round"/></svg>`;

/**
 * Plantilla visual, alegre y limpia por defecto para familias, optimizada para caber SIEMPRE
 * en una sola hoja A4 horizontal (297mm × 210mm / 1123×794px) con 5 columnas iguales (20%),
 * cabecera limpia (solo logotipo + nombre del colegio), ilustraciones coloridas de alimentos
 * y mini-calendario mensual con la semana planificada y festivos resaltados.
 */
export const DEFAULT_MENU_TEMPLATE_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Menú Semanal — {{nombre_colegio}} — {{rango_fechas}}</title>
<style>
  @page {
    size: A4 landscape;
    margin: 0;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  html, body {
    margin: 0;
    padding: 0;
    width: 1123px;
    height: 794px;
    overflow: hidden;
    background: #ffffff;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    color: #0f172a;
  }
  .menu-page {
    width: 1123px;
    height: 794px;
    padding: 18px 24px 16px 24px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background: #ffffff;
  }
  .menu-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 11px 16px;
    background: linear-gradient(135deg, #f0fdf4 0%, #fffbeb 54%, #eff6ff 100%);
    border: 1.5px solid #bbf7d0;
    border-bottom: 4px solid #10b981;
    border-radius: 14px;
    flex-shrink: 0;
  }
  .brand-wrap {
    display: flex;
    align-items: center;
    gap: 13px;
    min-width: 0;
    flex: 1 1 320px;
  }
  .logo-box {
    width: 62px;
    height: 62px;
    background: #ffffff;
    border: 1.5px solid #d1fae5;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 5px;
    flex-shrink: 0;
    box-shadow: 0 2px 6px rgba(15, 41, 66, 0.06);
  }
  .logo-box img, .logo-box svg {
    max-width: 52px;
    max-height: 52px;
    object-fit: contain;
    display: block;
  }
  .brand-text {
    min-width: 0;
  }
  .menu-kicker {
    display: inline-block;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #047857;
    margin-bottom: 3px;
  }
  .school-title {
    font-size: 22px;
    font-weight: 800;
    margin: 0;
    line-height: 1.15;
    color: #0f2942;
    word-wrap: break-word;
  }
  .season-subtitle {
    margin-top: 4px;
    font-size: 11.5px;
    font-weight: 600;
    color: #475569;
  }
  .food-banner-slot {
    flex: 0 0 auto;
    width: 330px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .calendar-slot {
    flex: 0 0 auto;
  }
  .menu-grid-wrap {
    flex: 1;
    min-height: 0;
    margin: 11px 0 9px 0;
    display: flex;
    flex-direction: column;
  }
  table.ceplus-menu-table {
    width: 100%;
    height: 100%;
    table-layout: fixed;
    border-collapse: separate;
    border-spacing: 0;
    border: 1.5px solid #cbd5e1;
    border-radius: 12px;
    overflow: hidden;
  }
  table.ceplus-menu-table col {
    width: 20%;
  }
  table.ceplus-menu-table thead th {
    width: 20%;
    border-right: 1px solid #cbd5e1;
    border-bottom: 1.5px solid #cbd5e1;
    padding: 8px 6px 7px 6px;
    text-align: center;
    vertical-align: middle;
  }
  table.ceplus-menu-table thead th:last-child {
    border-right: 0;
  }
  table.ceplus-menu-table thead th.day-th-lunes {
    background: #ecfdf5;
    border-top: 4px solid #10b981;
  }
  table.ceplus-menu-table thead th.day-th-martes {
    background: #fffbeb;
    border-top: 4px solid #f59e0b;
  }
  table.ceplus-menu-table thead th.day-th-miercoles {
    background: #eff6ff;
    border-top: 4px solid #0ea5e9;
  }
  table.ceplus-menu-table thead th.day-th-jueves {
    background: #fff1f2;
    border-top: 4px solid #f43f5e;
  }
  table.ceplus-menu-table thead th.day-th-viernes {
    background: #f0fdfa;
    border-top: 4px solid #14b8a6;
  }
  .day-name {
    display: block;
    font-size: 13.5px;
    font-weight: 800;
    color: #0f2942;
    letter-spacing: 0.03em;
  }
  .day-date {
    display: block;
    font-size: 11px;
    font-weight: 600;
    color: #475569;
    margin-top: 1px;
  }
  table.ceplus-menu-table tbody td {
    width: 20%;
    border-right: 1px solid #e2e8f0;
    padding: 11px 10px 9px 10px;
    vertical-align: top;
    background: #ffffff;
  }
  table.ceplus-menu-table tbody td:last-child {
    border-right: 0;
  }
  table.ceplus-menu-table tbody td.ceplus-holiday-cell {
    background: #fffbeb;
    vertical-align: middle;
    text-align: center;
  }
  table.ceplus-menu-table tbody td.ceplus-holiday-no-lectivo {
    background: #f1f5f9;
  }
  .course-block {
    margin-bottom: 12px;
    padding-bottom: 9px;
    border-bottom: 1px dashed #e2e8f0;
  }
  .course-block:last-of-type {
    margin-bottom: 9px;
    padding-bottom: 7px;
  }
  .course-label {
    display: block;
    font-size: 9.5px;
    line-height: 15px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #065f46;
    margin-bottom: 4px;
  }
  .course-label svg {
    display: inline-block;
    vertical-align: -2px;
  }
  .course-label span {
    vertical-align: middle;
  }
  .course-label.course-primero { color: #c2410c; }
  .course-label.course-segundo { color: #0369a1; }
  .course-label.course-postre { color: #b91c1c; }
  .course-dish {
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1.32;
    color: #0f172a;
    word-wrap: break-word;
  }
  .course-dish.empty {
    color: #94a3b8;
    font-weight: 400;
    font-style: italic;
  }
  .day-allergens {
    margin-top: 6px;
    padding: 5px 7px;
    border-radius: 6px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    font-size: 9.5px;
    line-height: 1.32;
    color: #334155;
  }
  .day-allergens-label {
    font-weight: 700;
    color: #0f2942;
  }
  .ceplus-holiday-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 24px 10px;
    border-radius: 10px;
    border: 1.5px dashed #d97706;
    background: #fef3c7;
    color: #92400e;
  }
  .ceplus-holiday-no-lectivo .ceplus-holiday-box {
    border-color: #64748b;
    background: #e2e8f0;
    color: #334155;
  }
  .ceplus-holiday-title {
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .ceplus-holiday-reason {
    margin-top: 8px;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.35;
  }
  .ceplus-holiday-sub {
    margin-top: 6px;
    font-size: 10.5px;
    opacity: 0.85;
  }
  .menu-footer {
    border-top: 1.5px solid #e2e8f0;
    padding-top: 7px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-shrink: 0;
  }
  .footer-text-col {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .allergen-legend {
    font-size: 9px;
    line-height: 1.35;
    color: #334155;
  }
  .allergen-legend strong {
    color: #0f2942;
  }
  .footer-notes-row {
    font-size: 9px;
    color: #64748b;
  }
  .footer-accent-col {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  .footer-brand-tag {
    font-size: 9.5px;
    font-weight: 700;
    color: #0f766e;
    white-space: nowrap;
  }
</style>
</head>
<body>
  <div id="ceplus-a4-sheet" class="menu-page">
    <header class="menu-header">
      <div class="brand-wrap">
        <div class="logo-box">{{logo_colegio}}</div>
        <div class="brand-text">
          <div class="menu-kicker">Menú Semanal · Comedor Escolar</div>
          <h1 class="school-title">{{nombre_colegio}}</h1>
          <div class="season-subtitle">Alimentación equilibrada · Temporada de {{temporada_menu}}</div>
        </div>
      </div>
      <div class="food-banner-slot">
        {{ilustracion_alimentos}}
      </div>
      <div class="calendar-slot">
        {{mini_calendario}}
      </div>
    </header>

    <main class="menu-grid-wrap">
      <table class="ceplus-menu-table">
        <colgroup>
          <col style="width:20%" />
          <col style="width:20%" />
          <col style="width:20%" />
          <col style="width:20%" />
          <col style="width:20%" />
        </colgroup>
        <thead>
          <tr>
            <th class="day-th-lunes"><span class="day-name">LUNES</span><span class="day-date">{{lunes_fecha}}</span></th>
            <th class="day-th-martes"><span class="day-name">MARTES</span><span class="day-date">{{martes_fecha}}</span></th>
            <th class="day-th-miercoles"><span class="day-name">MIÉRCOLES</span><span class="day-date">{{miercoles_fecha}}</span></th>
            <th class="day-th-jueves"><span class="day-name">JUEVES</span><span class="day-date">{{jueves_fecha}}</span></th>
            <th class="day-th-viernes"><span class="day-name">VIERNES</span><span class="day-date">{{viernes_fecha}}</span></th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="{{lunes_clase}}" data-day="lunes">{{lunes_contenido}}</td>
            <td class="{{martes_clase}}" data-day="martes">{{martes_contenido}}</td>
            <td class="{{miercoles_clase}}" data-day="miercoles">{{miercoles_contenido}}</td>
            <td class="{{jueves_clase}}" data-day="jueves">{{jueves_contenido}}</td>
            <td class="{{viernes_clase}}" data-day="viernes">{{viernes_contenido}}</td>
          </tr>
        </tbody>
      </table>
    </main>

    <footer class="menu-footer">
      <div class="footer-text-col">
        <div class="allergen-legend"><strong>Alérgenos (UE 1169/2011):</strong> {{leyenda_alergenos}}</div>
        <div class="footer-notes-row">{{notas_pie}}</div>
      </div>
      <div class="footer-accent-col">
        {{adorno_pie}}
        <span class="footer-brand-tag">Menú saludable · CEPlus</span>
      </div>
    </footer>
  </div>
</body>
</html>`;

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
    return `<img src="${school.logoDataUrl.trim()}" alt="Logotipo de ${escapeHtml(school.name)}" style="max-height:48px;max-width:110px;object-fit:contain;display:block;" />`;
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
  const title = holiday.type === 'festivo' ? 'FESTIVO' : 'NO LECTIVO';
  const reasonHtml = holiday.reason?.trim()
    ? `<div class="ceplus-holiday-reason">${escapeHtml(holiday.reason.trim())}</div>`
    : '';
  return `<div class="ceplus-holiday-box" data-holiday="${holiday.type}">
    <div class="ceplus-holiday-title">${title}</div>
    ${reasonHtml}
    <div class="ceplus-holiday-sub">Sin servicio de comedor</div>
  </div>`;
}

function buildDayContentHtml(params: {
  primero?: Recipe;
  segundo?: Recipe;
  postre?: Recipe;
  holiday?: HolidayEntry;
  allergensText: string;
}): string {
  if (params.holiday) {
    return buildHolidayBlockHtml(params.holiday);
  }
  const hasAny = Boolean(params.primero || params.segundo || params.postre);
  if (!hasAny) {
    return `<div style="padding:24px 8px;text-align:center;color:#94a3b8;font-size:12px;font-style:italic;">Sin menú asignado para este día</div>`;
  }

  return `<div class="course-block">
      <div class="course-label course-primero">${COURSE_MINI_ICONS_SVG.primero}<span>Primero</span></div>
      <div class="course-dish${params.primero ? '' : ' empty'}">${escapeHtml(params.primero?.name ?? 'Sin asignar')}</div>
    </div>
    <div class="course-block">
      <div class="course-label course-segundo">${COURSE_MINI_ICONS_SVG.segundo}<span>Segundo</span></div>
      <div class="course-dish${params.segundo ? '' : ' empty'}">${escapeHtml(params.segundo?.name ?? 'Sin asignar')}</div>
    </div>
    <div class="course-block">
      <div class="course-label course-postre">${COURSE_MINI_ICONS_SVG.postre}<span>Postre</span></div>
      <div class="course-dish${params.postre ? '' : ' empty'}">${escapeHtml(params.postre?.name ?? 'Sin asignar')}</div>
    </div>
    <div class="day-allergens">
      <span class="day-allergens-label">Alérgenos:</span> ${escapeHtml(params.allergensText)}
    </div>`;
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
  .ceplus-holiday-cell {
    background-color: #fffbeb !important;
    color: #92400e !important;
    text-align: center !important;
    vertical-align: middle !important;
  }
  .ceplus-holiday-no-lectivo {
    background-color: #f1f5f9 !important;
    color: #334155 !important;
  }
  .ceplus-holiday-inline-badge {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 4px;
    background: #fef3c7;
    border: 1px dashed #d97706;
    color: #92400e;
    font-weight: 800;
    font-size: 13px;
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
  /* Compensación fina de línea base de texto exclusivamente al rasterizar con html2canvas (PDF/JPG) */
  .ceplus-h2c-export .ceplus-mini-cal .mc-chip {
    padding: 0 0 3px 0 !important;
    line-height: 11px !important;
  }
  .ceplus-h2c-export .ceplus-mini-cal .mc-range-caption {
    padding: 1px 6px 5px 6px !important;
  }
  .ceplus-h2c-export .course-label svg {
    vertical-align: -5px !important;
  }
`;

export interface RenderWeeklyMenuParams {
  templateHtml?: string;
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
 * Rellena la plantilla base de menú del colegio (o la plantilla visual A4 horizontal por defecto)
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
  } = params;

  const baseTemplate = sanitizeMenuTemplateHtml(
    params.templateHtml && params.templateHtml.trim().length > 0
      ? params.templateHtml
      : DEFAULT_MENU_TEMPLATE_HTML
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
    '{{mini_calendario}}': miniCalendarHtml,
    '{{adorno_pie}}': FOOTER_FOOD_ACCENT_SVG,
    '{{mes_anio}}': escapeHtml(
      monthYearLabel.charAt(0).toUpperCase() + monthYearLabel.slice(1)
    ),
    '{{leyenda_alergenos}}': escapeHtml(allergenLegendText),
    '{{notas_pie}}': escapeHtml(defaultNotes),
  };

  for (const dayDef of DAYS_OF_WEEK) {
    const dayKey: DayOfWeek = dayDef.id;
    const dayInfo = weekInfo.days.find((d) => d.dayOfWeek === dayKey);
    const dateKey = dayInfo?.dateKey ?? '';
    const holiday = dateKey ? holidaysByDate[dateKey] : undefined;
    const dayMenu = weekMenu.days[dayKey];

    const primero = dayMenu?.primeroId ? recipesMap.get(dayMenu.primeroId) : undefined;
    const segundo = dayMenu?.segundoId ? recipesMap.get(dayMenu.segundoId) : undefined;
    const postre = dayMenu?.postreId ? recipesMap.get(dayMenu.postreId) : undefined;

    const dayDate = dayInfoToDate(dayInfo);
    const shortDate = dayDate
      ? new Intl.DateTimeFormat('es-ES', {
          day: 'numeric',
          month: 'short',
        }).format(dayDate)
      : '';

    const allergens = buildDayAllergensSummary(
      [primero, segundo, postre],
      ingredientsMap
    );

    if (holiday) {
      const holidayLabel = holiday.type === 'festivo' ? 'FESTIVO' : 'NO LECTIVO';
      const reasonText = holiday.reason?.trim() || 'Día no lectivo';
      const holidayInlineHtml = `<div class="ceplus-holiday-inline-badge">${holidayLabel}</div>${
        holiday.reason?.trim()
          ? `<div class="ceplus-holiday-inline-reason">${escapeHtml(holiday.reason.trim())}</div>`
          : ''
      }`;

      replacements[`{{${dayKey}_fecha}}`] = escapeHtml(shortDate);
      replacements[`{{${dayKey}_clase}}`] =
        holiday.type === 'festivo'
          ? 'ceplus-holiday-cell ceplus-holiday-festivo'
          : 'ceplus-holiday-cell ceplus-holiday-no-lectivo';
      replacements[`{{${dayKey}_primero}}`] = holidayInlineHtml;
      replacements[`{{${dayKey}_segundo}}`] = escapeHtml(reasonText);
      replacements[`{{${dayKey}_postre}}`] = 'Sin servicio de comedor';
      replacements[`{{${dayKey}_alergenos}}`] = 'Sin servicio';
      replacements[`{{${dayKey}_contenido}}`] = buildHolidayBlockHtml(holiday);
    } else {
      replacements[`{{${dayKey}_fecha}}`] = escapeHtml(shortDate);
      replacements[`{{${dayKey}_clase}}`] = 'ceplus-school-day';
      replacements[`{{${dayKey}_primero}}`] = escapeHtml(
        primero?.name ?? 'Sin asignar'
      );
      replacements[`{{${dayKey}_segundo}}`] = escapeHtml(
        segundo?.name ?? 'Sin asignar'
      );
      replacements[`{{${dayKey}_postre}}`] = escapeHtml(
        postre?.name ?? 'Sin asignar'
      );
      replacements[`{{${dayKey}_alergenos}}`] = escapeHtml(allergens.fullText);
      replacements[`{{${dayKey}_contenido}}`] = buildDayContentHtml({
        primero,
        segundo,
        postre,
        allergensText: allergens.fullText,
      });
    }
  }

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
      const label = holiday.type === 'festivo' ? 'FESTIVO' : 'NO LECTIVO';
      const reason = holiday.reason?.trim() ? ` (${holiday.reason.trim()})` : '';
      lines.push(`- ${dateStr}: ${label}${reason} — Sin servicio de comedor`);
      continue;
    }

    const dayMenu = weekMenu.days[dayDef.id];
    const p = dayMenu?.primeroId ? recipesMap.get(dayMenu.primeroId)?.name : 'Sin asignar';
    const s = dayMenu?.segundoId ? recipesMap.get(dayMenu.segundoId)?.name : 'Sin asignar';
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
