import { ALLERGENS, AllergenId } from '../types';
import { escapeHtml } from './technicalSheetTemplate';

export interface AllergenIconMeta {
  id: AllergenId;
  shortLabel: string;
  fullLabel: string;
  color: string;
  glyphSvg: string;
}

/**
 * 14 alérgenos oficiales según Reglamento (UE) n.º 1169/2011 con pictogramas circulares
 * de estilo europeo de hostelería en SVG inline (cero URLs externas, 100% nítido en html2canvas).
 */
export const ALLERGEN_ICON_LIST: AllergenIconMeta[] = [
  {
    id: 'gluten',
    shortLabel: 'Gluten',
    fullLabel: 'Cereales con gluten',
    color: '#D97706',
    // Espiga de trigo estilizada
    glyphSvg: `
      <path d="M12 19.2V5.8" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round"/>
      <ellipse cx="9.2" cy="15.2" rx="2.3" ry="1.3" transform="rotate(-35 9.2 15.2)" fill="#FFFFFF"/>
      <ellipse cx="14.8" cy="15.2" rx="2.3" ry="1.3" transform="rotate(35 14.8 15.2)" fill="#FFFFFF"/>
      <ellipse cx="9.2" cy="11.5" rx="2.3" ry="1.3" transform="rotate(-35 9.2 11.5)" fill="#FFFFFF"/>
      <ellipse cx="14.8" cy="11.5" rx="2.3" ry="1.3" transform="rotate(35 14.8 11.5)" fill="#FFFFFF"/>
      <ellipse cx="9.6" cy="8.1" rx="2" ry="1.15" transform="rotate(-35 9.6 8.1)" fill="#FFFFFF"/>
      <ellipse cx="14.4" cy="8.1" rx="2" ry="1.15" transform="rotate(35 14.4 8.1)" fill="#FFFFFF"/>
      <ellipse cx="12" cy="5.5" rx="1.2" ry="1.9" fill="#FFFFFF"/>
    `,
  },
  {
    id: 'crustaceos',
    shortLabel: 'Crustáceos',
    fullLabel: 'Crustáceos',
    color: '#DC2626',
    // Gamba / crustáceo curvado con antenas
    glyphSvg: `
      <path d="M15.8 7.6c-2.6-1.3-6.4-.8-8.2 1.8-1.5 2.1-1.3 5.2.6 7 1.3 1.2 3.1 1.7 4.7 1.3l1.7 1.4 1.3-1.4-1.3-1.4c-.7.2-1.9.1-2.8-.6-1.1-.9-1.2-2.6-.3-3.7 1-1.2 2.8-1.5 4.4-.8l.7-1.6c-.2-.8-.4-1.5-.8-2z" fill="#FFFFFF"/>
      <path d="M15.6 7.5c1.5-1.2 3.2-1.4 4.2-.8M16.2 9.2c1.4-.5 2.7-.2 3.4.5" fill="none" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round"/>
      <circle cx="14.6" cy="8.8" r="0.85" fill="#DC2626"/>
    `,
  },
  {
    id: 'huevos',
    shortLabel: 'Huevos',
    fullLabel: 'Huevos',
    color: '#EAB308',
    // Huevo con yema interior
    glyphSvg: `
      <path d="M12 4.6c-2.9 0-5.4 5.2-5.4 9.1 0 3.2 2.4 5.6 5.4 5.6s5.4-2.4 5.4-5.6c0-3.9-2.5-9.1-5.4-9.1z" fill="#FFFFFF"/>
      <circle cx="12" cy="14" r="2.7" fill="#EAB308"/>
      <circle cx="11.1" cy="13.1" r="0.85" fill="#FEF9C3"/>
    `,
  },
  {
    id: 'pescado',
    shortLabel: 'Pescado',
    fullLabel: 'Pescado',
    color: '#0284C7',
    // Pez mediterráneo nítido
    glyphSvg: `
      <path d="M4.6 12c2.2-3.4 6-4.7 9.9-3.3 1.4.5 2.7 1.4 3.7 2.8l2-2.3v5.6l-2-2.3c-1 1.4-2.3 2.3-3.7 2.8-3.9 1.4-7.7.1-9.9-3.3z" fill="#FFFFFF"/>
      <circle cx="8.6" cy="11.1" r="1.05" fill="#0284C7"/>
      <path d="M11.6 9.9c-.8 1.3-.8 2.9 0 4.2" fill="none" stroke="#0284C7" stroke-width="1.15" stroke-linecap="round"/>
    `,
  },
  {
    id: 'cacahuetes',
    shortLabel: 'Cacahuetes',
    fullLabel: 'Cacahuetes',
    color: '#92400E',
    // Cáscara de cacahuete en forma de ocho
    glyphSvg: `
      <path d="M15.6 5.6c-1.8-.9-4 .1-4.6 2-.3.9-.6 1.5-1.3 2.1-.6.6-1.3.9-2.2 1.2-1.9.6-2.9 2.7-2 4.5.9 1.8 3.2 2.5 5.1 1.5 1.1-.6 1.7-1.4 2.2-2.3.5-.8 1.1-1.3 2-1.8 1.9-.9 2.6-3.2 1.7-5-.2-.8-.5-1.6-.9-2.2z" fill="#FFFFFF"/>
      <path d="M10.4 13.5l3.2-3.2M8.9 14.8l1.2-1.2M13.9 9.8l1.2-1.2" stroke="#92400E" stroke-width="1.1" stroke-linecap="round"/>
    `,
  },
  {
    id: 'soja',
    shortLabel: 'Soja',
    fullLabel: 'Soja',
    color: '#16A34A',
    // Vaina de soja con 3 granos
    glyphSvg: `
      <path d="M18.2 6.2c-4.7-.1-10.4 3.4-12.1 8.5-.6 1.8.4 3.5 2.2 3.1 4.8-1 9.5-5.3 10.6-9.9.2-.9-.1-1.7-.7-1.7z" fill="#FFFFFF"/>
      <circle cx="9.2" cy="15.1" r="1.45" fill="#16A34A"/>
      <circle cx="12.6" cy="12.6" r="1.45" fill="#16A34A"/>
      <circle cx="15.7" cy="9.5" r="1.3" fill="#16A34A"/>
    `,
  },
  {
    id: 'lacteos',
    shortLabel: 'Lácteos',
    fullLabel: 'Lácteos',
    color: '#2563EB',
    // Botella de leche clásica
    glyphSvg: `
      <rect x="9.6" y="4.8" width="4.8" height="2" rx="0.8" fill="#FFFFFF"/>
      <path d="M10.2 7.2h3.6l1.8 3.3v7.5c0 .9-.7 1.6-1.6 1.6h-4c-.9 0-1.6-.7-1.6-1.6v-7.5l1.8-3.3z" fill="#FFFFFF"/>
      <rect x="9.6" y="12.4" width="4.8" height="2.6" rx="0.6" fill="#2563EB"/>
    `,
  },
  {
    id: 'frutos_cascara',
    shortLabel: 'Frutos cáscara',
    fullLabel: 'Frutos de cáscara',
    color: '#78350F',
    // Avellana / nuez con cúpula
    glyphSvg: `
      <path d="M12 5.2c-3.4 0-6 2.1-6 4.4h12c0-2.3-2.6-4.4-6-4.4z" fill="#FFFFFF"/>
      <path d="M12 5.2V3.8" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M6.8 10.6h10.4c0 4.2-2.4 7.7-5.2 8.7-2.8-1-5.2-4.5-5.2-8.7z" fill="#FFFFFF"/>
      <path d="M10.2 13.4c.4 1.6 1.1 2.9 1.8 3.6" fill="none" stroke="#78350F" stroke-width="1.1" stroke-linecap="round"/>
    `,
  },
  {
    id: 'apio',
    shortLabel: 'Apio',
    fullLabel: 'Apio',
    color: '#15803D',
    // Tallo de apio con hojas
    glyphSvg: `
      <path d="M10.2 19.2l-.8-8.2M12 19.2V9.8M13.8 19.2l.8-8.2" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="8.6" cy="8.2" r="2.2" fill="#FFFFFF"/>
      <circle cx="12" cy="6.6" r="2.4" fill="#FFFFFF"/>
      <circle cx="15.4" cy="8.2" r="2.2" fill="#FFFFFF"/>
      <path d="M8.9 17.5h6.2" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round"/>
    `,
  },
  {
    id: 'mostaza',
    shortLabel: 'Mostaza',
    fullLabel: 'Mostaza',
    color: '#CA8A04',
    // Bote dispensador de mostaza
    glyphSvg: `
      <path d="M12 4.3l1.3 3h-2.6l1.3-3z" fill="#FFFFFF"/>
      <rect x="9.3" y="7.5" width="5.4" height="1.7" rx="0.6" fill="#FFFFFF"/>
      <rect x="8.3" y="9.8" width="7.4" height="9.4" rx="1.8" fill="#FFFFFF"/>
      <rect x="9.6" y="12.5" width="4.8" height="3.6" rx="0.6" fill="#CA8A04"/>
    `,
  },
  {
    id: 'sesamo',
    shortLabel: 'Sésamo',
    fullLabel: 'Granos de sésamo',
    color: '#A16207',
    // Racimo de semillas de sésamo en gota
    glyphSvg: `
      <path d="M12 5.4c1.3 1.7 1.8 3.1 1.4 4.1-.4.9-2.4.9-2.8 0-.4-1 .1-2.4 1.4-4.1z" fill="#FFFFFF"/>
      <path d="M7.6 10.6c1.6 1.1 2.4 2.3 2.2 3.4-.2 1-2.1 1.3-2.8.5-.7-.8-.6-2.2.6-3.9z" fill="#FFFFFF"/>
      <path d="M16.4 10.6c-1.6 1.1-2.4 2.3-2.2 3.4.2 1 2.1 1.3 2.8.5.7-.8.6-2.2-.6-3.9z" fill="#FFFFFF"/>
      <path d="M12 13.4c1.3 1.7 1.8 3.1 1.4 4.1-.4.9-2.4.9-2.8 0-.4-1 .1-2.4 1.4-4.1z" fill="#FFFFFF"/>
    `,
  },
  {
    id: 'sulfitos',
    shortLabel: 'Sulfitos',
    fullLabel: 'Dióxido de azufre y sulfitos',
    color: '#7E22CE',
    // Distintivo clásico SO2 en pictograma circular
    glyphSvg: `
      <path d="M9.7 7.2h4.6v1.8l2.5 5.4c.6 1.3-.3 2.8-1.7 2.8H8.9c-1.4 0-2.3-1.5-1.7-2.8L9.7 9V7.2z" fill="none" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M8.8 5.8h6.4" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M8.2 14.2h7.6l.6 1.4c.2.5-.1 1-.7 1H8.3c-.6 0-.9-.5-.7-1l.6-1.4z" fill="#FFFFFF"/>
      <circle cx="11.2" cy="11.8" r="0.9" fill="#FFFFFF"/>
      <circle cx="13.4" cy="12.6" r="0.7" fill="#FFFFFF"/>
    `,
  },
  {
    id: 'altramuces',
    shortLabel: 'Altramuces',
    fullLabel: 'Altramuces',
    color: '#EA580C',
    // Semillas redondeadas / flor de altramuz
    glyphSvg: `
      <circle cx="12" cy="7.5" r="2.3" fill="#FFFFFF"/>
      <circle cx="8.3" cy="11.2" r="2.2" fill="#FFFFFF"/>
      <circle cx="15.7" cy="11.2" r="2.2" fill="#FFFFFF"/>
      <circle cx="9.6" cy="15.5" r="2.2" fill="#FFFFFF"/>
      <circle cx="14.4" cy="15.5" r="2.2" fill="#FFFFFF"/>
      <circle cx="12" cy="12" r="1.4" fill="#EA580C"/>
    `,
  },
  {
    id: 'moluscos',
    shortLabel: 'Moluscos',
    fullLabel: 'Moluscos',
    color: '#0D9488',
    // Concha de vieira / almeja estriada
    glyphSvg: `
      <path d="M12 6.2c-4.2 0-7.2 2.9-6.6 6.8.4 2.5 2.4 4.2 4.6 4.6l-.6 1.4h5.2l-.6-1.4c2.2-.4 4.2-2.1 4.6-4.6.6-3.9-2.4-6.8-6.6-6.8z" fill="#FFFFFF"/>
      <path d="M12 16.5V7.8M11 16.4l-2.8-7.4M13 16.4l2.8-7.4M9.8 16l-3.6-4.2M14.2 16l3.6-4.2" stroke="#0D9488" stroke-width="1.05" stroke-linecap="round"/>
    `,
  },
];

export const ALLERGEN_ICON_MAP: Record<AllergenId, AllergenIconMeta> =
  ALLERGEN_ICON_LIST.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<AllergenId, AllergenIconMeta>
  );

/**
 * Devuelve un icono circular SVG inline (estilo europeo oficial de hostelería)
 * para un alérgeno concreto. 100% embebido para máxima nitidez en navegador y html2canvas.
 */
export function renderAllergenIconSvg(
  allergenId: AllergenId,
  size = 19
): string {
  const meta = ALLERGEN_ICON_MAP[allergenId];
  if (!meta) return '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" role="img" aria-label="${escapeHtml(meta.fullLabel)}" class="ceplus-allergen-svg" data-allergen-id="${meta.id}" style="display:inline-block;vertical-align:middle;flex-shrink:0;"><title>${escapeHtml(meta.fullLabel)}</title><circle cx="12" cy="12" r="11.4" fill="${meta.color}"/><circle cx="12" cy="12" r="10.4" fill="none" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="0.9"/>${meta.glyphSvg}</svg>`;
}

/**
 * Genera la fila de iconos circulares pequeños (18–20px) para mostrar debajo
 * del nombre de un plato individual. Si no tiene alérgenos, devuelve cadena vacía.
 */
export function renderDishAllergenIconsHtml(
  allergenIds: AllergenId[],
  size = 19
): string {
  if (!allergenIds || allergenIds.length === 0) return '';

  const uniqueOrdered = ALLERGENS.map((a) => a.id).filter((id) =>
    allergenIds.includes(id)
  );
  if (uniqueOrdered.length === 0) return '';

  const iconsMarkup = uniqueOrdered
    .map(
      (id) =>
        `<span class="dish-allergen-icon" title="${escapeHtml(ALLERGEN_ICON_MAP[id].fullLabel)}">${renderAllergenIconSvg(id, size)}</span>`
    )
    .join('');

  return `<div class="dish-allergens-row" data-allergen-count="${uniqueOrdered.length}">${iconsMarkup}</div>`;
}

/**
 * Genera la leyenda visual compacta de los 14 alérgenos oficiales para la zona central
 * de la cabecera, destacando visualmente los que están presentes en la semana planificada.
 */
export function renderHeaderAllergenLegendHtml(
  presentInWeek: Set<AllergenId>
): string {
  const hasAnyPresent = presentInWeek.size > 0;
  const cols = 4;
  const rowsHtml: string[] = [];

  for (let i = 0; i < ALLERGEN_ICON_LIST.length; i += cols) {
    const cells: string[] = [];
    for (let c = 0; c < cols; c += 1) {
      const meta = ALLERGEN_ICON_LIST[i + c];
      if (!meta) {
        cells.push('<td class="hl-cell hl-cell-empty"></td>');
        continue;
      }
      const isPresent = presentInWeek.has(meta.id);
      const stateClass = hasAnyPresent
        ? isPresent
          ? 'hl-item hl-item-active'
          : 'hl-item hl-item-muted'
        : 'hl-item';

      cells.push(
        `<td class="hl-cell"><div class="${stateClass}" data-allergen-legend="${meta.id}" data-active="${isPresent ? 'true' : 'false'}"><span class="hl-icon">${renderAllergenIconSvg(meta.id, 15)}</span><span class="hl-name">${escapeHtml(meta.shortLabel)}</span></div></td>`
      );
    }
    rowsHtml.push(`<tr>${cells.join('')}</tr>`);
  }

  const subtitleText = hasAnyPresent
    ? `${presentInWeek.size} presente${presentInWeek.size === 1 ? '' : 's'} esta semana`
    : '14 alérgenos oficiales (UE 1169/2011)';

  return `<div class="ceplus-header-allergens" data-testid="header-allergen-legend">
    <div class="hl-top">
      <span class="hl-title">Alérgenos (UE 1169/2011)</span>
      <span class="hl-sub">${escapeHtml(subtitleText)}</span>
    </div>
    <table class="hl-table" role="presentation">
      <colgroup>
        <col style="width:25%" /><col style="width:25%" /><col style="width:25%" /><col style="width:25%" />
      </colgroup>
      <tbody>
        ${rowsHtml.join('')}
      </tbody>
    </table>
  </div>`;
}
