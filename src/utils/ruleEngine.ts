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

/**
 * Generador automático de combinación semanal viable que cumple el Motor Normativo,
 * respetando días festivos/no lectivos (que quedan siempre vacíos).
 */
export function generateViableWeekMenu(
  weekIndex: number,
  weekLabel: string,
  recipes: Recipe[],
  ingredients: Ingredient[],
  rules: RegulatoryRule[],
  diners?: DinersByAge,
  seedOffset = 0,
  holidayDays?: Partial<Record<DayOfWeek, HolidayEntry>>
): { week: WeekMenu; compliant: boolean } {
  const primeros = recipes.filter((r) => r.course === 'Primero');
  const segundos = recipes.filter((r) => r.course === 'Segundo');
  const postres = recipes.filter((r) => r.course === 'Postre');
  const holidays = holidayDays ?? {};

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

  const pickSequence = (pool: Recipe[], seed: number, avoidSameGroup: boolean): Recipe[] => {
    const ordered = rotate(pool, seed);
    const result: Recipe[] = [];
    for (let day = 0; day < 5; day++) {
      const prev = result[day - 1];
      const usedIds = new Set(result.map((r) => r.id));

      let candidate = ordered.find(
        (r) =>
          !usedIds.has(r.id) &&
          (!avoidSameGroup || !prev || r.mainGroup !== prev.mainGroup)
      );
      if (!candidate) {
        candidate = ordered.find(
          (r) => !avoidSameGroup || !prev || r.mainGroup !== prev.mainGroup
        );
      }
      if (!candidate) {
        candidate = ordered[day % ordered.length];
      }
      result.push(candidate);
    }
    return result;
  };

  const legumePrimeros = rotate(
    primeros.filter((r) => r.mainGroup === 'Legumbre'),
    seedOffset
  );
  const otherPrimeros = rotate(
    primeros.filter((r) => r.mainGroup !== 'Legumbre'),
    seedOffset + 1
  );

  const blueFishSegundos = rotate(
    segundos.filter((r) => r.mainGroup === 'Pescado azul'),
    seedOffset
  );
  const whiteFishSegundos = rotate(
    segundos.filter(
      (r) => r.mainGroup === 'Pescado blanco' && r.technique !== 'Fritura'
    ),
    seedOffset
  );
  const otherNonFriedSegundos = rotate(
    segundos.filter(
      (r) =>
        r.mainGroup !== 'Pescado azul' &&
        r.mainGroup !== 'Pescado blanco' &&
        r.technique !== 'Fritura'
    ),
    seedOffset + 2
  );
  const friedSegundos = rotate(
    segundos.filter((r) => r.technique === 'Fritura'),
    seedOffset
  );

  const fruitPostres = rotate(
    postres.filter((r) => r.mainGroup === 'Fruta'),
    seedOffset
  );
  const otherPostres = rotate(
    postres.filter((r) => r.mainGroup !== 'Fruta'),
    seedOffset
  );

  const activeIndices = DAYS_OF_WEEK.map((d, idx) =>
    holidays[d.id] ? -1 : idx
  ).filter((idx) => idx >= 0);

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

  let bestCandidate: { week: WeekMenu; failedCount: number; cost: number } | null = null;

  const totalAttempts = 120;
  for (let attempt = 0; attempt < totalAttempts; attempt++) {
    const shift = seedOffset + attempt;
    const rawLegPattern = legumeDayPatterns[shift % legumeDayPatterns.length];
    const rawFishPattern =
      fishDayPatterns[(shift + Math.floor(attempt / 6)) % fishDayPatterns.length];

    // Si hay festivos, mapear posiciones sobre los días lectivos activos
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
    const dList: Recipe[] = new Array(5);

    const rotLeg = rotate(legumePrimeros, shift);
    const rotOtherP = rotate(otherPrimeros.length > 0 ? otherPrimeros : primeros, shift);

    let legIdx = 0;
    let otherPIdx = 0;
    for (let i = 0; i < 5; i++) {
      if (legPattern.includes(i) && rotLeg.length > 0) {
        pList[i] = rotLeg[legIdx % rotLeg.length];
        legIdx++;
      } else {
        const prevGroup = i > 0 && !holidays[DAYS_OF_WEEK[i - 1].id] ? pList[i - 1]?.mainGroup : null;
        const found =
          rotOtherP.find(
            (r, idx) =>
              idx >= otherPIdx && r.mainGroup !== prevGroup && !pList.includes(r)
          ) ??
          rotOtherP.find((r) => r.mainGroup !== prevGroup) ??
          rotOtherP[otherPIdx % rotOtherP.length];
        pList[i] = found;
        otherPIdx++;
      }
    }

    const rotBlue = rotate(blueFishSegundos, shift);
    const rotWhite = rotate(
      whiteFishSegundos.length > 0 ? whiteFishSegundos : blueFishSegundos,
      shift
    );
    const includeFried = attempt % 5 === 4 && friedSegundos.length > 0;
    const otherSPool = rotate(
      includeFried
        ? [...otherNonFriedSegundos, friedSegundos[0]]
        : otherNonFriedSegundos.length > 0
          ? otherNonFriedSegundos
          : segundos,
      shift
    );

    let otherSIdx = 0;
    for (let i = 0; i < 5; i++) {
      if (i === fishPattern[0] && rotBlue.length > 0) {
        sList[i] = rotBlue[0];
      } else if (i === fishPattern[1] && rotWhite.length > 0) {
        sList[i] = rotWhite[0];
      } else {
        const prevGroup = i > 0 && !holidays[DAYS_OF_WEEK[i - 1].id] ? sList[i - 1]?.mainGroup : null;
        const found =
          otherSPool.find(
            (r) => r.mainGroup !== prevGroup && !sList.includes(r)
          ) ??
          otherSPool.find((r) => r.mainGroup !== prevGroup) ??
          otherSPool[otherSIdx % otherSPool.length];
        sList[i] = found;
        otherSIdx++;
      }
    }

    const rotFruit = rotate(fruitPostres.length > 0 ? fruitPostres : postres, shift);
    const nonFruitDay = (shift + 3) % 5;
    for (let i = 0; i < 5; i++) {
      if (
        activeIndices.length >= 4 &&
        i === nonFruitDay &&
        otherPostres.length > 0 &&
        attempt % 3 !== 2
      ) {
        dList[i] = otherPostres[shift % otherPostres.length];
      } else {
        dList[i] = rotFruit[i % rotFruit.length];
      }
    }

    if (attempt > 80) {
      const altP = pickSequence(primeros, shift, true);
      const altS = pickSequence(segundos, shift + 3, true);
      const altD = pickSequence(postres, shift + 1, false);
      for (let i = 0; i < 5; i++) {
        pList[i] = altP[i];
        sList[i] = altS[i];
        dList[i] = altD[i];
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

    if (validation.isFullyCompliant) {
      return { week: candidateWeek, compliant: true };
    }

    if (
      !bestCandidate ||
      validation.failedCount < bestCandidate.failedCount ||
      (validation.failedCount === bestCandidate.failedCount &&
        validation.dailyAverageCost < bestCandidate.cost)
    ) {
      bestCandidate = {
        week: candidateWeek,
        failedCount: validation.failedCount,
        cost: validation.dailyAverageCost,
      };
    }
  }

  return {
    week: bestCandidate!.week,
    compliant: false,
  };
}
