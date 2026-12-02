import {
  DeliveryNoteData,
  DeliveryNoteUnit,
  Ingredient,
} from '../types';
import { formatNumber } from './calculations';

/**
 * Normaliza texto eliminando tildes, signos y palabras vacías para emparejar
 * productos detectados en albaranes con ingredientes de la base de datos.
 */
export function normalizeMatchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'con',
  'sin',
  'en',
  'para',
  'fresco',
  'fresca',
  'extra',
  'primera',
  'calidad',
  'caja',
  'bolsa',
  'pack',
  'kg',
  'gr',
  'g',
  'l',
  'lt',
  'ud',
]);

function tokenize(value: string): string[] {
  return normalizeMatchText(value)
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

/**
 * Busca el ingrediente más probable de la base de datos para una línea de albarán.
 * Devuelve el ID del ingrediente sugerido (o null si la similitud es demasiado baja).
 */
export function suggestIngredientMatch(
  productName: string,
  ingredients: Ingredient[]
): { ingredientId: string | null; confidence: number } {
  const normProd = normalizeMatchText(productName);
  if (!normProd) return { ingredientId: null, confidence: 0 };

  const prodTokens = tokenize(productName);

  let bestId: string | null = null;
  let bestScore = 0;

  for (const ing of ingredients) {
    const normIng = normalizeMatchText(ing.name);
    if (!normIng) continue;

    // Coincidencia exacta o inclusión directa
    if (normIng === normProd) {
      return { ingredientId: ing.id, confidence: 1 };
    }

    let score = 0;
    if (normProd.includes(normIng) || normIng.includes(normProd)) {
      score = 0.85;
    } else if (prodTokens.length > 0) {
      const ingTokens = tokenize(ing.name);
      if (ingTokens.length > 0) {
        let hits = 0;
        for (const pt of prodTokens) {
          const matched = ingTokens.some(
            (it) =>
              it === pt ||
              (pt.length >= 4 && it.startsWith(pt.slice(0, 4))) ||
              (it.length >= 4 && pt.startsWith(it.slice(0, 4)))
          );
          if (matched) hits++;
        }
        const unionSize = new Set([...prodTokens, ...ingTokens]).size;
        const jaccard = hits / Math.max(1, unionSize);
        const recall = hits / Math.max(1, Math.min(prodTokens.length, ingTokens.length));
        score = recall * 0.65 + jaccard * 0.35;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = ing.id;
    }
  }

  return bestScore >= 0.38
    ? { ingredientId: bestId, confidence: Number(bestScore.toFixed(2)) }
    : { ingredientId: null, confidence: 0 };
}

export function normalizeDeliveryUnit(raw: unknown): DeliveryNoteUnit {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'l' || s === 'lt' || s === 'litro' || s === 'litros') return 'L';
  if (s === 'ud' || s === 'u' || s === 'uds' || s === 'unidad' || s === 'unidades' || s === 'caja' || s === 'pack') {
    return 'ud';
  }
  return 'kg';
}

/**
 * Genera un archivo CSV compatible con Excel español (delimitador ';' y BOM UTF-8)
 * a partir del albarán digitalizado y revisado.
 */
export function buildDeliveryNoteCsv(
  schoolName: string,
  note: DeliveryNoteData
): string {
  const esc = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const total = note.items.reduce(
    (sum, item) => sum + (Number.isFinite(item.totalAmount) ? item.totalAmount : 0),
    0
  );

  const lines: string[] = [
    'CEPlus — Comedores Escolares Plus (Albarán Digitalizado)',
    `Centro Escolar;${esc(schoolName)}`,
    `Proveedor;${esc(note.supplierName || 'Sin especificar')}`,
    `Fecha albarán;${esc(note.documentDate || 'Sin fecha')}`,
    `Nº documento;${esc(note.documentNumber || 'Sin número')}`,
    '',
    'Artículo;Cantidad;Unidad;Precio unitario (€);Importe total (€)',
  ];

  for (const item of note.items) {
    lines.push(
      [
        esc(item.productName),
        formatNumber(item.quantity, 2),
        item.unit,
        formatNumber(item.unitPrice, 2),
        formatNumber(item.totalAmount, 2),
      ].join(';')
    );
  }

  lines.push('');
  lines.push(`TOTAL ALBARÁN;;;;${formatNumber(total, 2)}`);

  return '\uFEFF' + lines.join('\n');
}
