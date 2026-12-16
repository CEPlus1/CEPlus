import { DishDatabasePack } from '../data/resourcesData';
import { Ingredient, Recipe, RecipeIngredientLine } from '../types';
import { inferProductType, matchGeneratedIngredient } from './recipeImportUtils';

function normalizeDishName(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DishPackImportResult {
  nextRecipes: Recipe[];
  nextIngredients: Ingredient[];
  addedRecipes: Recipe[];
  skippedRecipeNames: string[];
  createdIngredients: Ingredient[];
}

/**
 * Calcula cuántos platos de un pack ya existen en el recetario del centro activo.
 */
export function getPackImportStatus(
  pack: DishDatabasePack,
  existingRecipes: Recipe[]
): {
  totalDishes: number;
  alreadyPresentCount: number;
  pendingCount: number;
} {
  const existingNames = new Set(existingRecipes.map((r) => normalizeDishName(r.name)));
  let alreadyPresentCount = 0;

  for (const dish of pack.dishes) {
    if (existingNames.has(normalizeDishName(dish.name))) {
      alreadyPresentCount += 1;
    }
  }

  return {
    totalDishes: pack.dishes.length,
    alreadyPresentCount,
    pendingCount: pack.dishes.length - alreadyPresentCount,
  };
}

/**
 * Importa con un solo clic un pack preconfigurado de platos al recetario y a la
 * base de ingredientes del centro activo:
 * - Evita duplicar platos ya existentes por nombre normalizado.
 * - Reutiliza ingredientes ya existentes o crea automáticamente los nuevos
 *   asignándoles su Tipo de producto correspondiente.
 * - Mantiene la estructura exacta de Recipe (gramajes -> cálculo unificado +10%
 *   silencioso, coste medio, alérgenos presentes, elaboración y notas APPCC).
 */
export function importDishPackIntoCatalog(params: {
  pack: DishDatabasePack;
  existingRecipes: Recipe[];
  existingIngredients: Ingredient[];
}): DishPackImportResult {
  const { pack, existingRecipes, existingIngredients } = params;

  const existingRecipeNames = new Set(
    existingRecipes.map((r) => normalizeDishName(r.name))
  );
  const ingredientPool: Ingredient[] = existingIngredients.map((ing) => ({
    ...ing,
  }));

  const createdIngredients: Ingredient[] = [];
  const addedRecipes: Recipe[] = [];
  const skippedRecipeNames: string[] = [];
  const timestamp = Date.now();

  for (let dIdx = 0; dIdx < pack.dishes.length; dIdx++) {
    const dishSpec = pack.dishes[dIdx];
    const normDishName = normalizeDishName(dishSpec.name);

    if (existingRecipeNames.has(normDishName)) {
      skippedRecipeNames.push(dishSpec.name);
      continue;
    }

    const recipeLines: RecipeIngredientLine[] = [];

    for (let iIdx = 0; iIdx < dishSpec.ingredients.length; iIdx++) {
      const ingSpec = dishSpec.ingredients[iIdx];
      const matched = matchGeneratedIngredient(
        { name: ingSpec.name },
        ingredientPool
      );

      let resolvedIngredientId: string;

      if (matched) {
        resolvedIngredientId = matched.id;
      } else {
        const safeSlug = normalizeDishName(ingSpec.name)
          .replace(/\s+/g, '-')
          .slice(0, 24);
        const newIngredient: Ingredient = {
          id: `ing-pack-${timestamp}-${dIdx}-${iIdx}-${safeSlug || 'item'}`,
          name: ingSpec.name.trim(),
          supplier: ingSpec.supplier.trim() || 'Proveedor general',
          pricePerUnit: Number(Math.max(0, ingSpec.pricePerUnit).toFixed(2)),
          unit: ingSpec.unit === 'L' ? 'L' : 'kg',
          wastePercent: Math.min(95, Math.max(0, Math.round(ingSpec.wastePercent))),
          nutritionalGroup: ingSpec.nutritionalGroup,
          productType:
            ingSpec.productType ??
            inferProductType(ingSpec.name, ingSpec.nutritionalGroup),
          season: ingSpec.season,
          allergens: [...ingSpec.allergens],
          isLocal: Boolean(ingSpec.isLocal),
          isOrganic: Boolean(ingSpec.isOrganic),
          isEstimatedPrice: false,
        };

        ingredientPool.push(newIngredient);
        createdIngredients.push(newIngredient);
        resolvedIngredientId = newIngredient.id;
      }

      recipeLines.push({
        ingredientId: resolvedIngredientId,
        grams: {
          infantil: Math.max(1, Math.round(ingSpec.grams.infantil)),
          primaria1: Math.max(1, Math.round(ingSpec.grams.primaria1)),
          primaria2: Math.max(1, Math.round(ingSpec.grams.primaria2)),
        },
      });
    }

    const newRecipe: Recipe = {
      id: `rec-pack-${pack.id}-${dishSpec.key}-${timestamp}-${dIdx}`,
      name: dishSpec.name.trim(),
      course: dishSpec.course,
      mainGroup: dishSpec.mainGroup,
      technique: dishSpec.technique,
      ingredients: recipeLines,
      steps: dishSpec.steps,
      appccNotes: dishSpec.appccNotes,
    };

    addedRecipes.push(newRecipe);
    existingRecipeNames.add(normDishName);
  }

  return {
    nextRecipes: [...existingRecipes, ...addedRecipes],
    nextIngredients: ingredientPool,
    addedRecipes,
    skippedRecipeNames,
    createdIngredients,
  };
}
