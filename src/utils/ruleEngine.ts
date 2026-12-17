import {
  CourseType,
  DAYS_OF_WEEK,
  DayMenu,
  DayOfWeek,
  DinersByAge,
  HolidayEntry,
  Ingredient,
  NutritionalGroup,
  Recipe,
  RegulatoryRule,
  RuleEvaluation,
  SourcingStats,
  WeekMenu,
} from '../types';
import {
  calculateWeekAverageCost,
  calculateWeekSourcingStats,
  formatEuro,
  formatNumber,
} from './calculations';

export interface IncompleteDayAlert {
  day: DayOfWeek;
  missingCourses: CourseType[];
}

const DAY_LABELS: Record<DayOfWeek, string> = {
  lunes: 'Lunes',
  martes: 'Martes',
  miercoles: 'Miércoles',
  jueves: 'Jueves',
  viernes: 'Viernes',
};

function getDayRecipes(
  dayMenu: DayMenu,
  recipesMap: Map<string, Recipe>
): { primero?: Recipe; segundo?: Recipe; postre?: Recipe } {
  return {
    primero: dayMenu.primeroId ? recipesMap.get(dayMenu.primeroId) : undefined,
    segundo: dayMenu.segundoId ? recipesMap.get(dayMenu.segundoId) : undefined,
    postre: dayMenu.postreId ? recipesMap.get(dayMenu.postreId) : undefined,
  };
}

/**
 * Escala mínimos semanales cuando una semana tiene menos de 5 días lectivos
 * (por festivos o días de libre disposición) para evitar falsos incumplimientos.
 */
function scaleMinForSchoolDays(
  baseMin: number | undefined,
  schoolDaysCount: number
): number | undefined {
  if (baseMin === undefined) return undefined;
  if (baseMin <= 0) return 0;
  if (schoolDaysCount <= 0) return 0;
  if (schoolDaysCount >= 5) return baseMin;
  return Math.min(schoolDaysCount, Math.max(1, Math.floor((baseMin * schoolDaysCount) / 5)));
}

/**
 * Evalúa todas las reglas normativas frente a una semana de lunes a viernes,
 * excluyendo días festivos/no lectivos y ajustando métricas y objetivos a los
 * días lectivos reales.
 */
export function validateWeekMenu(
  week: WeekMenu,
  recipes: Recipe[],
  ingredients: Ingredient[],
  rules: RegulatoryRule[],
  diners?: DinersByAge
): {
  evaluations: RuleEvaluation[];
  passedCount: number;
  failedCount: number;
  isFullyCompliant: boolean;
  dailyAverageCost: number;
  plannedDays: number;
  schoolDaysCount: number;
  holidayCount: number;
  costByDay: Record<string, number>;
  sourcingStats: SourcingStats;
  incompleteDays: IncompleteDayAlert[];
} {
  const recipesMap = new Map(recipes.map((r) => [r.id, r]));
  const ingredientsMap = new Map(ingredients.map((i) => [i.id, i]));

  const holidayMap = week.holidayDays ?? {};
  const activeDayIds: DayOfWeek[] = DAYS_OF_WEEK.map((d) => d.id).filter(
    (id) => !holidayMap[id]
  );
  const schoolDaysCount = activeDayIds.length;
  const holidayCount = DAYS_OF_WEEK.length - schoolDaysCount;

  const costStats = calculateWeekAverageCost(
    week,
    recipesMap,
    ingredientsMap,
    diners
  );

  const sourcingStats = calculateWeekSourcingStats(
    week,
    recipes,
    ingredients,
    diners
  );

  const evaluations: RuleEvaluation[] = rules.map((rule) => {
    if (!rule.enabled) {
      return {
        rule,
        status: 'disabled',
        actualLabel: 'Desactivada',
        targetLabel: '—',
        message: 'Regla desactivada temporalmente.',
        failingDays: [],
      };
    }

    if (schoolDaysCount === 0) {
      return {
        rule,
        status: 'pass',
        actualLabel: '0 días lectivos',
        targetLabel: 'Sin servicio',
        message: 'Toda la semana está marcada como festiva o no lectiva.',
        failingDays: [],
      };
    }

    // Factor de escala si una regla está configurada como mensual pero se inspecciona una semana
    const isMonthlyRule = rule.period === 'mensual';
    const rawMinVal =
      rule.min !== undefined
        ? isMonthlyRule
          ? Math.ceil(rule.min / 4)
          : rule.min
        : undefined;
    const minVal = scaleMinForSchoolDays(rawMinVal, schoolDaysCount);
    const maxVal =
      rule.max !== undefined
        ? isMonthlyRule
          ? Math.ceil(rule.max / 4)
          : rule.max
        : undefined;

    switch (rule.kind) {
      case 'group_frequency': {
        const targets = rule.targetGroups ?? [];
        const matchedDays: DayOfWeek[] = [];
        for (const id of activeDayIds) {
          const { primero, segundo } = getDayRecipes(week.days[id], recipesMap);
          const dayHasGroup =
            (primero && targets.includes(primero.mainGroup)) ||
            (segundo && targets.includes(segundo.mainGroup));
          if (dayHasGroup) matchedDays.push(id);
        }
        const count = matchedDays.length;
        const failsMin = minVal !== undefined && count < minVal;
        const failsMax = maxVal !== undefined && count > maxVal;
        const pass = !failsMin && !failsMax;

        const targetLabel = formatRange(minVal, maxVal, 'veces/sem');
        let message = `Cumple: ${count} veces en ${schoolDaysCount} días lectivos.`;
        let failingDays: DayOfWeek[] = [];

        if (failsMin) {
          const missingDays = activeDayIds.filter((d) => !matchedDays.includes(d));
          failingDays = missingDays;
          message = `Solo hay ${count} de mínimo ${minVal}. Añade ${targets.join(' / ')} en algún día lectivo libre (${missingDays
            .slice(0, 2)
            .map((d) => DAY_LABELS[d])
            .join(', ')}).`;
        } else if (failsMax) {
          failingDays = matchedDays.slice(maxVal);
          message = `Excede el máximo (${count}/${maxVal}). Sustituye en ${failingDays
            .map((d) => DAY_LABELS[d])
            .join(', ')}.`;
        }

        return {
          rule,
          status: pass ? 'pass' : 'fail',
          actualLabel: `${count} veces`,
          targetLabel,
          message,
          failingDays,
        };
      }

      case 'fish_frequency': {
        const targets = rule.targetGroups ?? ['Pescado azul', 'Pescado blanco'];
        const subGroup = rule.requiredSubGroup ?? 'Pescado azul';
        const minSub =
          schoolDaysCount <= 1 ? 0 : Math.min(rule.minSubGroupCount ?? 1, minVal ?? 1);

        const fishDays: DayOfWeek[] = [];
        const blueFishDays: DayOfWeek[] = [];

        for (const id of activeDayIds) {
          const { primero, segundo } = getDayRecipes(week.days[id], recipesMap);
          const dishes = [primero, segundo].filter((d): d is Recipe => Boolean(d));
          if (dishes.some((d) => targets.includes(d.mainGroup))) {
            fishDays.push(id);
          }
          if (dishes.some((d) => d.mainGroup === subGroup)) {
            blueFishDays.push(id);
          }
        }

        const totalFish = fishDays.length;
        const totalBlue = blueFishDays.length;
        const failsMin = minVal !== undefined && totalFish < minVal;
        const failsMax = maxVal !== undefined && totalFish > maxVal;
        const failsSub = totalBlue < minSub;
        const pass = !failsMin && !failsMax && !failsSub;

        const targetLabel =
          minSub > 0
            ? `Mín. ${minVal ?? 2} (${minSub} azul)`
            : `Mín. ${minVal ?? 1}`;
        let message = `Cumple: ${totalFish} pescados (${totalBlue} azul).`;
        let failingDays: DayOfWeek[] = [];

        if (failsMin || failsSub) {
          const nonFishDays = activeDayIds.filter((d) => !fishDays.includes(d));
          failingDays = nonFishDays.length > 0 ? nonFishDays : fishDays;
          if (failsMin && failsSub) {
            message = `Faltan raciones de pescado (${totalFish}/${minVal}) y al menos ${minSub} de ${subGroup.toLowerCase()}. Ajusta ${nonFishDays
              .slice(0, 2)
              .map((d) => DAY_LABELS[d])
              .join(' o ')}.`;
          } else if (failsSub) {
            message = `Hay ${totalFish} pescados pero ninguno es ${subGroup.toLowerCase()}. Cambia un segundo por salmón o caballa (${fishDays
              .map((d) => DAY_LABELS[d])
              .join(', ')}).`;
            failingDays = fishDays;
          } else {
            message = `Solo ${totalFish} de mínimo ${minVal} raciones de pescado. Añade pescado en ${nonFishDays
              .slice(0, 2)
              .map((d) => DAY_LABELS[d])
              .join(' o ')}.`;
          }
        } else if (failsMax) {
          failingDays = fishDays.slice(maxVal);
          message = `Excede máximo de pescado (${totalFish}/${maxVal}). Sustituye en ${failingDays
            .map((d) => DAY_LABELS[d])
            .join(', ')}.`;
        }

        return {
          rule,
          status: pass ? 'pass' : 'fail',
          actualLabel: `${totalFish} (${totalBlue} azul)`,
          targetLabel,
          message,
          failingDays,
        };
      }

      case 'technique_frequency': {
        const tech = rule.targetTechnique ?? 'Fritura';
        const matchedDays: DayOfWeek[] = [];

        for (const id of activeDayIds) {
          const { primero, segundo, postre } = getDayRecipes(week.days[id], recipesMap);
          const dishes = [primero, segundo, postre].filter((d): d is Recipe =>
            Boolean(d)
          );
          if (dishes.some((d) => d.technique === tech)) {
            matchedDays.push(id);
          }
        }

        const count = matchedDays.length;
        const failsMax = maxVal !== undefined && count > maxVal;
        const failsMin = minVal !== undefined && count < minVal;
        const pass = !failsMax && !failsMin;

        const targetLabel = formatRange(minVal, maxVal, maxVal === 1 ? 'vez/sem' : 'veces/sem');
        let failingDays: DayOfWeek[] = [];
        const techPlural =
          tech.toLowerCase() === 'fritura'
            ? count === 1
              ? 'fritura'
              : 'frituras'
            : `${tech.toLowerCase()}`;
        let message = `Cumple: ${count} ${techPlural} esta semana.`;

        if (failsMax) {
          failingDays = matchedDays;
          message = `Demasiadas frituras (${count}, máx. ${maxVal}). Cambia la técnica en ${matchedDays
            .map((d) => DAY_LABELS[d])
            .join(', ')}.`;
        } else if (failsMin) {
          message = `Por debajo del mínimo (${count}/${minVal}) para técnica ${tech}.`;
        }

        return {
          rule,
          status: pass ? 'pass' : 'fail',
          actualLabel: `${count} veces`,
          targetLabel,
          message,
          failingDays,
        };
      }

      case 'dessert_group_frequency': {
        const targets = rule.targetGroups ?? ['Fruta'];
        const matchedDays: DayOfWeek[] = [];
        const nonMatchedDays: DayOfWeek[] = [];

        for (const id of activeDayIds) {
          const { postre } = getDayRecipes(week.days[id], recipesMap);
          if (postre && targets.includes(postre.mainGroup)) {
            matchedDays.push(id);
          } else {
            nonMatchedDays.push(id);
          }
        }

        const effectiveMax =
          maxVal !== undefined ? Math.min(maxVal, schoolDaysCount) : undefined;
        const count = matchedDays.length;
        const failsMin = minVal !== undefined && count < minVal;
        const failsMax = effectiveMax !== undefined && count > effectiveMax;
        const pass = !failsMin && !failsMax;

        const targetLabel = formatRange(minVal, effectiveMax, 'veces/sem');
        let message = `Cumple: ${count} de ${schoolDaysCount} días lectivos con fruta fresca de postre.`;
        let failingDays: DayOfWeek[] = [];

        if (failsMin) {
          failingDays = nonMatchedDays;
          message = `Solo ${count} de mínimo ${minVal} días con fruta fresca. Cambia el postre en ${nonMatchedDays
            .map((d) => DAY_LABELS[d])
            .join(', ')}.`;
        } else if (failsMax) {
          failingDays = matchedDays.slice(effectiveMax);
          message = `Excede máximo (${count}/${effectiveMax}) en ${failingDays
            .map((d) => DAY_LABELS[d])
            .join(', ')}.`;
        }

        return {
          rule,
          status: pass ? 'pass' : 'fail',
          actualLabel: `${count} / ${schoolDaysCount} días`,
          targetLabel,
          message,
          failingDays,
        };
      }

      case 'no_consecutive_group': {
        const conflicts: { day: DayOfWeek; prevDay: DayOfWeek; group: NutritionalGroup }[] = [];
        const failingDaySet = new Set<DayOfWeek>();

        for (let i = 1; i < DAYS_OF_WEEK.length; i++) {
          const prevDayId = DAYS_OF_WEEK[i - 1].id;
          const currDayId = DAYS_OF_WEEK[i].id;

          // Si alguno de los dos días es festivo, no son días consecutivos de servicio
          if (holidayMap[prevDayId] || holidayMap[currDayId]) continue;

          const prev = getDayRecipes(week.days[prevDayId], recipesMap);
          const curr = getDayRecipes(week.days[currDayId], recipesMap);

          if (prev.primero && curr.primero && prev.primero.mainGroup === curr.primero.mainGroup) {
            conflicts.push({
              day: currDayId,
              prevDay: prevDayId,
              group: curr.primero.mainGroup,
            });
            failingDaySet.add(prevDayId);
            failingDaySet.add(currDayId);
          }
          if (prev.segundo && curr.segundo && prev.segundo.mainGroup === curr.segundo.mainGroup) {
            conflicts.push({
              day: currDayId,
              prevDay: prevDayId,
              group: curr.segundo.mainGroup,
            });
            failingDaySet.add(prevDayId);
            failingDaySet.add(currDayId);
          }
        }

        const pass = conflicts.length === 0;
        const failingDays = Array.from(failingDaySet);
        const message = pass
          ? 'Sin repeticiones de grupo principal en días lectivos seguidos.'
          : conflicts
              .map(
                (c) =>
                  `${c.group} repetido en ${DAY_LABELS[c.prevDay]} y ${DAY_LABELS[c.day]}`
              )
              .join(' · ');

        return {
          rule,
          status: pass ? 'pass' : 'fail',
          actualLabel: pass ? '0 repeticiones' : `${conflicts.length} conflicto(s)`,
          targetLabel: '0 seguidos',
          message,
          failingDays,
        };
      }

      case 'max_average_cost': {
        const maxEuro = rule.maxCostEuro ?? 2.5;
        const avg = costStats.dailyAverage;
        const pass = costStats.plannedDays === 0 ? true : avg <= maxEuro + 0.0001;

        const expensiveDays = activeDayIds.filter(
          (d) => (costStats.byDay[d] ?? 0) > maxEuro
        );

        const message =
          costStats.plannedDays === 0
            ? 'Sin platos asignados aún en esta semana.'
            : pass
              ? `Coste medio diario ${formatEuro(avg)} (${costStats.plannedDays} día${costStats.plannedDays === 1 ? '' : 's'} lectivo${costStats.plannedDays === 1 ? '' : 's'}) dentro del límite (${formatEuro(maxEuro)}).`
              : `Coste medio ${formatEuro(avg)} supera el tope de ${formatEuro(maxEuro)}. Revisa ${
                  expensiveDays.length > 0
                    ? expensiveDays.map((d) => DAY_LABELS[d]).join(', ')
                    : 'los platos más costosos'
                }.`;

        return {
          rule,
          status: pass ? 'pass' : 'fail',
          actualLabel: formatEuro(avg),
          targetLabel: `<= ${formatEuro(maxEuro)}`,
          message,
          failingDays: pass ? [] : expensiveDays,
        };
      }

      case 'sourcing_percentage': {
        const metric = rule.sourcingMetric ?? 'local';
        const targetPercent = Math.min(100, Math.max(1, rule.minPercent ?? 45));
        const actualPercent =
          metric === 'organic'
            ? sourcingStats.organicPercent
            : sourcingStats.localPercent;
        const metricLabel =
          metric === 'organic'
            ? 'producto ecológico'
            : 'producto local / Km 0';

        if (sourcingStats.plannedDays === 0) {
          return {
            rule,
            status: 'pass',
            actualLabel: '0,0%',
            targetLabel: `>= ${targetPercent}%`,
            message: 'Sin platos asignados aún en esta semana.',
            failingDays: [],
            progressPercent: 0,
            targetPercent,
          };
        }

        const pass = actualPercent + 0.05 >= targetPercent;
        const deficit = Math.max(0, targetPercent - actualPercent);

        const message = pass
          ? `Cumple: ${formatNumber(actualPercent, 1)}% de compra en ${metricLabel} (objetivo >= ${targetPercent}%).`
          : `Alcanza ${formatNumber(actualPercent, 1)}% en ${metricLabel}; faltan ${formatNumber(deficit, 1)} puntos porcentuales para el mínimo del ${targetPercent}%. Prioriza ingredientes etiquetados como ${metric === 'organic' ? 'Ecológico' : 'Local / Km 0'}.`;

        return {
          rule,
          status: pass ? 'pass' : 'fail',
          actualLabel: `${formatNumber(actualPercent, 1)}%`,
          targetLabel: `>= ${targetPercent}%`,
          message,
          failingDays: [],
          progressPercent: actualPercent,
          targetPercent,
        };
      }

      case 'hygiene_guideline': {
        return {
          rule,
          status: 'pass',
          actualLabel: 'Directriz activa',
          targetLabel: 'APPCC / Higiene',
          message:
            rule.guidelineNotes?.trim() ||
            rule.description ||
            'Directriz higiénico-sanitaria vigente para el centro.',
          failingDays: [],
        };
      }
    }
  });

  const active = evaluations.filter((e) => e.status !== 'disabled');
  const passedCount = active.filter((e) => e.status === 'pass').length;
  const failedCount = active.filter((e) => e.status === 'fail').length;

  // Detectar días lectivos con huecos pendientes (falta Primero, Segundo o Postre)
  // cuando la semana ya tiene algún plato planificado.
  const incompleteDays: IncompleteDayAlert[] = [];
  if (costStats.plannedDays > 0) {
    for (const id of activeDayIds) {
      const { primero, segundo, postre } = getDayRecipes(week.days[id], recipesMap);
      const missingCourses: CourseType[] = [];
      if (!primero) missingCourses.push('Primero');
      if (!segundo) missingCourses.push('Segundo');
      if (!postre) missingCourses.push('Postre');
      if (missingCourses.length > 0) {
        incompleteDays.push({ day: id, missingCourses });
      }
    }
  }

  return {
    evaluations,
    passedCount,
    failedCount,
    isFullyCompliant:
      schoolDaysCount === 0
        ? true
        : failedCount === 0 &&
          costStats.plannedDays === schoolDaysCount &&
          incompleteDays.length === 0,
    dailyAverageCost: costStats.dailyAverage,
    plannedDays: costStats.plannedDays,
    schoolDaysCount,
    holidayCount,
    costByDay: costStats.byDay,
    sourcingStats,
    incompleteDays,
  };
}

function formatRange(min?: number, max?: number, suffix = ''): string {
  if (min !== undefined && max !== undefined) {
    if (min === 0) return `Máx. ${max} ${suffix}`.trim();
    if (min === max) return `${min} ${suffix}`.trim();
    return `${min}–${max} ${suffix}`.trim();
  }
  if (min !== undefined) return `Mín. ${min} ${suffix}`.trim();
  if (max !== undefined) return `Máx. ${max} ${suffix}`.trim();
  return '—';
}

export interface MenuGenerationHistoryOptions {
  /** Historial completo de menús planificados por fecha ISO (YYYY-MM-DD) */
  menusByDate: Record<string, DayMenu>;
  /** Lunes (YYYY-MM-DD) de la semana que se va a generar */
  targetMondayKey: string;
  /** Festivos resueltos por fecha ISO (para ignorar posibles platos huérfanos en festivos) */
  holidaysByDate?: Record<string, HolidayEntry>;
}

export interface RecipeHistoryAnalysis {
  /** Última fecha ISO en la que se sirvió cada receta estrictamente antes de la semana objetivo */
  lastServedDateByRecipeId: Map<string, string>;
  /** Días naturales transcurridos desde el último servicio hasta el lunes objetivo (Infinity si nunca) */
  daysSinceLastServedByRecipeId: Map<string, number>;
  /** Recetas servidas en las últimas 6 semanas (42 días naturales antes del lunes objetivo) */
  servedInLast6Weeks: Set<string>;
  /** Recetas servidas en las últimas 3 semanas (21 días naturales / 15 días lectivos antes del lunes objetivo) */
  servedInLast3Weeks: Set<string>;
  /** Platos servidos en el último día lectivo inmediatamente anterior al lunes objetivo (para evitar días consecutivos) */
  previousServiceDay: {
    dateKey: string | null;
    primeroId: string | null;
    segundoId: string | null;
    postreId: string | null;
  };
  /** Número de días con historial analizados dentro de la ventana de 6 semanas */
  analyzedDaysIn6Weeks: number;
}

export interface GenerateViableWeekAntiRepetitionMeta {
  /** 1 = Sin repetir en 6 semanas, 2 = Sin repetir en 3 semanas, 3 = Respaldo priorizando más antiguo */
  achievedPriority: 1 | 2 | 3;
  /** Número de primeros y segundos repetidos respecto a las últimas 6 semanas (42 días) */
  repeatedWithin6WeeksCount: number;
  /** Número de primeros y segundos repetidos respecto a las últimas 3 semanas (21 días) */
  repeatedWithin3WeeksCount: number;
  /** Si el centro tenía historial previo dentro de las últimas 6 semanas */
  hadRecentHistory: boolean;
}

const SIX_WEEKS_DAYS = 42;
const THREE_WEEKS_DAYS = 21;
const MS_PER_DAY = 86_400_000;

function parseIsoDateToUtcMs(dateKey: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

/**
 * Analiza el historial de menús planificados estrictamente anteriores al lunes objetivo,
 * identificando ventanas de 6 semanas (42 días) y 3 semanas (21 días / 15 días lectivos),
 * última fecha de servicio de cada plato y el último día lectivo inmediatamente anterior.
 */
export function analyzeRecentMenuHistory(
  history?: MenuGenerationHistoryOptions
): RecipeHistoryAnalysis {
  const lastServedDateByRecipeId = new Map<string, string>();
  const daysSinceLastServedByRecipeId = new Map<string, number>();
  const servedInLast6Weeks = new Set<string>();
  const servedInLast3Weeks = new Set<string>();
  let analyzedDaysIn6Weeks = 0;

  let prevServiceDateKey: string | null = null;
  let prevServiceDaysAgo = Infinity;
  let prevServiceMenu: DayMenu | null = null;

  if (!history || !history.menusByDate || !history.targetMondayKey) {
    return {
      lastServedDateByRecipeId,
      daysSinceLastServedByRecipeId,
      servedInLast6Weeks,
      servedInLast3Weeks,
      previousServiceDay: {
        dateKey: null,
        primeroId: null,
        segundoId: null,
        postreId: null,
      },
      analyzedDaysIn6Weeks,
    };
  }

  const targetUtc = parseIsoDateToUtcMs(history.targetMondayKey);
  if (targetUtc === null) {
    return {
      lastServedDateByRecipeId,
      daysSinceLastServedByRecipeId,
      servedInLast6Weeks,
      servedInLast3Weeks,
      previousServiceDay: {
        dateKey: null,
        primeroId: null,
        segundoId: null,
        postreId: null,
      },
      analyzedDaysIn6Weeks,
    };
  }

  const holidays = history.holidaysByDate ?? {};
  const sortedEntries = Object.entries(history.menusByDate)
    .filter(([dateKey, dayMenu]) => {
      if (!dayMenu || holidays[dateKey]) return false;
      const hasAny = Boolean(
        dayMenu.primeroId || dayMenu.segundoId || dayMenu.postreId
      );
      if (!hasAny) return false;
      const utc = parseIsoDateToUtcMs(dateKey);
      return utc !== null && utc < targetUtc;
    })
    .sort(([a], [b]) => a.localeCompare(b));

  for (const [dateKey, dayMenu] of sortedEntries) {
    const entryUtc = parseIsoDateToUtcMs(dateKey)!;
    const daysAgo = Math.round((targetUtc - entryUtc) / MS_PER_DAY);
    if (daysAgo <= 0) continue;

    if (daysAgo <= SIX_WEEKS_DAYS) {
      analyzedDaysIn6Weeks++;
    }

    // Último día lectivo inmediatamente anterior (viernes = 3 días, o jueves = 4 si viernes festivo)
    if (daysAgo <= 4 && daysAgo < prevServiceDaysAgo) {
      prevServiceDaysAgo = daysAgo;
      prevServiceDateKey = dateKey;
      prevServiceMenu = dayMenu;
    }

    const recipeIds = [dayMenu.primeroId, dayMenu.segundoId, dayMenu.postreId].filter(
      (id): id is string => Boolean(id)
    );
    for (const id of recipeIds) {
      const existingDate = lastServedDateByRecipeId.get(id);
      if (!existingDate || dateKey > existingDate) {
        lastServedDateByRecipeId.set(id, dateKey);
        daysSinceLastServedByRecipeId.set(id, daysAgo);
      }
      if (daysAgo <= SIX_WEEKS_DAYS) {
        servedInLast6Weeks.add(id);
      }
      if (daysAgo <= THREE_WEEKS_DAYS) {
        servedInLast3Weeks.add(id);
      }
    }
  }

  return {
    lastServedDateByRecipeId,
    daysSinceLastServedByRecipeId,
    servedInLast6Weeks,
    servedInLast3Weeks,
    previousServiceDay: {
      dateKey: prevServiceDateKey,
      primeroId: prevServiceMenu?.primeroId ?? null,
      segundoId: prevServiceMenu?.segundoId ?? null,
      postreId: prevServiceMenu?.postreId ?? null,
    },
    analyzedDaysIn6Weeks,
  };
}

function getRecipeDaysAgo(recipeId: string, history: RecipeHistoryAnalysis): number {
  return history.daysSinceLastServedByRecipeId.get(recipeId) ?? Infinity;
}

/**
 * Clasifica un plato (primero o segundo) en la cascada anti-repetición:
 * 1 = No servido en las últimas 6 semanas (> 42 días o nunca)
 * 2 = No servido en las últimas 3 semanas (22–42 días)
 * 3 = Servido en las últimas 3 semanas (1–21 días)
 */
function getMainDishPriorityTier(
  recipeId: string,
  history: RecipeHistoryAnalysis
): 1 | 2 | 3 {
  if (!history.servedInLast6Weeks.has(recipeId)) return 1;
  if (!history.servedInLast3Weeks.has(recipeId)) return 2;
  return 3;
}

/**
 * Generador automático de combinación semanal viable que cumple el Motor Normativo,
 * respetando días festivos/no lectivos y aplicando prioridad anti-repetición en cascada
 * (6 semanas -> 3 semanas -> plato con última fecha más antigua) junto a rotación natural de postres.
 */
export function generateViableWeekMenu(
  weekIndex: number,
  weekLabel: string,
  recipes: Recipe[],
  ingredients: Ingredient[],
  rules: RegulatoryRule[],
  diners?: DinersByAge,
  seedOffset = 0,
  holidayDays?: Partial<Record<DayOfWeek, HolidayEntry>>,
  historyOptions?: MenuGenerationHistoryOptions
): {
  week: WeekMenu;
  compliant: boolean;
  antiRepetition?: GenerateViableWeekAntiRepetitionMeta;
} {
  const primeros = recipes.filter((r) => r.course === 'Primero');
  const segundos = recipes.filter((r) => r.course === 'Segundo');
  const postres = recipes.filter((r) => r.course === 'Postre');
  const holidays = holidayDays ?? {};
  const history = analyzeRecentMenuHistory(historyOptions);

  const applyHolidays = (days: Record<DayOfWeek, DayMenu>): Record<DayOfWeek, DayMenu> => {
    const out = { ...days };
    for (const { id } of DAYS_OF_WEEK) {
      if (holidays[id]) {
        out[id] = { primeroId: null, segundoId: null, postreId: null };
      }
    }
    return out;
  };

  const rotate = <T,>(arr: T[], offset: number): T[] => {
    if (arr.length === 0) return [];
    const shift = ((offset % arr.length) + arr.length) % arr.length;
    return [...arr.slice(shift), ...arr.slice(0, shift)];
  };

  if (primeros.length === 0 || segundos.length === 0 || postres.length === 0) {
    return {
      week: {
        weekIndex,
        label: weekLabel,
        holidayDays: holidays,
        days: applyHolidays({
          lunes: {
            primeroId: primeros[0]?.id ?? null,
            segundoId: segundos[0]?.id ?? null,
            postreId: postres[0]?.id ?? null,
          },
          martes: {
            primeroId: primeros[0]?.id ?? null,
            segundoId: segundos[0]?.id ?? null,
            postreId: postres[0]?.id ?? null,
          },
          miercoles: {
            primeroId: primeros[0]?.id ?? null,
            segundoId: segundos[0]?.id ?? null,
            postreId: postres[0]?.id ?? null,
          },
          jueves: {
            primeroId: primeros[0]?.id ?? null,
            segundoId: segundos[0]?.id ?? null,
            postreId: postres[0]?.id ?? null,
          },
          viernes: {
            primeroId: primeros[0]?.id ?? null,
            segundoId: segundos[0]?.id ?? null,
            postreId: postres[0]?.id ?? null,
          },
        }),
      },
      compliant: false,
    };
  }

  // Precalcular métricas de coste y origen/sostenibilidad por receta para desempates en presupuestos y pliegos Km0/Eco
  const ingredientsMap = new Map(ingredients.map((i) => [i.id, i]));
  const recipeUnitCostMap = new Map<string, number>();
  const recipeSourcingScoreMap = new Map<string, number>();

  for (const r of recipes) {
    let cost = 0;
    let totalWeight = 0;
    let localEcoWeight = 0;
    for (const line of r.ingredients) {
      const ing = ingredientsMap.get(line.ingredientId);
      if (!ing) continue;
      const avgGrams =
        (line.grams.infantil + line.grams.primaria1 + line.grams.primaria2) / 3;
      const wasteFactor = 1 - Math.min(0.95, Math.max(0, ing.wastePercent / 100));
      const grossKg = (avgGrams / 1000) / Math.max(0.05, wasteFactor);
      cost += grossKg * ing.pricePerUnit;
      totalWeight += grossKg;
      if (ing.isLocal || ing.isOrganic) {
        localEcoWeight += grossKg * ((ing.isLocal ? 1 : 0) + (ing.isOrganic ? 1 : 0));
      }
    }
    recipeUnitCostMap.set(r.id, cost);
    recipeSourcingScoreMap.set(
      r.id,
      totalWeight > 0 ? localEcoWeight / totalWeight : 0
    );
  }

  type SecondaryOrdering = 'recency' | 'cost' | 'sourcing';

  /**
   * Ordena un grupo de primeros/segundos respetando estrictamente la cascada:
   * Tier 1 (> 6 sem / nunca) -> Tier 2 (3–6 sem, más antiguo primero) -> Tier 3 (< 3 sem, más antiguo primero).
   * Los empates exactos (p. ej. varios platos nunca servidos) rotan con `seed` para ofrecer variedad al regenerar.
   */
  const orderMainPool = (
    pool: Recipe[],
    seed: number,
    secondary: SecondaryOrdering = 'recency'
  ): Recipe[] => {
    if (pool.length <= 1) return [...pool];

    const tier1Never: Recipe[] = [];
    const tier1Aged: Recipe[] = [];
    const tier2: Recipe[] = [];
    const tier3: Recipe[] = [];

    for (const r of pool) {
      const tier = getMainDishPriorityTier(r.id, history);
      const daysAgo = getRecipeDaysAgo(r.id, history);
      if (tier === 1) {
        if (!Number.isFinite(daysAgo)) {
          tier1Never.push(r);
        } else {
          tier1Aged.push(r);
        }
      } else if (tier === 2) {
        tier2.push(r);
      } else {
        tier3.push(r);
      }
    }

    const sortSubGroup = (arr: Recipe[], allowRotateOnTie: boolean): Recipe[] => {
      if (arr.length <= 1) return arr;
      if (secondary === 'cost') {
        return [...arr].sort((a, b) => {
          const cDiff =
            (recipeUnitCostMap.get(a.id) ?? 0) - (recipeUnitCostMap.get(b.id) ?? 0);
          if (Math.abs(cDiff) > 0.01) return cDiff;
          return getRecipeDaysAgo(b.id, history) - getRecipeDaysAgo(a.id, history);
        });
      }
      if (secondary === 'sourcing') {
        return [...arr].sort((a, b) => {
          const sDiff =
            (recipeSourcingScoreMap.get(b.id) ?? 0) -
            (recipeSourcingScoreMap.get(a.id) ?? 0);
          if (Math.abs(sDiff) > 0.01) return sDiff;
          return getRecipeDaysAgo(b.id, history) - getRecipeDaysAgo(a.id, history);
        });
      }

      // Orden estricto por antigüedad descendente (el que lleva más tiempo sin servirse va primero)
      if (allowRotateOnTie) {
        return rotate(arr, seed);
      }
      // Agrupar por días exactos y rotar solo los empates exactos de antigüedad
      const byDays = new Map<number, Recipe[]>();
      for (const item of arr) {
        const d = getRecipeDaysAgo(item.id, history);
        const bucket = byDays.get(d) ?? [];
        bucket.push(item);
        byDays.set(d, bucket);
      }
      const sortedDays = Array.from(byDays.keys()).sort((a, b) => b - a);
      const out: Recipe[] = [];
      for (const d of sortedDays) {
        const bucket = byDays.get(d)!;
        out.push(...(bucket.length > 1 ? rotate(bucket, seed) : bucket));
      }
      return out;
    };

    return [
      ...sortSubGroup(tier1Never, true),
      ...sortSubGroup(tier1Aged, false),
      ...sortSubGroup(tier2, false),
      ...sortSubGroup(tier3, false),
    ];
  };

  const activeIndices = DAYS_OF_WEEK.map((d, idx) =>
    holidays[d.id] ? -1 : idx
  ).filter((idx) => idx >= 0);
  const firstActiveIdx = activeIndices[0] ?? 0;

  const isBoundaryMainConflict = (
    dayIdx: number,
    course: 'Primero' | 'Segundo',
    recipeId: string
  ): boolean => {
    if (dayIdx !== firstActiveIdx) return false;
    if (course === 'Primero') {
      return Boolean(
        history.previousServiceDay.primeroId &&
          history.previousServiceDay.primeroId === recipeId
      );
    }
    return Boolean(
      history.previousServiceDay.segundoId &&
        history.previousServiceDay.segundoId === recipeId
    );
  };

  const pickBestMainFromPool = (
    pool: Recipe[],
    usedIds: Set<string>,
    prevGroup: NutritionalGroup | null,
    dayIdx: number,
    course: 'Primero' | 'Segundo'
  ): Recipe | undefined => {
    if (pool.length === 0) return undefined;
    // 1. No usado esta semana + distinto grupo al día previo + sin repetir el último día lectivo anterior
    return (
      pool.find(
        (r) =>
          !usedIds.has(r.id) &&
          (!prevGroup || r.mainGroup !== prevGroup) &&
          !isBoundaryMainConflict(dayIdx, course, r.id)
      ) ??
      // 2. No usado esta semana + distinto grupo al día previo
      pool.find(
        (r) => !usedIds.has(r.id) && (!prevGroup || r.mainGroup !== prevGroup)
      ) ??
      // 3. No usado esta semana + sin conflicto frontera
      pool.find(
        (r) => !usedIds.has(r.id) && !isBoundaryMainConflict(dayIdx, course, r.id)
      ) ??
      // 4. No usado esta semana
      pool.find((r) => !usedIds.has(r.id)) ??
      // 5. Distinto grupo al día previo (solo si el catálogo tiene menos platos que días)
      pool.find((r) => !prevGroup || r.mainGroup !== prevGroup) ??
      pool[0]
    );
  };

  const legumePrimerosRaw = primeros.filter((r) => r.mainGroup === 'Legumbre');
  const otherPrimerosRaw = primeros.filter((r) => r.mainGroup !== 'Legumbre');

  const blueFishSegundosRaw = segundos.filter(
    (r) => r.mainGroup === 'Pescado azul'
  );
  const whiteFishSegundosRaw = segundos.filter(
    (r) => r.mainGroup === 'Pescado blanco' && r.technique !== 'Fritura'
  );
  const otherNonFriedSegundosRaw = segundos.filter(
    (r) =>
      r.mainGroup !== 'Pescado azul' &&
      r.mainGroup !== 'Pescado blanco' &&
      r.technique !== 'Fritura'
  );
  const friedSegundosRaw = segundos.filter((r) => r.technique === 'Fritura');

  const fruitPostresRaw = postres.filter((r) => r.mainGroup === 'Fruta');
  const otherPostresRaw = postres.filter((r) => r.mainGroup !== 'Fruta');

  const legumeDayPatterns: [number, number][] = [
    [0, 3],
    [0, 2],
    [1, 4],
    [0, 4],
    [1, 3],
    [2, 4],
  ];
  const fishDayPatterns: [number, number][] = [
    [1, 3],
    [0, 3],
    [1, 4],
    [0, 2],
    [2, 4],
    [0, 4],
  ];

  // Escoge postres permitiendo rotación natural de fruta y lácteos, evitando repetir exactamente la misma pieza de fruta dos días seguidos
  const buildDessertSequence = (shift: number, forceAllFruit: boolean): Recipe[] => {
    const dList: Recipe[] = new Array(5);
    const fruitPool = rotate(
      fruitPostresRaw.length > 0 ? fruitPostresRaw : postres,
      shift
    );
    const dairyPool = rotate(otherPostresRaw, shift);

    // Elegir un día para postre lácteo/alternativo si hay >= 4 días lectivos y no se fuerza todo fruta
    const nonFruitActiveSlot =
      activeIndices.length >= 4 && dairyPool.length > 0 && !forceAllFruit
        ? activeIndices[(shift + 2) % activeIndices.length]
        : -1;

    const fruitUseCount = new Map<string, number>();
    let prevActivePostre: Recipe | null = null;

    for (let i = 0; i < 5; i++) {
      if (holidays[DAYS_OF_WEEK[i].id]) {
        dList[i] = fruitPool[0];
        continue;
      }

      const prevDessertId: string | null =
        prevActivePostre?.id ??
        (i === firstActiveIdx ? history.previousServiceDay.postreId : null);

      if (i === nonFruitActiveSlot && dairyPool.length > 0) {
        const chosenDairy: Recipe =
          dairyPool.find((r) => r.id !== prevDessertId) ?? dairyPool[0];
        dList[i] = chosenDairy;
        prevActivePostre = chosenDairy;
      } else {
        // Priorizar frutas no repetidas en el día inmediatamente anterior y menos usadas esta semana
        const sortedFruits = [...fruitPool].sort((a, b) => {
          const countDiff =
            (fruitUseCount.get(a.id) ?? 0) - (fruitUseCount.get(b.id) ?? 0);
          if (countDiff !== 0) return countDiff;
          // Desempate suave por antigüedad de postre
          return getRecipeDaysAgo(b.id, history) - getRecipeDaysAgo(a.id, history);
        });
        const chosenFruit: Recipe =
          sortedFruits.find((r) => r.id !== prevDessertId) ?? sortedFruits[0];
        dList[i] = chosenFruit;
        fruitUseCount.set(
          chosenFruit.id,
          (fruitUseCount.get(chosenFruit.id) ?? 0) + 1
        );
        prevActivePostre = chosenFruit;
      }
    }

    return dList;
  };

  interface ScoredCandidate {
    week: WeekMenu;
    compliant: boolean;
    failedCount: number;
    intraWeekMainRepeats: number;
    boundaryMainRepeats: number;
    consecutiveFruitRepeats: number;
    consecutiveDessertRepeats: number;
    tier3MainCount: number;
    tier2MainCount: number;
    minRepeatedDaysAgo: number;
    sumMainAgeScore: number;
    uniqueFruitCount: number;
    cost: number;
  }

  const scoreCandidate = (
    candidateWeek: WeekMenu,
    validation: ReturnType<typeof validateWeekMenu>
  ): ScoredCandidate => {
    const recipesMap = new Map(recipes.map((r) => [r.id, r]));
    const seenMainIds = new Set<string>();
    const usedFruitIds = new Set<string>();

    let intraWeekMainRepeats = 0;
    let boundaryMainRepeats = 0;
    let consecutiveFruitRepeats = 0;
    let consecutiveDessertRepeats = 0;
    let tier3MainCount = 0;
    let tier2MainCount = 0;
    let minRepeatedDaysAgo = Infinity;
    let sumMainAgeScore = 0;

    let prevActivePostreId: string | null = history.previousServiceDay.postreId;
    let prevActivePostreIsFruit = prevActivePostreId
      ? recipesMap.get(prevActivePostreId)?.mainGroup === 'Fruta'
      : false;
    let isFirstActive = true;

    for (const { id: dayId } of DAYS_OF_WEEK) {
      if (holidays[dayId]) continue;
      const day = candidateWeek.days[dayId];

      for (const mainId of [day.primeroId, day.segundoId]) {
        if (!mainId) continue;
        if (seenMainIds.has(mainId)) {
          intraWeekMainRepeats++;
        } else {
          seenMainIds.add(mainId);
        }

        const tier = getMainDishPriorityTier(mainId, history);
        const daysAgo = getRecipeDaysAgo(mainId, history);
        if (tier === 3) tier3MainCount++;
        else if (tier === 2) tier2MainCount++;

        if (Number.isFinite(daysAgo)) {
          if (daysAgo < minRepeatedDaysAgo) minRepeatedDaysAgo = daysAgo;
          sumMainAgeScore += Math.min(daysAgo, 90);
        } else {
          sumMainAgeScore += 100;
        }
      }

      if (isFirstActive) {
        if (
          day.primeroId &&
          history.previousServiceDay.primeroId &&
          day.primeroId === history.previousServiceDay.primeroId
        ) {
          boundaryMainRepeats++;
        }
        if (
          day.segundoId &&
          history.previousServiceDay.segundoId &&
          day.segundoId === history.previousServiceDay.segundoId
        ) {
          boundaryMainRepeats++;
        }
        isFirstActive = false;
      }

      if (day.postreId) {
        const postre = recipesMap.get(day.postreId);
        const isFruit = postre?.mainGroup === 'Fruta';
        if (isFruit) usedFruitIds.add(day.postreId);
        if (prevActivePostreId && day.postreId === prevActivePostreId) {
          consecutiveDessertRepeats++;
          if (isFruit && prevActivePostreIsFruit) {
            consecutiveFruitRepeats++;
          }
        }
        prevActivePostreId = day.postreId;
        prevActivePostreIsFruit = isFruit;
      }
    }

    return {
      week: candidateWeek,
      compliant: validation.isFullyCompliant,
      failedCount: validation.failedCount,
      intraWeekMainRepeats,
      boundaryMainRepeats,
      consecutiveFruitRepeats,
      consecutiveDessertRepeats,
      tier3MainCount,
      tier2MainCount,
      minRepeatedDaysAgo,
      sumMainAgeScore,
      uniqueFruitCount: usedFruitIds.size,
      cost: validation.dailyAverageCost,
    };
  };

  /** Devuelve true si `a` es estrictamente mejor que `b` según normativa + cascada anti-repetición */
  const isBetterCandidate = (a: ScoredCandidate, b: ScoredCandidate): boolean => {
    // 1. Cumplimiento íntegro del Motor Normativo primero
    if (a.compliant !== b.compliant) return a.compliant;
    if (a.failedCount !== b.failedCount) return a.failedCount < b.failedCount;

    // 2. Nunca repetir primeros/segundos en la misma semana ni en días consecutivos (incl. viernes->lunes)
    if (a.intraWeekMainRepeats !== b.intraWeekMainRepeats) {
      return a.intraWeekMainRepeats < b.intraWeekMainRepeats;
    }
    if (a.boundaryMainRepeats !== b.boundaryMainRepeats) {
      return a.boundaryMainRepeats < b.boundaryMainRepeats;
    }

    // 3. Evitar repetir exactamente la misma pieza de fruta dos días seguidos
    if (a.consecutiveFruitRepeats !== b.consecutiveFruitRepeats) {
      return a.consecutiveFruitRepeats < b.consecutiveFruitRepeats;
    }

    // 4. Prioridad 2 (Bloqueo estricto 3 semanas / 21 días / 15 días lectivos)
    if (a.tier3MainCount !== b.tier3MainCount) {
      return a.tier3MainCount < b.tier3MainCount;
    }

    // 5. Prioridad 1 (Objetivo 6 semanas variadas / 42 días)
    if (a.tier2MainCount !== b.tier2MainCount) {
      return a.tier2MainCount < b.tier2MainCount;
    }

    // 6. Prioridad 3 / desempate: priorizar siempre el plato cuya última fecha de servicio sea más antigua
    if (a.minRepeatedDaysAgo !== b.minRepeatedDaysAgo) {
      return a.minRepeatedDaysAgo > b.minRepeatedDaysAgo;
    }
    if (a.sumMainAgeScore !== b.sumMainAgeScore) {
      return a.sumMainAgeScore > b.sumMainAgeScore;
    }

    // 7. Rotación natural de postres (evitar mismo postre consecutivo y variar frutas)
    if (a.consecutiveDessertRepeats !== b.consecutiveDessertRepeats) {
      return a.consecutiveDessertRepeats < b.consecutiveDessertRepeats;
    }
    if (a.uniqueFruitCount !== b.uniqueFruitCount) {
      return a.uniqueFruitCount > b.uniqueFruitCount;
    }

    // 8. Menor coste medio diario como desempate final
    return a.cost < b.cost;
  };

  let bestCandidate: ScoredCandidate | null = null;
  const totalAttempts = 160;

  for (let attempt = 0; attempt < totalAttempts; attempt++) {
    const shift = seedOffset + attempt;
    const secondaryMode: SecondaryOrdering =
      attempt < 64 ? 'recency' : attempt < 104 ? 'cost' : attempt < 132 ? 'sourcing' : 'recency';

    const rawLegPattern = legumeDayPatterns[shift % legumeDayPatterns.length];
    const rawFishPattern =
      fishDayPatterns[(shift + Math.floor(attempt / 6)) % fishDayPatterns.length];

    const legPattern =
      activeIndices.length < 5
        ? [
            activeIndices[shift % Math.max(1, activeIndices.length)] ?? 0,
            activeIndices[(shift + 2) % Math.max(1, activeIndices.length)] ?? 0,
          ]
        : rawLegPattern;
    const fishPattern =
      activeIndices.length < 5
        ? [
            activeIndices[(shift + 1) % Math.max(1, activeIndices.length)] ?? 0,
            activeIndices[(shift + 3) % Math.max(1, activeIndices.length)] ?? 0,
          ]
        : rawFishPattern;

    const pList: Recipe[] = new Array(5);
    const sList: Recipe[] = new Array(5);
    const dList = buildDessertSequence(shift, attempt % 3 === 2);

    const usedPrimeros = new Set<string>();
    const usedSegundos = new Set<string>();

    if (attempt < 132) {
      const ordLeg = orderMainPool(legumePrimerosRaw, shift, secondaryMode);
      const ordOtherP = orderMainPool(
        otherPrimerosRaw.length > 0 ? otherPrimerosRaw : primeros,
        shift + 1,
        secondaryMode
      );

      let prevActivePGroup: NutritionalGroup | null = null;
      for (let i = 0; i < 5; i++) {
        if (holidays[DAYS_OF_WEEK[i].id]) {
          pList[i] = primeros[0];
          continue;
        }
        const useLegume = legPattern.includes(i) && ordLeg.length > 0;
        const pool = useLegume ? ordLeg : ordOtherP;
        const chosen: Recipe =
          pickBestMainFromPool(pool, usedPrimeros, prevActivePGroup, i, 'Primero') ??
          pickBestMainFromPool(
            orderMainPool(primeros, shift, secondaryMode),
            usedPrimeros,
            prevActivePGroup,
            i,
            'Primero'
          ) ??
          primeros[0];
        pList[i] = chosen;
        usedPrimeros.add(chosen.id);
        prevActivePGroup = chosen.mainGroup;
      }

      const ordBlue = orderMainPool(blueFishSegundosRaw, shift, secondaryMode);
      const ordWhite = orderMainPool(
        whiteFishSegundosRaw.length > 0 ? whiteFishSegundosRaw : blueFishSegundosRaw,
        shift + 1,
        secondaryMode
      );
      const includeFried = attempt % 5 === 4 && friedSegundosRaw.length > 0;
      const ordFried = orderMainPool(friedSegundosRaw, shift, secondaryMode);
      const baseOtherS =
        otherNonFriedSegundosRaw.length > 0 ? otherNonFriedSegundosRaw : segundos;
      const ordOtherS = orderMainPool(
        includeFried ? [...baseOtherS, ordFried[0]] : baseOtherS,
        shift + 2,
        secondaryMode
      );

      let prevActiveSGroup: NutritionalGroup | null = null;
      for (let i = 0; i < 5; i++) {
        if (holidays[DAYS_OF_WEEK[i].id]) {
          sList[i] = segundos[0];
          continue;
        }
        let chosen: Recipe | undefined;
        if (i === fishPattern[0] && ordBlue.length > 0) {
          chosen = pickBestMainFromPool(
            ordBlue,
            usedSegundos,
            prevActiveSGroup,
            i,
            'Segundo'
          );
        } else if (i === fishPattern[1] && ordWhite.length > 0) {
          chosen = pickBestMainFromPool(
            ordWhite,
            usedSegundos,
            prevActiveSGroup,
            i,
            'Segundo'
          );
        }
        if (!chosen) {
          chosen =
            pickBestMainFromPool(
              ordOtherS,
              usedSegundos,
              prevActiveSGroup,
              i,
              'Segundo'
            ) ??
            pickBestMainFromPool(
              orderMainPool(segundos, shift, secondaryMode),
              usedSegundos,
              prevActiveSGroup,
              i,
              'Segundo'
            ) ??
            segundos[0];
        }
        sList[i] = chosen;
        usedSegundos.add(chosen.id);
        prevActiveSGroup = chosen.mainGroup;
      }
    } else {
      // Exploración general para reglas personalizadas (mantiene orden de frescura + sin grupos seguidos)
      const ordAllP = orderMainPool(primeros, shift, 'recency');
      const ordAllS = orderMainPool(segundos, shift + 3, 'recency');
      let prevPGroup: NutritionalGroup | null = null;
      let prevSGroup: NutritionalGroup | null = null;

      for (let i = 0; i < 5; i++) {
        if (holidays[DAYS_OF_WEEK[i].id]) {
          pList[i] = ordAllP[0];
          sList[i] = ordAllS[0];
          continue;
        }
        const chosenP: Recipe =
          pickBestMainFromPool(ordAllP, usedPrimeros, prevPGroup, i, 'Primero') ??
          ordAllP[0];
        const chosenS: Recipe =
          pickBestMainFromPool(ordAllS, usedSegundos, prevSGroup, i, 'Segundo') ??
          ordAllS[0];
        pList[i] = chosenP;
        sList[i] = chosenS;
        usedPrimeros.add(chosenP.id);
        usedSegundos.add(chosenS.id);
        prevPGroup = chosenP.mainGroup;
        prevSGroup = chosenS.mainGroup;
      }
    }

    const candidateWeek: WeekMenu = {
      weekIndex,
      label: weekLabel,
      holidayDays: holidays,
      days: applyHolidays({
        lunes: { primeroId: pList[0].id, segundoId: sList[0].id, postreId: dList[0].id },
        martes: { primeroId: pList[1].id, segundoId: sList[1].id, postreId: dList[1].id },
        miercoles: { primeroId: pList[2].id, segundoId: sList[2].id, postreId: dList[2].id },
        jueves: { primeroId: pList[3].id, segundoId: sList[3].id, postreId: dList[3].id },
        viernes: { primeroId: pList[4].id, segundoId: sList[4].id, postreId: dList[4].id },
      }),
    };

    const validation = validateWeekMenu(
      candidateWeek,
      recipes,
      ingredients,
      rules,
      diners
    );

    const scored = scoreCandidate(candidateWeek, validation);

    if (!bestCandidate || isBetterCandidate(scored, bestCandidate)) {
      bestCandidate = scored;
    }

    // Salida rápida si ya logramos cumplimiento íntegro + Prioridad 1 perfecta sin repeticiones
    if (
      attempt >= 18 &&
      bestCandidate.compliant &&
      bestCandidate.intraWeekMainRepeats === 0 &&
      bestCandidate.boundaryMainRepeats === 0 &&
      bestCandidate.consecutiveFruitRepeats === 0 &&
      bestCandidate.tier3MainCount === 0 &&
      bestCandidate.tier2MainCount === 0
    ) {
      break;
    }
  }

  const finalCandidate = bestCandidate!;
  const achievedPriority: 1 | 2 | 3 =
    finalCandidate.tier3MainCount > 0
      ? 3
      : finalCandidate.tier2MainCount > 0
        ? 2
        : 1;

  return {
    week: finalCandidate.week,
    compliant: finalCandidate.compliant,
    antiRepetition: {
      achievedPriority,
      repeatedWithin6WeeksCount:
        finalCandidate.tier2MainCount + finalCandidate.tier3MainCount,
      repeatedWithin3WeeksCount: finalCandidate.tier3MainCount,
      hadRecentHistory: history.analyzedDaysIn6Weeks > 0,
    },
  };
}

