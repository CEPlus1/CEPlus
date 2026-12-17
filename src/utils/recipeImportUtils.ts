import {
  AgeGrams,
  CourseType,
  GeneratedIngredientProposal,
  GeneratedRecipeDraft,
  Ingredient,
  NutritionalGroup,
  PRODUCT_TYPES,
  ProductType,
  Recipe,
  RecipeIngredientLine,
} from '../types';
import {
  calculateNetRealPrice,
  calculateUnifiedPortionGrams,
} from './calculations';
import { isSideDishName, splitMainAndSideDish } from './sideDishUtils';

export const MAX_BATCH_DISHES = 30;

export interface ImportedDishEntry {
  dishName: string;
  courseHint?: CourseType;
  extractedFrom?: string;
}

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
 * Separa automáticamente guarniciones cuando una lista importada contiene platos
 * combinados (ej. "Pollo al horno con ensalada variada") o guarniciones sueltas
 * ("Papas arrugadas", "Ensalada mixta"), deduplicando resultados.
 */
export function splitImportedDishEntries(
  rawDishes: string[],
  maxDishes: number = MAX_BATCH_DISHES
): ImportedDishEntry[] {
  const entries: ImportedDishEntry[] = [];
  const indexByKey = new Map<string, number>();

  const pushEntry = (entry: ImportedDishEntry) => {
    const cleanName = entry.dishName.trim();
    if (cleanName.length < 2) return;
    const key = normalizeCompareText(cleanName);
    if (!key) return;

    const existingIdx = indexByKey.get(key);
    if (existingIdx !== undefined) {
      if (!entries[existingIdx].courseHint && entry.courseHint) {
        entries[existingIdx] = {
          ...entries[existingIdx],
          courseHint: entry.courseHint,
        };
      }
      return;
    }
    if (entries.length >= maxDishes) return;

    indexByKey.set(key, entries.length);
    entries.push({ ...entry, dishName: cleanName });
  };

  for (const rawDish of rawDishes) {
    const clean = String(rawDish ?? '').trim();
    if (clean.length < 2) continue;

    const split = splitMainAndSideDish(clean);
    if (split.sideDish) {
      pushEntry({ dishName: split.mainDish });
      pushEntry({
        dishName: split.sideDish,
        courseHint: 'Guarnición',
        extractedFrom: clean,
      });
    } else if (isSideDishName(clean)) {
      pushEntry({
        dishName: clean,
        courseHint: 'Guarnición',
      });
    } else {
      pushEntry({ dishName: clean });
    }
  }

  return entries;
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

const VALID_PRODUCT_TYPE_LOOKUP = new Map<string, ProductType>(
  PRODUCT_TYPES.map((t) => [normalizeCompareText(t), t])
);

/**
 * Clasifica un ingrediente en su tipo de producto (Carne, Pescado, Verdura,
 * Fruta, Legumbre, Cereal/Pasta, Lácteo, Huevo, Especias, Aceite/Condimento u Otros).
 */
export function inferProductType(
  name: string,
  nutritionalGroup?: NutritionalGroup,
  explicitType?: string
): ProductType {
  if (explicitType) {
    const normalizedExplicit = normalizeCompareText(explicitType);
    const direct = VALID_PRODUCT_TYPE_LOOKUP.get(normalizedExplicit);
    if (direct) return direct;
  }

  const norm = normalizeCompareText(name);

  if (
    /\b(sal|pimienta|pimenton|oregano|comino|laurel|tomillo|romero|perejil|curcuma|curry|canela|nuez moscada|clavo|azafran|especia|especias|hierbas|albahaca|cilantro|eneldo|jengibre)\b/.test(
      norm
    )
  ) {
    return 'Especias';
  }

  if (
    /\b(aceite|aove|vinagre|mostaza|salsa|caldo|sofrito|tomate frito|tomate triturado|mayonesa|miel|azucar|levadura|bicarbonato|condimento|aliño|soja)\b/.test(
      norm
    )
  ) {
    return 'Aceite/Condimento';
  }

  if (
    /\b(lenteja|lentejas|garbanzo|garbanzos|alubia|alubias|judia blanca|judias blancas|pinta|fabada|habichuela|legumbre)\b/.test(
      norm
    )
  ) {
    return 'Legumbre';
  }

  if (
    /\b(arroz|pasta|macarron|macarrones|espagueti|espaguetis|fideo|fideos|tallarin|harina|pan|patata|patatas|avena|cuscus|quinoa|semola|trigo|maiz|cereal|galleta|bizcocho|tortilla de trigo)\b/.test(
      norm
    )
  ) {
    return 'Cereal/Pasta';
  }

  if (
    /\b(leche|queso|yogur|nata|mantequilla|requeson|bechamel|kefir|lacteo|cuajada)\b/.test(
      norm
    )
  ) {
    return 'Lácteo';
  }

  if (/\b(huevo|huevos|clara|yema)\b/.test(norm)) {
    return 'Huevo';
  }

  if (
    /\b(merluza|salmon|caballa|bacalao|atun|bonito|sardina|boqueron|pescadilla|dorada|lubina|trucha|rape|lenguado|abadejo|pescado|calamar|sepia|gamba|mejillon|marisco|panga)\b/.test(
      norm
    )
  ) {
    return 'Pescado';
  }

  if (
    /\b(pollo|pavo|ternera|cerdo|lomo|jamon|pechuga|muslo|contramuslo|carne|picada|cordero|conejo|solomillo|magro|chorizo|bacon|beicon|salchicha|albondiga|hamburguesa)\b/.test(
      norm
    )
  ) {
    return 'Carne';
  }

  if (
    /\b(manzana|naranja|platano|pera|fresa|fresas|melon|sandia|melocoton|mandarina|kiwi|uva|uvas|pina|ciruela|cereza|limon|fruta|albaricoque|nectarina|mango)\b/.test(
      norm
    )
  ) {
    return 'Fruta';
  }

  if (
    /\b(cebolla|zanahoria|tomate|ajo|pimiento|lechuga|espinaca|espinacas|calabacin|calabaza|brocoli|coliflor|puerro|apio|pepino|berenjena|judia verde|judias verdes|guisante|guisantes|acelga|acelgas|champinon|seta|setas|verdura|hortaliza|ensalada|repollo|col|remolacha|esparrago|alcachofa)\b/.test(
      norm
    )
  ) {
    return 'Verdura';
  }

  switch (nutritionalGroup) {
    case 'Carne blanca':
    case 'Carne roja':
      return 'Carne';
    case 'Pescado azul':
    case 'Pescado blanco':
      return 'Pescado';
    case 'Verdura':
      return 'Verdura';
    case 'Fruta':
      return 'Fruta';
    case 'Legumbre':
      return 'Legumbre';
    case 'Cereal/Patata':
      return 'Cereal/Pasta';
    case 'Lácteo':
      return 'Lácteo';
    case 'Huevo':
      return 'Huevo';
    case 'Grasa':
      return 'Aceite/Condimento';
    default:
      return 'Otros';
  }
}

/**
 * Calcula internamente el gramaje unificado por ración aplicando la media de
 * los tres tramos escolares con un 10% de margen de seguridad, redondeado al entero.
 */
export function computeUnifiedPortionGrams(grams: AgeGrams): number {
  return calculateUnifiedPortionGrams(grams);
}

/**
 * Calcula el coste medio único de un borrador importado usando los gramajes
 * unificados de sus ingredientes y recopila sus alérgenos efectivos.
 */
export function computeDraftUnifiedStats(
  draft: GeneratedRecipeDraft,
  existingIngredients: Ingredient[]
): { averageCost: number; allergens: string[] } {
  let averageCost = 0;
  const allergenSet = new Set<string>();

  for (const prop of draft.ingredients) {
    const matched = matchGeneratedIngredient(prop, existingIngredients);
    const price = matched ? matched.pricePerUnit : prop.estimatedPricePerUnit;
    const waste = matched ? matched.wastePercent : prop.wastePercent;
    const netPrice = calculateNetRealPrice(price, waste);
    const unifiedGrams = computeUnifiedPortionGrams(prop.grams);
    averageCost += (unifiedGrams / 1000) * netPrice;

    const ingAllergens = matched ? matched.allergens : prop.allergens;
    for (const a of ingAllergens) allergenSet.add(a);
  }

  return {
    averageCost,
    allergens: Array.from(allergenSet),
  };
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
          supplier: 'Pendiente de asignar',
          pricePerUnit: Math.max(0.2, Number(prop.estimatedPricePerUnit.toFixed(2))),
          unit: prop.unit === 'L' ? 'L' : 'kg',
          wastePercent: Math.min(80, Math.max(0, Math.round(prop.wastePercent))),
          nutritionalGroup: prop.nutritionalGroup,
          productType: inferProductType(
            prop.name,
            prop.nutritionalGroup,
            prop.productType
          ),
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
