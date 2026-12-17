import {
  CourseType,
  DAYS_OF_WEEK,
  DayMenu,
  DayOfWeek,
  GeneratedRecipeDraft,
  HolidayEntry,
  Ingredient,
  Recipe,
  SchoolCalendarConfig,
} from '../types';
import {
  addDays,
  formatDateKey,
  formatWeekRangeLabel,
  getMondayOfWeek,
  parseDateKey,
} from './calendarDates';
import { buildRecipeImportCommit } from './recipeImportUtils';
import { splitMainAndSideDish } from './sideDishUtils';
import {
  normalizeSchoolCalendarConfig,
  resolveSchoolHolidaysForYears,
} from './spanishSchoolCalendar';

export const MAX_INITIAL_MENU_DISHES = 40;

export interface ExtractedMenuDay {
  date?: string; // YYYY-MM-DD si el documento indica fecha explícita
  dayOfWeek?: DayOfWeek;
  weekIndex?: number; // 0-based para menús multi-semana sin fechas explícitas
  primero?: string;
  segundo?: string;
  guarnicion?: string;
  postre?: string;
  isHoliday?: boolean;
  holidayReason?: string;
}

/**
 * Si un día importado trae el segundo plato unido a su guarnición
 * (ej. "Abadejo a la plancha con papas arrugadas") y no tiene campo `guarnicion`,
 * los separa automáticamente para guardarlos de forma independiente.
 */
export function normalizeExtractedMenuDaySideDish(
  day: ExtractedMenuDay
): ExtractedMenuDay {
  if (day.isHoliday) return day;
  const cleanGuarnicion = day.guarnicion?.trim();
  const cleanSegundo = day.segundo?.trim();

  if (cleanSegundo && !cleanGuarnicion) {
    const split = splitMainAndSideDish(cleanSegundo);
    if (split.sideDish) {
      return {
        ...day,
        segundo: split.mainDish,
        guarnicion: split.sideDish,
      };
    }
  }
  return day;
}

export interface ExtractedInitialMenuDocument {
  fileName: string;
  summary: string;
  hasExplicitDates: boolean;
  days: ExtractedMenuDay[];
}

export interface PendingDishToGenerate {
  dishName: string;
  normalizedKey: string;
  courseHint: CourseType;
}

export interface SchoolInitialMenuImportPayload {
  fileName: string;
  summary: string;
  usedPreviousWeekFallback: boolean;
  usedVisibleWeekFallback?: boolean;
  dateRangeLabel: string;
  plannedDaysCount: number;
  menusByDate: Record<string, DayMenu>;
  holidaysByDate: Record<string, HolidayEntry>;
  newRecipes: Recipe[];
  reusedRecipesCount: number;
  newIngredients: Ingredient[];
  createdIngredientNames: string[];
  matchedIngredientCount: number;
}

const DAY_OF_WEEK_INDEX: Record<DayOfWeek, number> = {
  lunes: 0,
  martes: 1,
  miercoles: 2,
  jueves: 3,
  viernes: 4,
};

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
  'a',
  'y',
  'e',
  'o',
  'casero',
  'casera',
  'caseras',
  'caseros',
  'fresco',
  'fresca',
  'natural',
  'del',
  'dia',
]);

export function normalizeDishNameKey(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeDishName(raw: string): string[] {
  return normalizeDishNameKey(raw)
    .split(' ')
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

export function normalizeDayOfWeekLabel(raw: unknown): DayOfWeek | undefined {
  const norm = normalizeDishNameKey(String(raw ?? ''));
  if (!norm) return undefined;
  if (norm.startsWith('lun') || norm === 'mon' || norm === 'monday') return 'lunes';
  if (norm.startsWith('mar') || norm === 'tue' || norm === 'tuesday') return 'martes';
  if (norm.startsWith('mie') || norm === 'wed' || norm === 'wednesday') return 'miercoles';
  if (norm.startsWith('jue') || norm === 'thu' || norm === 'thursday') return 'jueves';
  if (norm.startsWith('vie') || norm === 'fri' || norm === 'friday') return 'viernes';
  return undefined;
}

export function isValidIsoDateKey(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(year, month - 1, day);
  return (
    probe.getFullYear() === year &&
    probe.getMonth() === month - 1 &&
    probe.getDate() === day
  );
}

/**
 * Busca una receta existente equivalente en el catálogo actual (por coincidencia exacta
 * normalizada o alta similitud de tokens dentro del mismo tipo de plato si se conoce).
 */
export function matchExistingRecipeByName(
  dishName: string,
  existingRecipes: Recipe[],
  courseHint?: CourseType
): Recipe | undefined {
  const targetNorm = normalizeDishNameKey(dishName);
  if (!targetNorm) return undefined;

  // 1. Coincidencia exacta normalizada (priorizando el mismo tipo de plato si existe)
  const exactSameCourse = courseHint
    ? existingRecipes.find(
        (r) => r.course === courseHint && normalizeDishNameKey(r.name) === targetNorm
      )
    : undefined;
  if (exactSameCourse) return exactSameCourse;

  const exactAny = existingRecipes.find(
    (r) => normalizeDishNameKey(r.name) === targetNorm
  );
  if (exactAny) return exactAny;

  // 2. Coincidencia por similitud de tokens relevantes (umbral estricto para no fusionar platos distintos)
  const targetTokens = tokenizeDishName(dishName);
  if (targetTokens.length === 0) return undefined;

  let best: Recipe | undefined;
  let bestScore = 0;

  for (const recipe of existingRecipes) {
    if (courseHint && recipe.course !== courseHint) continue;
    const recTokens = tokenizeDishName(recipe.name);
    if (recTokens.length === 0) continue;

    const shared = targetTokens.filter((t) =>
      recTokens.some(
        (rt) =>
          rt === t ||
          (t.length >= 4 && rt.length >= 4 && (rt.startsWith(t) || t.startsWith(rt)))
      )
    ).length;

    if (shared === 0) continue;
    const precision = shared / recTokens.length;
    const recall = shared / targetTokens.length;
    const score = (2 * precision * recall) / (precision + recall);

    if (score > bestScore) {
      bestScore = score;
      best = recipe;
    }
  }

  return bestScore >= 0.85 ? best : undefined;
}

/**
 * Recopila la lista deduplicada de platos detectados en el menú que todavía no existen
 * en el catálogo actual de recetas.
 */
export function collectUniqueDishesToGenerate(
  days: ExtractedMenuDay[],
  existingRecipes: Recipe[],
  maxDishes: number = MAX_INITIAL_MENU_DISHES
): { pending: PendingDishToGenerate[]; reusedCount: number } {
  const seenKeys = new Set<string>();
  const reusedKeys = new Set<string>();
  const pending: PendingDishToGenerate[] = [];

  const registerDish = (rawName: string | undefined, courseHint: CourseType) => {
    const clean = String(rawName ?? '').trim();
    if (clean.length < 2) return;
    const key = normalizeDishNameKey(clean);
    if (!key) return;

    const existing = matchExistingRecipeByName(clean, existingRecipes, courseHint);
    if (existing) {
      reusedKeys.add(existing.id);
      return;
    }

    if (seenKeys.has(key)) return;
    if (pending.length >= maxDishes) return;

    seenKeys.add(key);
    pending.push({
      dishName: clean,
      normalizedKey: key,
      courseHint,
    });
  };

  for (const rawDay of days) {
    const day = normalizeExtractedMenuDaySideDish(rawDay);
    if (day.isHoliday) continue;
    registerDish(day.primero, 'Primero');
    registerDish(day.segundo, 'Segundo');
    registerDish(day.guarnicion, 'Guarnición');
    registerDish(day.postre, 'Postre');
  }

  return {
    pending,
    reusedCount: reusedKeys.size,
  };
}

/**
 * Devuelve las 5 fechas (Lunes a Viernes) en formato YYYY-MM-DD de la semana
 * inmediatamente anterior a `referenceDate`.
 */
export function getPreviousSchoolWeekDateKeys(
  referenceDate: Date = new Date()
): string[] {
  const currentMonday = getMondayOfWeek(referenceDate);
  const previousMonday = addDays(currentMonday, -7);
  return DAYS_OF_WEEK.map((_, idx) => formatDateKey(addDays(previousMonday, idx)));
}

export interface ResolvedMenuDayPlacement {
  dateKey: string;
  day: ExtractedMenuDay;
}

export type UndatedMenuFallbackMode = 'previous_week' | 'current_week';

/**
 * Asigna fechas reales `YYYY-MM-DD` a cada día extraído del menú:
 * - Si el documento trae fechas explícitas válidas, las respeta exactamente (pasadas o futuras).
 * - Si el documento NO trae fechas:
 *   * `previous_week` (por defecto al crear centro): coloca los platos en los días lectivos de la semana inmediatamente anterior.
 *   * `current_week` (al importar desde Planificación): coloca los platos en los días lectivos de la semana visible actualmente.
 */
export function resolveExtractedMenuDayDates(
  extractedDoc: ExtractedInitialMenuDocument,
  referenceDate: Date = new Date(),
  calendarConfig?: Partial<SchoolCalendarConfig> | null,
  options?: {
    undatedFallbackMode?: UndatedMenuFallbackMode;
    existingHolidaysByDate?: Record<string, HolidayEntry>;
  }
): {
  placements: ResolvedMenuDayPlacement[];
  usedPreviousWeekFallback: boolean;
  usedVisibleWeekFallback: boolean;
  dateRangeLabel: string;
} {
  const undatedFallbackMode: UndatedMenuFallbackMode =
    options?.undatedFallbackMode ?? 'previous_week';
  const existingHolidaysByDate = options?.existingHolidaysByDate ?? {};

  const validDays = extractedDoc.days
    .map(normalizeExtractedMenuDaySideDish)
    .filter(
      (d) =>
        d.isHoliday ||
        Boolean(
          d.primero?.trim() ||
            d.segundo?.trim() ||
            d.guarnicion?.trim() ||
            d.postre?.trim()
        )
    );

  if (validDays.length === 0) {
    return {
      placements: [],
      usedPreviousWeekFallback: false,
      usedVisibleWeekFallback: false,
      dateRangeLabel: '',
    };
  }

  const daysWithExplicitIso = validDays.filter((d) => isValidIsoDateKey(d.date));
  const useExplicitDates =
    extractedDoc.hasExplicitDates && daysWithExplicitIso.length > 0;

  const placements: ResolvedMenuDayPlacement[] = [];

  if (useExplicitDates) {
    const usedDates = new Set<string>();
    for (const day of daysWithExplicitIso) {
      const iso = day.date!.trim();
      if (usedDates.has(iso)) continue;
      usedDates.add(iso);
      placements.push({ dateKey: iso, day });
    }
  } else {
    // Sin fechas en el documento -> semana visible actual (Planificación) o semana anterior (alta inicial)
    const currentMonday = getMondayOfWeek(referenceDate);
    const anchorMonday =
      undatedFallbackMode === 'current_week'
        ? currentMonday
        : addDays(currentMonday, -7);

    // Agrupar por semana si el documento contiene varias semanas sin fecha
    const hasExplicitWeekIndex = validDays.some(
      (d) => typeof d.weekIndex === 'number' && Number.isFinite(d.weekIndex)
    );

    const groupedWeeks: ExtractedMenuDay[][] = [];
    if (hasExplicitWeekIndex) {
      const byWeek = new Map<number, ExtractedMenuDay[]>();
      for (const day of validDays) {
        const wIdx = Math.max(0, Math.floor(day.weekIndex ?? 0));
        const list = byWeek.get(wIdx) ?? [];
        list.push(day);
        byWeek.set(wIdx, list);
      }
      const sortedKeys = Array.from(byWeek.keys()).sort((a, b) => a - b);
      for (const k of sortedKeys) {
        groupedWeeks.push(byWeek.get(k)!);
      }
    } else {
      // Cortar en bloques de hasta 5 días (o al detectar reinicio de día de la semana)
      let currentBlock: ExtractedMenuDay[] = [];
      let lastDowIdx = -1;
      for (const day of validDays) {
        const dowIdx = day.dayOfWeek ? DAY_OF_WEEK_INDEX[day.dayOfWeek] : -1;
        const shouldStartNewWeek =
          currentBlock.length >= 5 ||
          (dowIdx >= 0 && lastDowIdx >= 0 && dowIdx <= lastDowIdx);
        if (shouldStartNewWeek && currentBlock.length > 0) {
          groupedWeeks.push(currentBlock);
          currentBlock = [];
          lastDowIdx = -1;
        }
        currentBlock.push(day);
        if (dowIdx >= 0) lastDowIdx = dowIdx;
      }
      if (currentBlock.length > 0) {
        groupedWeeks.push(currentBlock);
      }
    }

    const totalWeeks = groupedWeeks.length;
    const effectiveConfig = normalizeSchoolCalendarConfig(calendarConfig);
    const yearsSet = new Set<number>();
    const resolveWeekMonday = (idx: number): Date => {
      if (undatedFallbackMode === 'current_week') {
        return addDays(anchorMonday, 7 * idx);
      }
      const offsetWeeks = totalWeeks - 1 - idx;
      return addDays(anchorMonday, -7 * offsetWeeks);
    };

    for (let w = 0; w < totalWeeks; w++) {
      const monday = resolveWeekMonday(w);
      yearsSet.add(monday.getFullYear());
      yearsSet.add(addDays(monday, 4).getFullYear());
    }
    const effectiveHolidays = resolveSchoolHolidaysForYears(
      { calendarConfig: effectiveConfig, holidaysByDate: existingHolidaysByDate },
      Array.from(yearsSet)
    );

    groupedWeeks.forEach((weekDays, idx) => {
      const weekMonday = resolveWeekMonday(idx);
      const weekDateKeys = DAYS_OF_WEEK.map((_, i) =>
        formatDateKey(addDays(weekMonday, i))
      );

      const allHaveDayOfWeek = weekDays.every((d) => Boolean(d.dayOfWeek));
      const usedInWeek = new Set<string>();

      if (allHaveDayOfWeek) {
        for (const day of weekDays) {
          const dIdx = DAY_OF_WEEK_INDEX[day.dayOfWeek!];
          const targetKey = weekDateKeys[dIdx];
          if (!targetKey || usedInWeek.has(targetKey)) continue;
          usedInWeek.add(targetKey);
          placements.push({ dateKey: targetKey, day });
        }
      } else {
        // Priorizar días lectivos (no festivos) de esa semana, y si sobran platos usar el resto de Lun-Vie
        const workingKeys = weekDateKeys.filter((k) => !effectiveHolidays[k]);
        const holidayKeys = weekDateKeys.filter((k) => Boolean(effectiveHolidays[k]));
        const orderedSlots = [...workingKeys, ...holidayKeys];

        weekDays.forEach((day) => {
          let targetKey: string | undefined;
          if (day.dayOfWeek) {
            const preferred = weekDateKeys[DAY_OF_WEEK_INDEX[day.dayOfWeek]];
            if (preferred && !usedInWeek.has(preferred)) {
              targetKey = preferred;
            }
          }
          if (!targetKey) {
            targetKey = orderedSlots.find((k) => !usedInWeek.has(k));
          }
          if (!targetKey) return;
          usedInWeek.add(targetKey);
          placements.push({ dateKey: targetKey, day });
        });
      }
    });
  }

  placements.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const dateRangeLabel =
    placements.length > 0
      ? formatWeekRangeLabel(
          parseDateKey(placements[0].dateKey),
          parseDateKey(placements[placements.length - 1].dateKey)
        )
      : '';

  return {
    placements,
    usedPreviousWeekFallback:
      !useExplicitDates && undatedFallbackMode === 'previous_week',
    usedVisibleWeekFallback:
      !useExplicitDates && undatedFallbackMode === 'current_week',
    dateRangeLabel,
  };
}

/**
 * Construye el volcado atómico completo listo para guardar al crear o actualizar un colegio:
 * 1. Mapa `menusByDate` y `holidaysByDate` con las fechas reales (o semana anterior si no había fechas).
 * 2. Recetas nuevas para "Recetario y Fichas Técnicas" (reutilizando las ya existentes).
 * 3. Ingredientes nuevos para "Ingredientes" con su `productType` y precio estimado.
 */
export function buildSchoolInitialMenuImportCommit(params: {
  extractedDoc: ExtractedInitialMenuDocument;
  generatedDrafts: GeneratedRecipeDraft[];
  existingRecipes: Recipe[];
  existingIngredients: Ingredient[];
  referenceDate?: Date;
  calendarConfig?: Partial<SchoolCalendarConfig> | null;
  undatedFallbackMode?: UndatedMenuFallbackMode;
  existingHolidaysByDate?: Record<string, HolidayEntry>;
  idTimestamp?: number;
}): SchoolInitialMenuImportPayload {
  const {
    extractedDoc,
    generatedDrafts,
    existingRecipes,
    existingIngredients,
    referenceDate = new Date(),
    calendarConfig,
    undatedFallbackMode = 'previous_week',
    existingHolidaysByDate,
    idTimestamp = Date.now(),
  } = params;

  const recipeCommit = buildRecipeImportCommit(
    generatedDrafts.map((d) => ({ ...d, selected: true })),
    existingIngredients,
    idTimestamp
  );

  // Construir mapa combinado (recetas existentes + recién creadas) para enlazar cada celda del calendario
  const allRecipesPool: Recipe[] = [...existingRecipes, ...recipeCommit.newRecipes];

  // Índice adicional desde el nombre original del plato en el documento -> receta creada
  const createdBySourceKey = new Map<string, Recipe>();
  generatedDrafts.forEach((draft) => {
    const matchedCreated = recipeCommit.newRecipes.find(
      (r) => normalizeDishNameKey(r.name) === normalizeDishNameKey(draft.name)
    );
    if (matchedCreated) {
      createdBySourceKey.set(normalizeDishNameKey(draft.sourceDishName), matchedCreated);
      createdBySourceKey.set(normalizeDishNameKey(draft.name), matchedCreated);
    }
  });

  const reusedRecipeIds = new Set<string>();
  const resolveDishId = (
    rawDishName: string | undefined,
    courseHint: CourseType
  ): string | null => {
    const clean = String(rawDishName ?? '').trim();
    if (clean.length < 2) return null;
    const key = normalizeDishNameKey(clean);

    const existing = matchExistingRecipeByName(clean, existingRecipes, courseHint);
    if (existing) {
      reusedRecipeIds.add(existing.id);
      return existing.id;
    }

    const fromSource = createdBySourceKey.get(key);
    if (fromSource) return fromSource.id;

    const fromAll = matchExistingRecipeByName(clean, allRecipesPool, courseHint);
    return fromAll?.id ?? null;
  };

  const {
    placements,
    usedPreviousWeekFallback,
    usedVisibleWeekFallback,
    dateRangeLabel,
  } = resolveExtractedMenuDayDates(extractedDoc, referenceDate, calendarConfig, {
    undatedFallbackMode,
    existingHolidaysByDate,
  });

  const menusByDate: Record<string, DayMenu> = {};
  const holidaysByDate: Record<string, HolidayEntry> = {};
  let plannedDaysCount = 0;

  for (const { dateKey, day } of placements) {
    if (day.isHoliday) {
      holidaysByDate[dateKey] = {
        type: 'festivo',
        reason: day.holidayReason?.trim() || 'Festivo',
        source: 'manual',
      };
      continue;
    }

    const normalizedDay = normalizeExtractedMenuDaySideDish(day);
    const primeroId = resolveDishId(normalizedDay.primero, 'Primero');
    const segundoId = resolveDishId(normalizedDay.segundo, 'Segundo');
    const guarnicionId = resolveDishId(normalizedDay.guarnicion, 'Guarnición');
    const postreId = resolveDishId(normalizedDay.postre, 'Postre');

    if (primeroId || segundoId || guarnicionId || postreId) {
      menusByDate[dateKey] = {
        primeroId,
        segundoId,
        guarnicionId,
        postreId,
      };
      plannedDaysCount += 1;
    }
  }

  return {
    fileName: extractedDoc.fileName,
    summary: extractedDoc.summary,
    usedPreviousWeekFallback,
    usedVisibleWeekFallback,
    dateRangeLabel,
    plannedDaysCount,
    menusByDate,
    holidaysByDate,
    newRecipes: recipeCommit.newRecipes,
    reusedRecipesCount: reusedRecipeIds.size,
    newIngredients: recipeCommit.newIngredients,
    createdIngredientNames: recipeCommit.createdIngredientNames,
    matchedIngredientCount: recipeCommit.matchedIngredientCount,
  };
}
