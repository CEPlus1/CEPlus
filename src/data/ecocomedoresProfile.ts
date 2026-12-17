import {
  CarbBaseType,
  NormativeProfileId,
  RegulatoryRule,
  SeasonalWheelId,
} from '../types';

export interface SeasonalWheelConfig {
  id: SeasonalWheelId;
  label: string;
  monthsLabel: string;
  cycleWeeks: number;
  description: string;
}

export interface TablaMadreRow {
  category:
    | 'Verduras y hortalizas'
    | 'Hidratos complejos (1.er plato)'
    | 'Proteínas (2.º plato)'
    | 'Postres'
    | 'Grasa culinaria';
  item: string;
  frequency: string;
  detail: string;
}

export const ECOCOMEDORES_SOURCE_LABEL =
  'Ecocomedores de Canarias (Guía Canarias / Perseo / ALIPA)';

export const SEASONAL_WHEELS: Record<SeasonalWheelId, SeasonalWheelConfig> = {
  frio: {
    id: 'frio',
    label: 'Rueda de Frío',
    monthsLabel: 'Noviembre – Febrero/Marzo',
    cycleWeeks: 4,
    description: 'Ciclo de 4 semanas adaptado a productos de otoño e invierno.',
  },
  calor: {
    id: 'calor',
    label: 'Rueda de Calor',
    monthsLabel: 'Marzo – Junio y Septiembre – Octubre',
    cycleWeeks: 6,
    description: 'Ciclo de 6 semanas adaptado a productos de primavera y verano.',
  },
};

export const ECOCOMEDORES_CANARIAS_PROFILE = {
  id: 'ecocomedores_canarias' as NormativeProfileId,
  name: ECOCOMEDORES_SOURCE_LABEL,
  shortName: 'Ecocomedores de Canarias',
  subtitle: 'Tabla Madre de Frecuencias Semanales — Normativa Sanitaria (Guía Canarias / Perseo / ALIPA)',
  wheels: SEASONAL_WHEELS,
  tablaMadreRows: [
    {
      category: 'Verduras y hortalizas',
      item: 'Verduras y hortalizas no feculentas',
      frequency: '5 días/sem (diaria)',
      detail:
        'Presencia tanto en 1.er plato como en 2.º plato o guarnición (mín. 2 aportes diarios de vegetales según Plato de Harvard / ALIPA).',
    },
    {
      category: 'Hidratos complejos (1.er plato)',
      item: 'Pasta',
      frequency: '1 ración/sem',
      detail: 'Base de 1.er plato (preferentemente integral).',
    },
    {
      category: 'Hidratos complejos (1.er plato)',
      item: 'Arroz',
      frequency: '1 ración/sem',
      detail: 'Base de 1.er plato (preferentemente integral).',
    },
    {
      category: 'Hidratos complejos (1.er plato)',
      item: 'Papa',
      frequency: '1 ración/sem',
      detail: 'Base de 1.er plato.',
    },
    {
      category: 'Hidratos complejos (1.er plato)',
      item: 'Batata',
      frequency: '1 ración/sem',
      detail: 'Base de 1.er plato.',
    },
    {
      category: 'Hidratos complejos (1.er plato)',
      item: 'Legumbre (como 1.er plato)',
      frequency: '1 ración/sem',
      detail: 'Potajes, cremas o guisos de legumbre en 1.er plato.',
    },
    {
      category: 'Proteínas (2.º plato)',
      item: 'Legumbres (como 2.º plato)',
      frequency: '1–2 raciones/sem',
      detail: 'Alcanzando 2–3 raciones semanales totales de legumbre entre 1.º y 2.º.',
    },
    {
      category: 'Proteínas (2.º plato)',
      item: 'Pescado (blanco y azul)',
      frequency: '1–2 raciones/sem',
      detail: 'Alternando pescado blanco y azul en 2.º plato.',
    },
    {
      category: 'Proteínas (2.º plato)',
      item: 'Huevo',
      frequency: '1 ración/sem',
      detail: 'Tortillas al horno, revueltos o preparaciones saludables en 2.º plato.',
    },
    {
      category: 'Proteínas (2.º plato)',
      item: 'Carne blanca (pollo, pavo, conejo)',
      frequency: '0–1 ración/sem',
      detail: 'Cortes magros en elaboraciones al horno, plancha o guiso suave.',
    },
    {
      category: 'Proteínas (2.º plato)',
      item: 'Carne roja (ternera, cerdo)',
      frequency: '0–1 ración/sem',
      detail: 'Límite estricto: nunca más de 1 ración semanal en promedio.',
    },
    {
      category: 'Proteínas (2.º plato)',
      item: 'Carnes procesadas / ultraprocesados',
      frequency: '0 raciones/sem',
      detail: 'Evitar embutidos, salchichas, nuggets, fiambres y precocinados.',
    },
    {
      category: 'Postres',
      item: 'Fruta fresca de temporada',
      frequency: '4–5 días/sem',
      detail: 'Pieza entera o troceada de fruta fresca de temporada.',
    },
    {
      category: 'Postres',
      item: 'Lácteo (Yogur natural)',
      frequency: '1 día/sem',
      detail: 'Yogur natural sin azúcares añadidos (opcionalmente acompañado de fruta).',
    },
    {
      category: 'Grasa culinaria',
      item: 'Aceite de oliva virgen extra (AOVE)',
      frequency: 'Uso exclusivo principal',
      detail: 'Grasa culinaria principal tanto para aliños en crudo como para cocinado.',
    },
  ] as TablaMadreRow[],
};

export const CARB_BASE_LABELS: Record<CarbBaseType, string> = {
  pasta: 'Pasta',
  arroz: 'Arroz',
  papa: 'Papa',
  batata: 'Batata',
};

/**
 * Devuelve la duración en semanas del ciclo según la rueda estacional activa.
 */
export function getSeasonalWheelCycleWeeks(wheel?: SeasonalWheelId): number {
  return wheel === 'frio'
    ? SEASONAL_WHEELS.frio.cycleWeeks
    : SEASONAL_WHEELS.calor.cycleWeeks;
}

/**
 * Sugiere la rueda estacional por defecto según el mes actual del calendario
 * (Noviembre–Febrero -> Rueda de Frío; Marzo–Octubre -> Rueda de Calor).
 */
export function getDefaultSeasonalWheelForDate(date: Date = new Date()): SeasonalWheelId {
  const month = date.getMonth() + 1; // 1..12
  return month === 11 || month === 12 || month === 1 || month === 2
    ? 'frio'
    : 'calor';
}

/**
 * Genera el conjunto oficial completo de reglas de la
 * "Tabla Madre de Frecuencias — Ecocomedores de Canarias (Normativa Sanitaria)".
 */
export function createEcocomedoresCanariasRules(
  maxDailyBudget = 2.5
): RegulatoryRule[] {
  const safeBudget =
    Number.isFinite(maxDailyBudget) && maxDailyBudget > 0 ? maxDailyBudget : 2.5;

  return [
    {
      id: 'rule-eco-verduras-diarias',
      name: 'Verduras y hortalizas diarias (2 aportes/día)',
      description:
        'Presencia diaria de verduras y hortalizas no feculentas tanto en el 1.er plato como en el 2.º plato o guarnición (Plato de Harvard / ALIPA).',
      enabled: true,
      period: 'semanal',
      kind: 'daily_vegetables',
      min: 5,
      max: 5,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-pasta-primero',
      name: 'Hidratos 1.er plato: Pasta',
      description: '1 ración semanal de pasta como base del 1.er plato (preferentemente integral).',
      enabled: true,
      period: 'semanal',
      kind: 'carb_base_frequency',
      courseScope: 'Primero',
      carbBase: 'pasta',
      min: 1,
      max: 1,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-arroz-primero',
      name: 'Hidratos 1.er plato: Arroz',
      description: '1 ración semanal de arroz (preferentemente integral) como base del 1.er plato.',
      enabled: true,
      period: 'semanal',
      kind: 'carb_base_frequency',
      courseScope: 'Primero',
      carbBase: 'arroz',
      min: 1,
      max: 1,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-papa-primero',
      name: 'Hidratos 1.er plato: Papa',
      description: '1 ración semanal de papa como base del 1.er plato.',
      enabled: true,
      period: 'semanal',
      kind: 'carb_base_frequency',
      courseScope: 'Primero',
      carbBase: 'papa',
      min: 1,
      max: 1,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-batata-primero',
      name: 'Hidratos 1.er plato: Batata',
      description: '1 ración semanal de batata como base del 1.er plato.',
      enabled: true,
      period: 'semanal',
      kind: 'carb_base_frequency',
      courseScope: 'Primero',
      carbBase: 'batata',
      min: 1,
      max: 1,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-legumbre-primero',
      name: 'Legumbre como 1.er plato',
      description: '1 ración semanal de legumbre como base del 1.er plato.',
      enabled: true,
      period: 'semanal',
      kind: 'group_frequency',
      courseScope: 'Primero',
      targetGroups: ['Legumbre'],
      min: 1,
      max: 1,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-legumbre-segundo',
      name: 'Legumbres como 2.º plato',
      description: '1 a 2 raciones semanales de legumbres como base proteica del 2.º plato.',
      enabled: true,
      period: 'semanal',
      kind: 'group_frequency',
      courseScope: 'Segundo',
      targetGroups: ['Legumbre'],
      min: 1,
      max: 2,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-legumbre-total',
      name: 'Total semanal de legumbres (1.º + 2.º)',
      description:
        'Alcanza de 2 a 3 raciones semanales totales de legumbre combinando primeros y segundos platos.',
      enabled: true,
      period: 'semanal',
      kind: 'group_frequency',
      courseScope: 'Ambos',
      targetGroups: ['Legumbre'],
      min: 2,
      max: 3,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-pescado',
      name: 'Pescado (blanco y azul) en 2.º plato',
      description: '1 a 2 raciones semanales de pescado (blanco y azul) como proteína principal.',
      enabled: true,
      period: 'semanal',
      kind: 'fish_frequency',
      courseScope: 'Segundo',
      targetGroups: ['Pescado azul', 'Pescado blanco'],
      requiredSubGroup: 'Pescado azul',
      minSubGroupCount: 0,
      min: 1,
      max: 2,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-huevo',
      name: 'Huevo en 2.º plato',
      description: '1 ración semanal de huevo como base proteica del 2.º plato.',
      enabled: true,
      period: 'semanal',
      kind: 'group_frequency',
      courseScope: 'Segundo',
      targetGroups: ['Huevo'],
      min: 1,
      max: 1,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-carne-blanca',
      name: 'Carne blanca (pollo, pavo, conejo)',
      description: '0 a 1 ración semanal de carne blanca en 2.º plato.',
      enabled: true,
      period: 'semanal',
      kind: 'group_frequency',
      courseScope: 'Segundo',
      targetGroups: ['Carne blanca'],
      min: 0,
      max: 1,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-carne-roja',
      name: 'Carne roja (ternera, cerdo) — límite estricto',
      description:
        '0 a 1 ración semanal como límite estricto; nunca superar 1 ración semanal en promedio.',
      enabled: true,
      period: 'semanal',
      kind: 'group_frequency',
      courseScope: 'Segundo',
      targetGroups: ['Carne roja'],
      min: 0,
      max: 1,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-procesados',
      name: 'Carnes procesadas y ultraprocesados (0 raciones)',
      description:
        'Evitar por completo carnes procesadas, embutidos, salchichas, nuggets, fiambres y ultraprocesados.',
      enabled: true,
      period: 'semanal',
      kind: 'processed_meat_limit',
      min: 0,
      max: 0,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-no-duplicar-dia',
      name: 'No duplicar proteína ni hidrato en el mismo día',
      description:
        'Verifica que ningún día lectivo repita el mismo grupo proteico ni la misma base de hidrato de carbono entre 1.er y 2.º plato.',
      enabled: true,
      period: 'semanal',
      kind: 'no_same_day_duplicate',
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-fruta',
      name: 'Fruta fresca de temporada (postre)',
      description: '4 a 5 días a la semana de fruta fresca de temporada como postre.',
      enabled: true,
      period: 'semanal',
      kind: 'dessert_group_frequency',
      targetGroups: ['Fruta'],
      min: 4,
      max: 5,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-lacteo',
      name: 'Lácteo (Yogur natural de postre)',
      description:
        '1 día a la semana de yogur natural sin azúcar (opcionalmente acompañado de fruta); máximo 1 lácteo semanal.',
      enabled: true,
      period: 'semanal',
      kind: 'dessert_group_frequency',
      targetGroups: ['Lácteo'],
      min: 0,
      max: 1,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-no-consecutivos',
      name: 'Sin repetir grupo ni base de hidrato en días seguidos',
      description:
        'Evita repetir el mismo grupo proteico o la misma base de hidrato complejo en dos días lectivos consecutivos.',
      enabled: true,
      period: 'semanal',
      kind: 'no_consecutive_group',
      distinguishCarbBases: true,
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-eco-aove',
      name: 'Grasa culinaria: Aceite de oliva virgen extra (AOVE)',
      description:
        'Utilizar aceite de oliva virgen extra (AOVE) como grasa culinaria principal en cocinados y aliños.',
      enabled: true,
      period: 'semanal',
      kind: 'hygiene_guideline',
      guidelineNotes:
        'Aceite de oliva virgen extra (AOVE) como única grasa culinaria principal para cocinar y aliñar en crudo.',
      sourceDocument: ECOCOMEDORES_SOURCE_LABEL,
    },
    {
      id: 'rule-coste-max',
      name: 'Coste máximo medio por menú/día',
      description: 'Control presupuestario del coste medio de materia prima por menú diario.',
      enabled: true,
      period: 'semanal',
      kind: 'max_average_cost',
      maxCostEuro: safeBudget,
    },
  ];
}

/**
 * Detecta si el conjunto de reglas actual corresponde al perfil Ecocomedores de Canarias.
 */
export function inferNormativeProfileIdFromRules(
  rules: RegulatoryRule[],
  explicitProfileId?: NormativeProfileId
): NormativeProfileId {
  if (explicitProfileId) return explicitProfileId;
  const hasEcoRule = rules.some(
    (r) =>
      r.id.startsWith('rule-eco-') ||
      r.kind === 'daily_vegetables' ||
      r.kind === 'carb_base_frequency'
  );
  return hasEcoRule ? 'ecocomedores_canarias' : 'base';
}
