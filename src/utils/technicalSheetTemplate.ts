import { ALLERGENS, Ingredient, Recipe, School } from '../types';
import {
  UnifiedRecipeBreakdown,
  calculateUnifiedRecipeBreakdown,
  getRecipeAllergens,
} from './calculations';

export interface TemplatePlaceholderInfo {
  token: string;
  label: string;
  description: string;
}

export const TEMPLATE_PLACEHOLDERS: TemplatePlaceholderInfo[] = [
  {
    token: '{{logo_colegio}}',
    label: 'Logo colegio',
    description: 'Logotipo personalizado del colegio activo (o insignia CEPlus)',
  },
  {
    token: '{{nombre_colegio}}',
    label: 'Nombre colegio',
    description: 'Nombre oficial del centro escolar activo',
  },
  {
    token: '{{codigo_colegio}}',
    label: 'Código centro',
    description: 'Código oficial y localidad del centro',
  },
  {
    token: '{{comensales_centro}}',
    label: 'Comensales del centro',
    description: 'Número total de comensales/raciones del centro activo',
  },
  {
    token: '{{fecha_emision}}',
    label: 'Fecha emisión',
    description: 'Fecha actual de emisión de la ficha técnica',
  },
  {
    token: '{{nombre_plato}}',
    label: 'Nombre plato',
    description: 'Denominación del plato o receta',
  },
  {
    token: '{{tipo_plato}}',
    label: 'Tipo plato',
    description: 'Primero, Segundo, Guarnición o Postre',
  },
  {
    token: '{{grupo_nutricional}}',
    label: 'Grupo nutricional',
    description: 'Grupo nutricional principal del plato',
  },
  {
    token: '{{tecnica_culinaria}}',
    label: 'Técnica culinaria',
    description: 'Horno, Guiso, Plancha, Fritura o Crudo',
  },
  {
    token: '{{tabla_ingredientes}}',
    label: 'Tabla ingredientes',
    description: 'Tabla de escandallo con gramaje por ración, total del centro y merma',
  },
  {
    token: '{{gramajes}}',
    label: 'Gramaje por ración',
    description: 'Peso neto total unificado por ración',
  },
  {
    token: '{{gramajes_total_centro}}',
    label: 'Total del centro',
    description: 'Peso neto total del plato multiplicado por los comensales del centro',
  },
  {
    token: '{{alergenos}}',
    label: 'Alérgenos',
    description: 'Alérgenos obligatorios UE 1169/2011 presentes en el plato',
  },
  {
    token: '{{elaboracion}}',
    label: 'Elaboración',
    description: 'Pasos detallados de preparación en cocina de colectividades',
  },
  {
    token: '{{appcc}}',
    label: 'Control APPCC',
    description: 'Notas higiénico-sanitarias y temperaturas críticas de cocción/servicio',
  },
];

export function getSchoolTotalDiners(school: Pick<School, 'diners'>): number {
  const inf = Number(school.diners?.infantil) || 0;
  const p1 = Number(school.diners?.primaria1) || 0;
  const p2 = Number(school.diners?.primaria2) || 0;
  return Math.max(0, Math.round(inf + p1 + p2));
}

/**
 * Formatea un peso en gramos para cocina colectiva:
 * - Si es menor de 1.000 g: en gramos enteros (ej. "850 g").
 * - Si es >= 1.000 g: en kilogramos con dos decimales y coma española (ej. "12,75 kg").
 */
export function formatKitchenWeight(grams: number): string {
  const safeGrams = Math.max(0, Number.isFinite(grams) ? grams : 0);
  if (safeGrams < 1000) {
    return `${Math.round(safeGrams)} g`;
  }
  const kg = safeGrams / 1000;
  return `${kg.toFixed(2).replace('.', ',')} kg`;
}

export const DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Ficha Técnica — {{nombre_plato}}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    color: #0f172a;
    margin: 0;
    padding: 20px;
    background: #ffffff;
    font-size: 12px;
    line-height: 1.45;
  }
  .sheet {
    max-width: 820px;
    margin: 0 auto;
    border: 1px solid #cbd5e1;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    padding: 14px 18px;
    border-bottom: 2px solid #064e3b;
    background: #f8fafc;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .header-brand {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1;
  }
  .header-logo {
    width: 64px;
    height: 64px;
    min-width: 64px;
    max-width: 64px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    padding: 5px;
  }
  .header-logo img, .header-logo svg {
    width: 100%;
    height: 100%;
    max-width: 54px;
    max-height: 54px;
    object-fit: contain;
    display: block;
  }
  .header-school-info {
    min-width: 0;
  }
  .header-school {
    font-size: 15px;
    font-weight: 700;
    color: #0f172a;
    line-height: 1.25;
  }
  .header-meta {
    font-size: 11px;
    color: #475569;
    margin-top: 2px;
  }
  .header-diners {
    display: inline-block;
    margin-top: 5px;
    padding: 2px 8px;
    border: 1px solid #a7f3d0;
    border-radius: 4px;
    background: #ecfdf5;
    color: #064e3b;
    font-size: 11px;
    font-weight: 700;
  }
  .header-doc {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 8px 14px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #ffffff;
    min-width: 186px;
    flex-shrink: 0;
  }
  .doc-title {
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: #064e3b;
    text-align: center;
    line-height: 1.25;
  }
  .doc-date {
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    font-size: 11px;
    font-weight: 600;
    color: #475569;
    margin-top: 4px;
    line-height: 1.2;
  }
  .dish-banner {
    padding: 14px 18px;
    border-bottom: 1px solid #cbd5e1;
    background: #ffffff;
  }
  .dish-name {
    font-size: 19px;
    font-weight: 700;
    color: #0f172a;
    margin: 0 0 8px 0;
  }
  .meta-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11.5px;
  }
  .meta-table td {
    border: 1px solid #cbd5e1;
    padding: 6px 10px;
    background: #f8fafc;
  }
  .meta-label {
    font-weight: 700;
    color: #334155;
    margin-right: 4px;
  }
  .section {
    padding: 14px 18px;
    border-bottom: 1px solid #cbd5e1;
  }
  .section:last-child {
    border-bottom: none;
  }
  .section-title {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #064e3b;
    margin: 0 0 8px 0;
  }
  table.ceplus-ing-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11.5px;
  }
  table.ceplus-ing-table th, table.ceplus-ing-table td {
    border: 1px solid #cbd5e1;
    padding: 6px 8px;
  }
  table.ceplus-ing-table th {
    background: #ecfdf5;
    color: #064e3b;
    font-weight: 700;
    text-align: left;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  table.ceplus-ing-table td.num, table.ceplus-ing-table th.num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .allergen-box {
    background: #fffbeb;
    border: 1px solid #fcd34d;
    padding: 8px 12px;
    font-size: 12px;
    color: #78350f;
    font-weight: 600;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .two-col {
    width: 100%;
    border-collapse: collapse;
  }
  .two-col td {
    width: 50%;
    vertical-align: top;
    padding: 10px 12px;
    border: 1px solid #cbd5e1;
  }
  .prose {
    white-space: pre-line;
    margin: 0;
    color: #1e293b;
  }
  .footer {
    padding: 8px 18px;
    background: #f8fafc;
    font-size: 10px;
    color: #64748b;
    display: flex;
    justify-content: space-between;
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="header-brand">
        <div class="header-logo">{{logo_colegio}}</div>
        <div class="header-school-info">
          <div class="header-school">{{nombre_colegio}}</div>
          <div class="header-meta">{{codigo_colegio}}</div>
          <div class="header-diners">Comensales del centro: {{comensales_centro}} raciones</div>
        </div>
      </div>
      <div class="header-doc">
        <div class="doc-title">Ficha Técnica de Plato y Escandallo</div>
        <div class="doc-date">Fecha: {{fecha_emision}}</div>
      </div>
    </div>

    <div class="dish-banner">
      <h1 class="dish-name">{{nombre_plato}}</h1>
      <table class="meta-table">
        <tr>
          <td><span class="meta-label">Tipo:</span> {{tipo_plato}}</td>
          <td><span class="meta-label">Grupo nutricional:</span> {{grupo_nutricional}}</td>
          <td><span class="meta-label">Técnica culinaria:</span> {{tecnica_culinaria}}</td>
          <td><span class="meta-label">Comensales:</span> {{comensales_centro}} raciones</td>
        </tr>
      </table>
    </div>

    <div class="section">
      <h2 class="section-title">1. Escandallo de ingredientes</h2>
      {{tabla_ingredientes}}
      <div style="margin-top:8px;font-size:11px;color:#334155;">
        <strong>Peso neto por ración:</strong> {{gramajes}}
        &nbsp;·&nbsp;
        <strong>Total centro ({{comensales_centro}} raciones):</strong> {{gramajes_total_centro}}
      </div>
    </div>

    <div class="section">
      <h2 class="section-title">2. Alérgenos presentes en el plato (Reglamento UE 1169/2011)</h2>
      <div class="allergen-box">{{alergenos}}</div>
    </div>

    <div class="section">
      <h2 class="section-title">3. Proceso de elaboración y control APPCC</h2>
      <table class="two-col">
        <tr>
          <td>
            <div style="font-weight:700;margin-bottom:6px;color:#0f172a;">Elaboración paso a paso</div>
            <p class="prose">{{elaboracion}}</p>
          </td>
          <td>
            <div style="font-weight:700;margin-bottom:6px;color:#064e3b;">Puntos críticos APPCC y temperaturas</div>
            <p class="prose">{{appcc}}</p>
          </td>
        </tr>
      </table>
    </div>

    <div class="footer">
      <span>CEPlus — Comedores Escolares Plus</span>
      <span>Documento técnico oficial · {{nombre_colegio}}</span>
    </div>
  </div>
</body>
</html>`;

export function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Higieniza plantillas HTML/CSS personalizadas
 * eliminando scripts, manejadores inline, iframes, objetos embebidos y esquemas peligrosos.
 */
export function sanitizeTemplateHtml(rawHtml: string): string {
  let clean = String(rawHtml ?? '').trim();
  if (!clean) return DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML;

  clean = clean
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '')
    .replace(/<(iframe|object|embed|applet|form|base|link)\b[\s\S]*?(?:<\/\1>|\/?>)/gi, '')
    .replace(/<meta\b[^>]*http-equiv[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|action)\s*=\s*(["'])\s*(?:javascript|vbscript):[^"']*\2/gi, '$1="#"')
    .replace(/(href|src|action)\s*=\s*(?:javascript|vbscript):[^\s>]+/gi, '$1="#"')
    .replace(/@import\s+[^;]+;/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\s*\(\s*["']?\s*(?:javascript|vbscript):[^)]*\)/gi, '');

  return clean;
}

export const FALLBACK_CEPLUS_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 40 40" role="img" aria-label="CEPlus"><rect width="40" height="40" rx="8" fill="#0F2942"/><circle cx="19" cy="21" r="10.5" fill="none" stroke="#FFFFFF" stroke-width="2"/><path d="M13 24.5C13 17.5 19.5 14 25.5 14C25.5 21.5 20.5 26 14 25.5Z" fill="#10B981"/><path d="M29.5 8.5V15.5M26 12H33" stroke="#10B981" stroke-width="2.4" stroke-linecap="round"/></svg>`;

const FALLBACK_CEPLUS_LOGO_HTML = `<span class="ceplus-logo-frame" style="display:inline-flex;align-items:center;justify-content:center;width:54px;height:54px;max-width:54px;max-height:54px;overflow:hidden;vertical-align:top;flex-shrink:0;"><svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 40 40" role="img" aria-label="CEPlus" style="width:44px;height:44px;max-width:54px;max-height:54px;display:block;"><rect width="40" height="40" rx="8" fill="#0F2942"/><circle cx="19" cy="21" r="10.5" fill="none" stroke="#FFFFFF" stroke-width="2"/><path d="M13 24.5C13 17.5 19.5 14 25.5 14C25.5 21.5 20.5 26 14 25.5Z" fill="#10B981"/><path d="M29.5 8.5V15.5M26 12H33" stroke="#10B981" stroke-width="2.4" stroke-linecap="round"/></svg></span>`;

function buildSafeSchoolLogoHtml(school: School): string {
  if (
    typeof school.logoDataUrl === 'string' &&
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(
      school.logoDataUrl.trim()
    )
  ) {
    return `<span class="ceplus-logo-frame" style="display:inline-flex;align-items:center;justify-content:center;width:54px;height:54px;max-width:54px;max-height:54px;overflow:hidden;vertical-align:top;flex-shrink:0;"><img src="${school.logoDataUrl.trim()}" alt="Logo de ${escapeHtml(school.name)}" width="54" height="54" style="width:54px;height:54px;max-width:54px;max-height:54px;object-fit:contain;display:block;" /></span>`;
  }
  return FALLBACK_CEPLUS_LOGO_HTML;
}

/**
 * Detecta si una plantilla estándar heredada (guardada en versiones previas)
 * corresponde a la plantilla CEPlus antigua para actualizarla automáticamente
 * al estándar actual (sin costes, con doble gramaje y logotipo fijo arriba a la izquierda).
 */
export function isLegacyStandardTechnicalSheetHtml(html?: string): boolean {
  if (!html || !html.trim()) return true;
  const trimmed = html.trim();
  const isCeplusDefault =
    trimmed.includes('CEPlus — Comedores Escolares Plus') &&
    trimmed.includes('Ficha Técnica de Plato y Escandallo');
  if (!isCeplusDefault) return false;
  const hasCurrentStandard =
    trimmed.includes('.header-logo {') &&
    trimmed.includes('width: 64px;') &&
    trimmed.includes('{{comensales_centro}}') &&
    trimmed.includes('{{gramajes_total_centro}}') &&
    !trimmed.includes('{{coste_racion}}') &&
    !trimmed.includes('Coste medio por plato');
  return !hasCurrentStandard;
}

/**
 * Determina el HTML efectivo a renderizar para un centro:
 * - Si el centro tiene un modelo oficial importado activo (`!useStandard`), lo usa.
 * - En caso contrario usa siempre la plantilla estándar global de CEPlus.
 */
export function resolveEffectiveTechnicalSheetHtml(
  schoolTemplate?: School['technicalSheetTemplate'],
  globalDefaultHtml?: string
): {
  html: string;
  isUsingImportedModel: boolean;
  activeTemplateName: string;
} {
  const hasImportedHtml = Boolean(
    schoolTemplate &&
      typeof schoolTemplate.html === 'string' &&
      schoolTemplate.html.trim().length > 20
  );

  if (hasImportedHtml && !schoolTemplate?.useStandard) {
    return {
      html: schoolTemplate!.html,
      isUsingImportedModel: true,
      activeTemplateName: schoolTemplate!.name || 'Ficha técnica importada',
    };
  }

  const standardHtml =
    globalDefaultHtml &&
    globalDefaultHtml.trim().length > 20 &&
    !isLegacyStandardTechnicalSheetHtml(globalDefaultHtml)
      ? globalDefaultHtml
      : DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML;

  return {
    html: standardHtml,
    isUsingImportedModel: false,
    activeTemplateName: 'Ficha técnica de CEPlus',
  };
}

function buildIngredientsTableHtml(
  breakdown: UnifiedRecipeBreakdown,
  totalDiners: number
): string {
  const totalSchoolGrams = breakdown.lines.reduce(
    (acc, line) => acc + line.unifiedNetGrams * totalDiners,
    0
  );

  const rows = breakdown.lines
    .map((line) => {
      const name = line.ingredient?.name ?? 'Ingrediente no disponible';
      const totalForSchool = line.unifiedNetGrams * totalDiners;
      return `<tr>
        <td>${escapeHtml(name)}</td>
        <td class="num">${line.unifiedNetGrams} g</td>
        <td class="num"><strong>${escapeHtml(formatKitchenWeight(totalForSchool))}</strong></td>
        <td class="num">${Math.round(line.wastePercent)} %</td>
      </tr>`;
    })
    .join('\n');

  return `<table class="ceplus-ing-table" style="width:100%;border-collapse:collapse;">
    <thead>
      <tr>
        <th>Ingrediente</th>
        <th class="num">Gramaje (1 ración)</th>
        <th class="num">Total centro (${totalDiners} raciones)</th>
        <th class="num">Merma</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
    <tfoot>
      <tr style="background:#f8fafc;font-weight:700;">
        <td>Total neto</td>
        <td class="num">${breakdown.totalNetGrams} g</td>
        <td class="num">${escapeHtml(formatKitchenWeight(totalSchoolGrams))}</td>
        <td class="num">—</td>
      </tr>
    </tfoot>
  </table>`;
}

/**
 * Rellena la plantilla HTML personalizada (o por defecto) con los datos reales
 * del plato y del colegio activo, sin costes y con doble gramaje (1 ración y total centro).
 */
export function renderTechnicalSheetHtml(params: {
  templateHtml?: string;
  recipe: Recipe;
  ingredientsMap: Map<string, Ingredient>;
  school: School;
  referenceDate?: Date;
}): string {
  const { recipe, ingredientsMap, school } = params;
  const baseTemplate = sanitizeTemplateHtml(
    params.templateHtml && params.templateHtml.trim()
      ? params.templateHtml
      : DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML
  );

  const totalDiners = getSchoolTotalDiners(school);
  const breakdown = calculateUnifiedRecipeBreakdown(
    recipe,
    ingredientsMap,
    school.diners
  );
  const allergenIds = getRecipeAllergens(recipe, ingredientsMap);
  const allergenMap = new Map(ALLERGENS.map((a) => [a.id, a.label]));
  const allergensText =
    allergenIds.length === 0
      ? 'Libre de los 14 alérgenos de declaración obligatoria'
      : allergenIds.map((id) => allergenMap.get(id) ?? id).join(' · ');

  const tableHtml = buildIngredientsTableHtml(breakdown, totalDiners);
  const gramajesText = `${breakdown.totalNetGrams} g`;
  const totalSchoolWeightText = formatKitchenWeight(
    breakdown.totalNetGrams * totalDiners
  );
  const dateStr = new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(params.referenceDate ?? new Date());
  const schoolCodeLine = [
    school.code ? `Cód. ${school.code}` : '',
    school.city || '',
  ]
    .filter(Boolean)
    .join(' · ');

  const replacements: Record<string, string> = {
    '{{logo_colegio}}': buildSafeSchoolLogoHtml(school),
    '{{nombre_colegio}}': escapeHtml(school.name),
    '{{codigo_colegio}}': escapeHtml(schoolCodeLine || 'Centro Escolar'),
    '{{localidad_colegio}}': escapeHtml(school.city || ''),
    '{{comensales_centro}}': String(totalDiners),
    '{{fecha_emision}}': escapeHtml(dateStr),
    '{{nombre_plato}}': escapeHtml(recipe.name),
    '{{tipo_plato}}': escapeHtml(recipe.course),
    '{{grupo_nutricional}}': escapeHtml(recipe.mainGroup),
    '{{tecnica_culinaria}}': escapeHtml(recipe.technique),
    '{{tabla_ingredientes}}': tableHtml,
    '{{gramajes}}': escapeHtml(gramajesText),
    '{{gramajes_total_centro}}': escapeHtml(totalSchoolWeightText),
    // Los costes nunca se muestran en la ficha técnica de cocina (solo en escandallos)
    '{{coste_racion}}': '',
    '{{alergenos}}': escapeHtml(allergensText),
    '{{elaboracion}}': escapeHtml(recipe.steps || 'Sin pasos registrados.').replace(
      /\n/g,
      '<br/>'
    ),
    '{{appcc}}': escapeHtml(
      recipe.appccNotes || 'Cocción >= 75 °C. Mantenimiento en caliente >= 65 °C.'
    ).replace(/\n/g, '<br/>'),
  };

  let output = baseTemplate;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }

  if (!/<html[\s>]/i.test(output)) {
    output = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8" /><title>Ficha Técnica — ${escapeHtml(recipe.name)}</title><style>@page{size:A4;margin:14mm;}body{font-family:"Segoe UI",Arial,sans-serif;color:#0f172a;margin:0;padding:18px;background:#fff;font-size:12px;}table{width:100%;border-collapse:collapse;}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;}th{background:#f1f5f9;}</style></head><body>${output}</body></html>`;
  }

  return output;
}

/**
 * Envuelve el HTML renderizado con cabeceras XML heredadas (conservado por compatibilidad).
 * La exportación principal a Word utiliza `technicalSheetDocx.ts` (.docx nativo con PNG incrustado).
 */
export function buildWordDocumentHtml(renderedHtml: string, title: string): string {
  const safeTitle = escapeHtml(title);
  const styleMatch = /<style[^>]*>([\s\S]*?)<\/style>/i.exec(renderedHtml);
  const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(renderedHtml);
  const styles = styleMatch ? styleMatch[1] : '';
  const body = bodyMatch ? bodyMatch[1] : renderedHtml;

  return `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
  <style>
    @page Section1 { size: 21.0cm 29.7cm; margin: 1.5cm; }
    div.Section1 { page: Section1; }
    ${styles}
  </style>
</head>
<body>
  <div class="Section1">
    ${body}
  </div>
</body>
</html>`;
}
