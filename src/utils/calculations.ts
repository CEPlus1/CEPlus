import {
  AgeGrams,
  AllergenId,
  DAYS_OF_WEEK,
  DayMenu,
  DinersByAge,
  Ingredient,
  Recipe,
  SourcingStats,
  SupplierOrderGroup,
  SupplierOrderItem,
  WeekMenu,
} from '../types';

/**
 * Calcula el precio neto real por kg/L aplicando el porcentaje de merma.
 * Fórmula: precioBruto / (1 - merma / 100)
 */
export function calculateNetRealPrice(
  pricePerUnit: number,
  wastePercent: number
): number {
  const safePrice = Math.max(0, Number.isFinite(pricePerUnit) ? pricePerUnit : 0);
  const clampedWaste = Math.min(95, Math.max(0, Number.isFinite(wastePercent) ? wastePercent : 0));
  const yieldFactor = 1 - clampedWaste / 100;
  return safePrice / yieldFactor;
}

/**
 * Calcula el peso bruto necesario (en gramos o ml) para obtener un peso neto dado.
 * Fórmula: gramosNetos / (1 - merma / 100)
 */
export function calculateGrossGrams(
  netGrams: number,
  wastePercent: number
): number {
  const safeNet = Math.max(0, Number.isFinite(netGrams) ? netGrams : 0);
  const clampedWaste = Math.min(95, Math.max(0, Number.isFinite(wastePercent) ? wastePercent : 0));
  const yieldFactor = 1 - clampedWaste / 100;
  return safeNet / yieldFactor;
}

/**
 * Calcula el coste por ración (€) de un plato para cada uno de los 3 tramos de edad.
 */
export function calculateRecipeCostByAge(
  recipe: Recipe,
  ingredientsMap: Map<string, Ingredient>
): AgeGrams {
  let infantil = 0;
  let primaria1 = 0;
  let primaria2 = 0;

  for (const line of recipe.ingredients) {
    const ing = ingredientsMap.get(line.ingredientId);
    if (!ing) continue;
    const netPricePerKg = calculateNetRealPrice(ing.pricePerUnit, ing.wastePercent);
    infantil += (line.grams.infantil / 1000) * netPricePerKg;
    primaria1 += (line.grams.primaria1 / 1000) * netPricePerKg;
    primaria2 += (line.grams.primaria2 / 1000) * netPricePerKg;
  }

  return {
    infantil,
    primaria1,
    primaria2,
  };
}

export interface UnifiedIngredientLineMetric {
  ingredientId: string;
  ingredient?: Ingredient;
  unifiedNetGrams: number;
  unifiedGrossGrams: number;
  wastePercent: number;
  netPricePerUnit: number;
  costPerServing: number;
}

export interface UnifiedRecipeBreakdown {
  lines: UnifiedIngredientLineMetric[];
  totalNetGrams: number;
  totalGrossGrams: number;
  costPerServing: number;
  totalDiners: number;
  totalCostForDiners: number;
}

/**
 * Calcula internamente el gramaje unificado por ración a partir de la media de las
 * tres etapas escolares con un +10% de margen, redondeado a un número entero limpio.
 */
export function calculateUnifiedPortionGrams(grams: AgeGrams): number {
  const mean = (grams.infantil + grams.primaria1 + grams.primaria2) / 3;
  return Math.max(1, Math.round(mean * 1.1));
}

/**
 * Calcula el escandallo y coste medio unificado de un plato por ración.
 * Si hay comensales configurados, calcula el coste total para el total de comensales
 * y lo divide entre el total de comensales, manteniendo coherencia exacta con los costes por ingrediente.
 */
export function calculateUnifiedRecipeBreakdown(
  recipe: Recipe,
  ingredientsMap: Map<string, Ingredient>,
  diners?: DinersByAge
): UnifiedRecipeBreakdown {
  const lines: UnifiedIngredientLineMetric[] = [];
  let totalNetGrams = 0;
  let totalGrossGrams = 0;
  let sumLineCosts = 0;

  for (const line of recipe.ingredients) {
    const ing = ingredientsMap.get(line.ingredientId);
    const wastePercent = ing?.wastePercent ?? 0;
    const netPricePerUnit = ing
      ? calculateNetRealPrice(ing.pricePerUnit, ing.wastePercent)
      : 0;
    const unifiedNetGrams = calculateUnifiedPortionGrams(line.grams);
    const unifiedGrossGrams = Math.round(
      calculateGrossGrams(unifiedNetGrams, wastePercent)
    );
    const costPerServing = (unifiedNetGrams / 1000) * netPricePerUnit;

    totalNetGrams += unifiedNetGrams;
    totalGrossGrams += unifiedGrossGrams;
    sumLineCosts += costPerServing;

    lines.push({
      ingredientId: line.ingredientId,
      ingredient: ing,
      unifiedNetGrams,
      unifiedGrossGrams,
      wastePercent,
      netPricePerUnit,
      costPerServing,
    });
  }

  const totalDiners = diners
    ? Math.max(0, diners.infantil) +
      Math.max(0, diners.primaria1) +
      Math.max(0, diners.primaria2)
    : 0;
  const effectiveDiners = totalDiners > 0 ? totalDiners : 1;
  const totalCostForDiners = sumLineCosts * effectiveDiners;
  const costPerServing = totalCostForDiners / effectiveDiners;

  return {
    lines,
    totalNetGrams,
    totalGrossGrams,
    costPerServing,
    totalDiners,
    totalCostForDiners: totalDiners > 0 ? totalCostForDiners : sumLineCosts,
  };
}

/**
 * Suma automática y sin duplicados de todos los alérgenos presentes en los ingredientes del plato.
 */
export function getRecipeAllergens(
  recipe: Recipe,
  ingredientsMap: Map<string, Ingredient>
): AllergenId[] {
  const set = new Set<AllergenId>();
  for (const line of recipe.ingredients) {
    const ing = ingredientsMap.get(line.ingredientId);
    if (!ing) continue;
    for (const allergen of ing.allergens) {
      set.add(allergen);
    }
  }
  return Array.from(set);
}

/**
 * Calcula el coste de un menú diario por tramo y el coste medio ponderado (o media aritmética si no hay comensales).
 */
export function calculateDayMenuCost(
  dayMenu: DayMenu,
  recipesMap: Map<string, Recipe>,
  ingredientsMap: Map<string, Ingredient>,
  diners?: DinersByAge
): {
  infantil: number;
  primaria1: number;
  primaria2: number;
  average: number;
  hasAnyDish: boolean;
} {
  const ids = [
    dayMenu.primeroId,
    dayMenu.segundoId,
    dayMenu.guarnicionId,
    dayMenu.postreId,
  ].filter((id): id is string => Boolean(id));
  if (ids.length === 0) {
    return { infantil: 0, primaria1: 0, primaria2: 0, average: 0, hasAnyDish: false };
  }

  let infantil = 0;
  let primaria1 = 0;
  let primaria2 = 0;

  for (const id of ids) {
    const recipe = recipesMap.get(id);
    if (!recipe) continue;
    const costs = calculateRecipeCostByAge(recipe, ingredientsMap);
    infantil += costs.infantil;
    primaria1 += costs.primaria1;
    primaria2 += costs.primaria2;
  }

  let average = (infantil + primaria1 + primaria2) / 3;
  if (diners) {
    const totalDiners = diners.infantil + diners.primaria1 + diners.primaria2;
    if (totalDiners > 0) {
      average =
        (infantil * diners.infantil +
          primaria1 * diners.primaria1 +
          primaria2 * diners.primaria2) /
        totalDiners;
    }
  }

  return { infantil, primaria1, primaria2, average, hasAnyDish: true };
}

/**
 * Calcula el coste medio por menú/día de una semana (solo sobre días con al menos un plato).
 */
export function calculateWeekAverageCost(
  week: WeekMenu,
  recipesMap: Map<string, Recipe>,
  ingredientsMap: Map<string, Ingredient>,
  diners?: DinersByAge
): {
  dailyAverage: number;
  plannedDays: number;
  schoolDaysCount: number;
  holidayCount: number;
  byDay: Record<string, number>;
} {
  let sum = 0;
  let plannedDays = 0;
  let holidayCount = 0;
  const byDay: Record<string, number> = {};

  for (const { id } of DAYS_OF_WEEK) {
    if (week.holidayDays?.[id]) {
      holidayCount += 1;
      byDay[id] = 0;
      continue;
    }
    const res = calculateDayMenuCost(week.days[id], recipesMap, ingredientsMap, diners);
    byDay[id] = res.average;
    if (res.hasAnyDish) {
      sum += res.average;
      plannedDays += 1;
    }
  }

  return {
    dailyAverage: plannedDays > 0 ? sum / plannedDays : 0,
    plannedDays,
    schoolDaysCount: DAYS_OF_WEEK.length - holidayCount,
    holidayCount,
    byDay,
  };
}

/**
 * Explosión de ingredientes para una semana y distribución de comensales por tramo.
 * Devuelve los pedidos agrupados por proveedor con peso neto, peso bruto (merma incluida) y coste estimado.
 */
export function calculateProcurementExplosion(
  week: WeekMenu,
  recipes: Recipe[],
  ingredients: Ingredient[],
  diners: DinersByAge
): {
  groups: SupplierOrderGroup[];
  totalCost: number;
  totalGrossKg: number;
  totalItems: number;
} {
  const recipesMap = new Map(recipes.map((r) => [r.id, r]));
  const ingredientsMap = new Map(ingredients.map((i) => [i.id, i]));

  const netTotals = new Map<string, number>();

  for (const { id: dayId } of DAYS_OF_WEEK) {
    // Ignorar días festivos o no lectivos en el cálculo de pedidos
    if (week.holidayDays?.[dayId]) continue;
    const day = week.days[dayId];
    const dishIds = [
      day.primeroId,
      day.segundoId,
      day.guarnicionId,
      day.postreId,
    ].filter((x): x is string => Boolean(x));
    for (const dishId of dishIds) {
      const recipe = recipesMap.get(dishId);
      if (!recipe) continue;
      for (const line of recipe.ingredients) {
        const totalNetForDish =
          line.grams.infantil * Math.max(0, diners.infantil) +
          line.grams.primaria1 * Math.max(0, diners.primaria1) +
          line.grams.primaria2 * Math.max(0, diners.primaria2);

        if (totalNetForDish > 0) {
          netTotals.set(
            line.ingredientId,
            (netTotals.get(line.ingredientId) ?? 0) + totalNetForDish
          );
        }
      }
    }
  }

  const supplierMap = new Map<string, SupplierOrderItem[]>();
  let totalCost = 0;
  let totalGrossKg = 0;
  let totalItems = 0;

  for (const [ingredientId, totalNetGrams] of netTotals.entries()) {
    const ing = ingredientsMap.get(ingredientId);
    if (!ing) continue;

    const totalGrossGrams = calculateGrossGrams(totalNetGrams, ing.wastePercent);
    const totalGrossUnits = totalGrossGrams / 1000;
    const estimatedCost = totalGrossUnits * ing.pricePerUnit;

    const item: SupplierOrderItem = {
      ingredient: ing,
      totalNetGrams,
      totalGrossGrams,
      totalGrossUnits,
      estimatedCost,
    };

    const supplierName = ing.supplier.trim() || 'Sin proveedor asignado';
    const list = supplierMap.get(supplierName) ?? [];
    list.push(item);
    supplierMap.set(supplierName, list);

    totalCost += estimatedCost;
    totalGrossKg += totalGrossUnits;
    totalItems += 1;
  }

  const groups: SupplierOrderGroup[] = Array.from(supplierMap.entries())
    .map(([supplier, items]) => {
      const sorted = [...items].sort((a, b) =>
        a.ingredient.name.localeCompare(b.ingredient.name, 'es')
      );
      const subtotalCost = sorted.reduce((acc, it) => acc + it.estimatedCost, 0);
      return { supplier, items: sorted, subtotalCost };
    })
    .sort((a, b) => a.supplier.localeCompare(b.supplier, 'es'));

  return {
    groups,
    totalCost,
    totalGrossKg,
    totalItems,
  };
}

/**
 * Calcula las estadísticas reales de compra de producto local (Km 0) y producto ecológico
 * sobre los días lectivos planificados de una semana (excluyendo festivos).
 * Si no se indican comensales, usa 1 comensal por tramo de edad para ponderación equitativa.
 */
export function calculateWeekSourcingStats(
  week: WeekMenu,
  recipes: Recipe[],
  ingredients: Ingredient[],
  diners?: DinersByAge
): SourcingStats {
  const effectiveDiners: DinersByAge =
    diners && diners.infantil + diners.primaria1 + diners.primaria2 > 0
      ? diners
      : { infantil: 1, primaria1: 1, primaria2: 1 };

  const recipesMap = new Map(recipes.map((r) => [r.id, r]));
  const ingredientsMap = new Map(ingredients.map((i) => [i.id, i]));

  let totalCost = 0;
  let localCost = 0;
  let organicCost = 0;
  let totalGrossKg = 0;
  let localGrossKg = 0;
  let organicGrossKg = 0;
  let plannedDays = 0;

  for (const { id: dayId } of DAYS_OF_WEEK) {
    if (week.holidayDays?.[dayId]) continue;
    const day = week.days[dayId];
    const dishIds = [
      day.primeroId,
      day.segundoId,
      day.guarnicionId,
      day.postreId,
    ].filter((x): x is string => Boolean(x));
    if (dishIds.length === 0) continue;
    plannedDays += 1;

    for (const dishId of dishIds) {
      const recipe = recipesMap.get(dishId);
      if (!recipe) continue;
      for (const line of recipe.ingredients) {
        const ing = ingredientsMap.get(line.ingredientId);
        if (!ing) continue;

        const netGrams =
          line.grams.infantil * Math.max(0, effectiveDiners.infantil) +
          line.grams.primaria1 * Math.max(0, effectiveDiners.primaria1) +
          line.grams.primaria2 * Math.max(0, effectiveDiners.primaria2);

        if (netGrams <= 0) continue;

        const grossKg = calculateGrossGrams(netGrams, ing.wastePercent) / 1000;
        const cost = grossKg * ing.pricePerUnit;

        totalGrossKg += grossKg;
        totalCost += cost;

        if (ing.isLocal) {
          localGrossKg += grossKg;
          localCost += cost;
        }
        if (ing.isOrganic) {
          organicGrossKg += grossKg;
          organicCost += cost;
        }
      }
    }
  }

  return {
    totalCost,
    localCost,
    organicCost,
    localPercent: totalCost > 0 ? (localCost / totalCost) * 100 : 0,
    organicPercent: totalCost > 0 ? (organicCost / totalCost) * 100 : 0,
    totalGrossKg,
    localGrossKg,
    organicGrossKg,
    localWeightPercent: totalGrossKg > 0 ? (localGrossKg / totalGrossKg) * 100 : 0,
    organicWeightPercent: totalGrossKg > 0 ? (organicGrossKg / totalGrossKg) * 100 : 0,
    plannedDays,
  };
}

/**
 * Agrega las estadísticas de proximidad (Km 0) y producto ecológico a lo largo de múltiples semanas (ej. mes completo).
 */
export function calculateMonthSourcingStats(
  weeks: WeekMenu[],
  recipes: Recipe[],
  ingredients: Ingredient[],
  diners?: DinersByAge
): SourcingStats {
  let totalCost = 0;
  let localCost = 0;
  let organicCost = 0;
  let totalGrossKg = 0;
  let localGrossKg = 0;
  let organicGrossKg = 0;
  let plannedDays = 0;

  for (const week of weeks) {
    const stats = calculateWeekSourcingStats(week, recipes, ingredients, diners);
    totalCost += stats.totalCost;
    localCost += stats.localCost;
    organicCost += stats.organicCost;
    totalGrossKg += stats.totalGrossKg;
    localGrossKg += stats.localGrossKg;
    organicGrossKg += stats.organicGrossKg;
    plannedDays += stats.plannedDays;
  }

  return {
    totalCost,
    localCost,
    organicCost,
    localPercent: totalCost > 0 ? (localCost / totalCost) * 100 : 0,
    organicPercent: totalCost > 0 ? (organicCost / totalCost) * 100 : 0,
    totalGrossKg,
    localGrossKg,
    organicGrossKg,
    localWeightPercent: totalGrossKg > 0 ? (localGrossKg / totalGrossKg) * 100 : 0,
    organicWeightPercent: totalGrossKg > 0 ? (organicGrossKg / totalGrossKg) * 100 : 0,
    plannedDays,
  };
}

export function formatEuro(value: number): string {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatNumber(value: number, decimals = 2): string {
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(value) ? value : 0);
}

/**
 * Genera un archivo CSV con el resumen de pedidos por proveedor para exportar a hoja de cálculo.
 */
export function buildProcurementCsv(
  schoolName: string,
  weekLabel: string,
  diners: DinersByAge,
  groups: SupplierOrderGroup[],
  totalCost: number
): string {
  const escapeCsv = (val: string | number) => {
    const str = String(val);
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [
    `CEPlus — Comedores Escolares Plus`,
    `Centro Escolar;${escapeCsv(schoolName)}`,
    `Pedido Semanal;${escapeCsv(weekLabel)}`,
    `Comensales;Infantil: ${diners.infantil} | Primaria 1: ${diners.primaria1} | Primaria 2: ${diners.primaria2}`,
    '',
    'Proveedor;Ingrediente;Grupo Nutricional;Peso Neto (kg/L);Merma (%);Peso Bruto a Pedir (kg/L);Unidad;Precio Bruto (€);Coste Estimado (€)',
  ];

  for (const group of groups) {
    for (const item of group.items) {
      lines.push(
        [
          escapeCsv(group.supplier),
          escapeCsv(item.ingredient.name),
          escapeCsv(item.ingredient.nutritionalGroup),
          formatNumber(item.totalNetGrams / 1000, 2),
          formatNumber(item.ingredient.wastePercent, 0),
          formatNumber(item.totalGrossUnits, 2),
          item.ingredient.unit,
          formatNumber(item.ingredient.pricePerUnit, 2),
          formatNumber(item.estimatedCost, 2),
        ].join(';')
      );
    }
  }

  lines.push('');
  lines.push(`TOTAL PEDIDO ESTIMADO;;;;;;;;${formatNumber(totalCost, 2)}`);
  return '\uFEFF' + lines.join('\n');
}
