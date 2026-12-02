import {
  GeneratedIngredientProposal,
  GeneratedRecipeDraft,
  Ingredient,
  Recipe,
  RecipeIngredientLine,
} from '../types';

export const MAX_BATCH_DISHES = 30;

function normalizeCompareText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
  'con',
  'sin',
  'en',
  'al',
  'fresco',
  'fresca',
  'frescos',
  'frescas',
  'natural',
  'extra',
  'ecologico',
  'ecologica',
]);

function tokenizeMeaningful(raw: string): string[] {
  return normalizeCompareText(raw)
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

/**
 * Parsea una lista pegada por el usuario o el contenido de un .txt / .csv
 * extrayendo nombres de platos limpios, sin duplicados y sin cabeceras genéricas.
 */
export function parseDishNamesInput(rawText: string): string[] {
  const lines = String(rawText ?? '').split(/\r?\n/);
  const seen = new Set<string>();
  const dishes: string[] = [];

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;

    // Si parece una fila CSV con comas o punto y coma, coger la primera columna
    if (line.includes(';')) {
      line = line.split(';')[0] ?? '';
    } else if (line.includes(',')) {
      const firstCol = line.split(',')[0] ?? '';
      // Solo dividir por coma si la primera columna parece un título (no "Pollo, patatas y zanahoria")
      const parts = line.split(',');
      if (parts.length >= 2 && /^(primero|segundo|postre|horno|guiso|plancha|fritura|crudo|\d+)/i.test(parts[1].trim())) {
        line = firstCol;
      }
    }

    // Limpiar comillas, viñetas y numeraciones iniciales (ej. "1. ", "- ", "• ")
    line = line
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/^\s*(?:\d+[.):-]\s*|[-*•–—]\s*)+/, '')
      .trim();

    if (line.length < 2) continue;

    const normalized = normalizeCompareText(line);
    if (
      normalized === 'plato' ||
      normalized === 'platos' ||
      normalized === 'nombre' ||
      normalized === 'nombre del plato' ||
      normalized === 'receta' ||
      normalized === 'recetas' ||
      normalized === 'menu'
    ) {
      continue;
    }

    if (seen.has(normalized)) continue;
    seen.add(normalized);
    dishes.push(line);

    if (dishes.length >= MAX_BATCH_DISHES) break;
  }

  return dishes;
}

/**
 * Cruza un ingrediente propuesto por la IA contra la base de datos actual de ingredientes
 * usando coincidencia exacta normalizada, contención directa o alta similitud de tokens.
 */
export function matchGeneratedIngredient(
  proposal: Pick<GeneratedIngredientProposal, 'name' | 'matchedIngredientId'>,
  existingIngredients: Ingredient[]
): Ingredient | undefined {
  if (proposal.matchedIngredientId) {
    const byId = existingIngredients.find((i) => i.id === proposal.matchedIngredientId);
    if (byId) return byId;
  }

  const targetNorm = normalizeCompareText(proposal.name);
  if (!targetNorm) return undefined;

  // 1. Coincidencia exacta sin tildes ni mayúsculas
  const exact = existingIngredients.find(
    (ing) => normalizeCompareText(ing.name) === targetNorm
  );
  if (exact) return exact;

  // 2. Coincidencia por inclusión directa o similitud de tokens relevantes
  const targetTokens = tokenizeMeaningful(proposal.name);
  if (targetTokens.length === 0) return undefined;

  let bestMatch: Ingredient | undefined;
  let bestScore = 0;

  for (const ing of existingIngredients) {
    const ingNorm = normalizeCompareText(ing.name);
    const ingTokens = tokenizeMeaningful(ing.name);
    if (ingTokens.length === 0) continue;

    // Coincidencia singular/plural simple (ej. "zanahorias" vs "zanahoria")
    const shared = targetTokens.filter((t) =>
      ingTokens.some(
        (it) =>
          it === t ||
          (t.length >= 4 && it.length >= 4 && (it.startsWith(t) || t.startsWith(it)))
      )
    ).length;

    if (shared === 0) continue;

    const recall = shared / targetTokens.length;
    const precision = shared / ingTokens.length;
    let score = (2 * precision * recall) / (precision + recall);

    if (ingNorm.includes(targetNorm) || targetNorm.includes(ingNorm)) {
      score = Math.max(score, 0.78);
    }

    if (score > bestScore) {
      bestScore = score;
      bestMatch = ing;
    }
  }

  return bestScore >= 0.72 ? bestMatch : undefined;
}

export interface RecipeImportCommitResult {
  newIngredients: Ingredient[];
  newRecipes: Recipe[];
  createdIngredientNames: string[];
  matchedIngredientCount: number;
}

/**
 * Resuelve las fichas generadas y aprobadas en la revisión previa:
 * - Reutiliza ingredientes existentes (con su precio, merma y alérgenos reales).
 * - Crea ingredientes nuevos una sola vez marcados con `isEstimatedPrice: true`.
 * - Devuelve el conjunto listo para guardar en el catálogo activo y registrar en el Audit Log.
 */
export function buildRecipeImportCommit(
  drafts: GeneratedRecipeDraft[],
  existingIngredients: Ingredient[],
  idTimestamp: number = Date.now()
): RecipeImportCommitResult {
  const approved = drafts.filter((d) => d.selected && !d.error && d.ingredients.length > 0);
  const workingPool: Ingredient[] = [...existingIngredients];
  const newIngredients: Ingredient[] = [];
  const createdIngredientNames: string[] = [];
  const newRecipes: Recipe[] = [];
  let matchedIngredientCount = 0;
  let ingCounter = 0;

  approved.forEach((draft, recipeIdx) => {
    const lines: RecipeIngredientLine[] = [];
    const seenLineIds = new Set<string>();

    for (const prop of draft.ingredients) {
      const matched = matchGeneratedIngredient(prop, workingPool);
      let resolvedId: string;

      if (matched) {
        resolvedId = matched.id;
        matchedIngredientCount += 1;
      } else {
        ingCounter += 1;
        const created: Ingredient = {
          id: `ing-ia-${idTimestamp}-${ingCounter}`,
          name: prop.name.trim(),
          supplier: 'Pendiente de asignar (IA)',
          pricePerUnit: Math.max(0.2, Number(prop.estimatedPricePerUnit.toFixed(2))),
          unit: prop.unit === 'L' ? 'L' : 'kg',
          wastePercent: Math.min(80, Math.max(0, Math.round(prop.wastePercent))),
          nutritionalGroup: prop.nutritionalGroup,
          season: prop.season,
          allergens: prop.allergens,
          isLocal: Boolean(prop.isLocal),
          isOrganic: Boolean(prop.isOrganic),
          isEstimatedPrice: true,
        };
        workingPool.push(created);
        newIngredients.push(created);
        createdIngredientNames.push(created.name);
        resolvedId = created.id;
      }

      if (seenLineIds.has(resolvedId)) {
        const existingLine = lines.find((l) => l.ingredientId === resolvedId);
        if (existingLine) {
          existingLine.grams.infantil += Math.max(0, Math.round(prop.grams.infantil));
          existingLine.grams.primaria1 += Math.max(0, Math.round(prop.grams.primaria1));
          existingLine.grams.primaria2 += Math.max(0, Math.round(prop.grams.primaria2));
        }
      } else {
        seenLineIds.add(resolvedId);
        lines.push({
          ingredientId: resolvedId,
          grams: {
            infantil: Math.max(1, Math.round(prop.grams.infantil)),
            primaria1: Math.max(1, Math.round(prop.grams.primaria1)),
            primaria2: Math.max(1, Math.round(prop.grams.primaria2)),
          },
        });
      }
    }

    if (lines.length === 0) return;

    newRecipes.push({
      id: `rec-ia-${idTimestamp}-${recipeIdx + 1}`,
      name: draft.name.trim(),
      course: draft.course,
      mainGroup: draft.mainGroup,
      technique: draft.technique,
      ingredients: lines,
      steps: draft.steps.trim(),
      appccNotes: draft.appccNotes.trim(),
    });
  });

  return {
    newIngredients,
    newRecipes,
    createdIngredientNames,
    matchedIngredientCount,
  };
}
