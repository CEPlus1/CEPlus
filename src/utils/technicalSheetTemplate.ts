import { ALLERGENS, Ingredient, Recipe, School } from '../types';
import {
  calculateGrossGrams,
  calculateNetRealPrice,
  calculateRecipeCostByAge,
  formatEuro,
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
    description: 'Primero, Segundo o Postre',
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
    description: 'Tabla completa de escandallo con gramajes, mermas y costes',
  },
  {
    token: '{{gramajes}}',
    label: 'Resumen gramajes',
    description: 'Peso neto total por ración en Infantil, Primaria 1 y Primaria 2',
  },
  {
    token: '{{coste_racion}}',
    label: 'Coste por ración',
    description: 'Tabla/resumen de costes por tramo de edad (Infantil, Prim. 1, Prim. 2)',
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
    align-items: center;
    padding: 14px 18px;
    border-bottom: 2px solid #064e3b;
    background: #f8fafc;
  }
  .header-brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .header-logo img, .header-logo svg {
    max-height: 52px;
    max-width: 120px;
    object-fit: contain;
    display: block;
  }
  .header-school {
    font-size: 15px;
    font-weight: 700;
    color: #0f172a;
  }
  .header-meta {
    font-size: 11px;
    color: #475569;
    margin-top: 2px;
  }
  .header-doc {
    text-align: right;
  }
  .doc-title {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #064e3b;
  }
  .doc-date {
    font-size: 11px;
    color: #64748b;
    margin-top: 2px;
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
  table.ceplus-ing-table, table.ceplus-cost-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11.5px;
  }
  table.ceplus-ing-table th, table.ceplus-ing-table td,
  table.ceplus-cost-table th, table.ceplus-cost-table td {
    border: 1px solid #cbd5e1;
    padding: 6px 8px;
  }
  table.ceplus-ing-table th, table.ceplus-cost-table th {
    background: #ecfdf5;
    color: #064e3b;
    font-weight: 700;
    text-align: left;
  }
  table.ceplus-ing-table td.num, table.ceplus-ing-table th.num,
  table.ceplus-cost-table td.num, table.ceplus-cost-table th.num {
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
        <div>
          <div class="header-school">{{nombre_colegio}}</div>
          <div class="header-meta">{{codigo_colegio}}</div>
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
        </tr>
      </table>
    </div>

    <div class="section">
      <h2 class="section-title">1. Escandallo de ingredientes y gramajes netos</h2>
      {{tabla_ingredientes}}
      <div style="margin-top:8px;font-size:11px;color:#334155;">
        <strong>Peso neto total por ración:</strong> {{gramajes}}
      </div>
    </div>

    <div class="section">
      <h2 class="section-title">2. Valoración económica por tramo de edad</h2>
      {{coste_racion}}
    </div>

    <div class="section">
      <h2 class="section-title">3. Declaración de alérgenos (Reglamento UE 1169/2011)</h2>
      <div class="allergen-box">{{alergenos}}</div>
    </div>

    <div class="section">
      <h2 class="section-title">4. Proceso de elaboración y control APPCC</h2>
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
 * Higieniza plantillas HTML/CSS personalizadas (generadas por IA o editadas por el usuario)
 * eliminando scripts, manejadores inline, iframes, objetos embebidos y esquemas peligrosos.
 */
export function sanitizeTemplateHtml(rawHtml: string): string {
  let clean = String(rawHtml ?? '').trim();
  if (!clean) return DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML;

  clean = clean
    // Eliminar etiquetas ejecutables o de incrustación peligrosa
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '')
    .replace(/<(iframe|object|embed|applet|form|base|link)\b[\s\S]*?(?:<\/\1>|\/?>)/gi, '')
    .replace(/<meta\b[^>]*http-equiv[^>]*>/gi, '')
    // Eliminar atributos de eventos inline (onclick, onerror, onload, etc.)
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Bloquear esquemas javascript: / vbscript: en href/src
    .replace(/(href|src|action)\s*=\s*(["'])\s*(?:javascript|vbscript):[^"']*\2/gi, '$1="#"')
    .replace(/(href|src|action)\s*=\s*(?:javascript|vbscript):[^\s>]+/gi, '$1="#"')
    // Limpiar expresiones CSS heredadas o @import remotos dentro de <style>
    .replace(/@import\s+[^;]+;/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\s*\(\s*["']?\s*(?:javascript|vbscript):[^)]*\)/gi, '');

  return clean;
}

const FALLBACK_CEPLUS_LOGO_HTML = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" role="img" aria-label="CEPlus"><rect width="40" height="40" rx="8" fill="#0F2942"/><circle cx="19" cy="21" r="10.5" fill="none" stroke="#FFFFFF" stroke-width="2"/><path d="M13 24.5C13 17.5 19.5 14 25.5 14C25.5 21.5 20.5 26 14 25.5Z" fill="#10B981"/><path d="M29.5 8.5V15.5M26 12H33" stroke="#10B981" stroke-width="2.4" stroke-linecap="round"/></svg>`;

function buildSafeSchoolLogoHtml(school: School): string {
  if (
    typeof school.logoDataUrl === 'string' &&
    /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(
      school.logoDataUrl.trim()
    )
  ) {
    return `<img src="${school.logoDataUrl.trim()}" alt="Logo de ${escapeHtml(school.name)}" style="max-height:52px;max-width:120px;object-fit:contain;display:block;" />`;
  }
  return FALLBACK_CEPLUS_LOGO_HTML;
}

function buildIngredientsTableHtml(
  recipe: Recipe,
  ingredientsMap: Map<string, Ingredient>
): { tableHtml: string; totalInf: number; totalP1: number; totalP2: number } {
  let totalInf = 0;
  let totalP1 = 0;
  let totalP2 = 0;

  const rows = recipe.ingredients
    .map((line) => {
      const ing = ingredientsMap.get(line.ingredientId);
      const name = ing?.name ?? 'Ingrediente no disponible';
      const waste = ing?.wastePercent ?? 0;
      const netPrice = ing
        ? calculateNetRealPrice(ing.pricePerUnit, ing.wastePercent)
        : 0;
      const costP1 = (line.grams.primaria1 / 1000) * netPrice;
      const grossP1 = Math.round(calculateGrossGrams(line.grams.primaria1, waste));

      totalInf += line.grams.infantil;
      totalP1 += line.grams.primaria1;
      totalP2 += line.grams.primaria2;

      return `<tr>
        <td>${escapeHtml(name)}${ing?.isEstimatedPrice ? ' <em style="color:#b45309;">(precio est.)</em>' : ''}</td>
        <td class="num">${line.grams.infantil} g</td>
        <td class="num">${line.grams.primaria1} g</td>
        <td class="num">${line.grams.primaria2} g</td>
        <td class="num">${Math.round(waste)} %</td>
        <td class="num">${grossP1} g</td>
        <td class="num">${escapeHtml(formatEuro(costP1))}</td>
      </tr>`;
    })
    .join('\n');

  const tableHtml = `<table class="ceplus-ing-table" style="width:100%;border-collapse:collapse;">
    <thead>
      <tr>
        <th>Ingrediente</th>
        <th class="num">Infantil (3–5)</th>
        <th class="num">Primaria 1 (6–9)</th>
        <th class="num">Primaria 2 (10–12)</th>
        <th class="num">Merma</th>
        <th class="num">Bruto P1</th>
        <th class="num">Coste P1</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>`;

  return { tableHtml, totalInf, totalP1, totalP2 };
}

function buildCostSummaryHtml(costs: {
  infantil: number;
  primaria1: number;
  primaria2: number;
}): string {
  return `<table class="ceplus-cost-table" style="width:100%;border-collapse:collapse;">
    <thead>
      <tr>
        <th>Infantil (3–5 años)</th>
        <th>Primaria 1 (6–9 años)</th>
        <th>Primaria 2 (10–12 años)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="num"><strong>${escapeHtml(formatEuro(costs.infantil))}</strong> / ración</td>
        <td class="num"><strong>${escapeHtml(formatEuro(costs.primaria1))}</strong> / ración</td>
        <td class="num"><strong>${escapeHtml(formatEuro(costs.primaria2))}</strong> / ración</td>
      </tr>
    </tbody>
  </table>`;
}

/**
 * Rellena la plantilla HTML personalizada (o por defecto) con los datos reales
 * del plato y del colegio activo, aplicando sanitización y escape HTML seguro.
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

  const costs = calculateRecipeCostByAge(recipe, ingredientsMap);
  const allergenIds = getRecipeAllergens(recipe, ingredientsMap);
  const allergenMap = new Map(ALLERGENS.map((a) => [a.id, a.label]));
  const allergensText =
    allergenIds.length === 0
      ? 'Libre de los 14 alérgenos de declaración obligatoria'
      : allergenIds.map((id) => allergenMap.get(id) ?? id).join(' · ');

  const { tableHtml, totalInf, totalP1, totalP2 } = buildIngredientsTableHtml(
    recipe,
    ingredientsMap
  );
  const gramajesText = `Infantil: ${totalInf} g · Primaria 1: ${totalP1} g · Primaria 2: ${totalP2} g`;
  const costHtml = buildCostSummaryHtml(costs);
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
    '{{fecha_emision}}': escapeHtml(dateStr),
    '{{nombre_plato}}': escapeHtml(recipe.name),
    '{{tipo_plato}}': escapeHtml(recipe.course),
    '{{grupo_nutricional}}': escapeHtml(recipe.mainGroup),
    '{{tecnica_culinaria}}': escapeHtml(recipe.technique),
    '{{tabla_ingredientes}}': tableHtml,
    '{{gramajes}}': escapeHtml(gramajesText),
    '{{coste_racion}}': costHtml,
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

  // Asegurar envoltura HTML completa si el usuario pegó solo un fragmento <div> o <table>
  if (!/<html[\s>]/i.test(output)) {
    output = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8" /><title>Ficha Técnica — ${escapeHtml(recipe.name)}</title><style>@page{size:A4;margin:14mm;}body{font-family:"Segoe UI",Arial,sans-serif;color:#0f172a;margin:0;padding:18px;background:#fff;font-size:12px;}table{width:100%;border-collapse:collapse;}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;}th{background:#f1f5f9;}</style></head><body>${output}</body></html>`;
  }

  return output;
}

/**
 * Envuelve el HTML renderizado con cabeceras XML compatibles con Microsoft Word (.doc)
 * y LibreOffice Writer para descarga directa.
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
