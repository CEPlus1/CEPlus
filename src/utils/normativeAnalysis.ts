import {
  AnalyzedNormativeRuleDraft,
  RegulatoryRule,
} from '../types';
import { formatEuro } from './calculations';

export interface ReviewableNormativeRule {
  tempId: string;
  selected: boolean;
  matchType: 'new' | 'update';
  matchedRuleId?: string;
  matchedRuleName?: string;
  draft: AnalyzedNormativeRuleDraft;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function groupsOverlap(
  a?: string[],
  b?: string[]
): boolean {
  if (!a || !b || a.length === 0 || b.length === 0) return false;
  const setB = new Set(b);
  return a.some((item) => setB.has(item));
}

function findMatchingExistingRule(
  draft: AnalyzedNormativeRuleDraft,
  existingRules: RegulatoryRule[],
  alreadyMatchedIds: Set<string>
): RegulatoryRule | undefined {
  const candidates = existingRules.filter((r) => !alreadyMatchedIds.has(r.id));

  // 1. Coincidencia semántica directa por tipo + criterio específico
  for (const rule of candidates) {
    if (rule.kind !== draft.kind) continue;

    if (
      draft.kind === 'fish_frequency' ||
      draft.kind === 'no_consecutive_group' ||
      draft.kind === 'max_average_cost'
    ) {
      return rule;
    }

    if (
      draft.kind === 'sourcing_percentage' &&
      rule.sourcingMetric &&
      draft.sourcingMetric &&
      rule.sourcingMetric === draft.sourcingMetric
    ) {
      return rule;
    }

    if (
      draft.kind === 'technique_frequency' &&
      rule.targetTechnique &&
      draft.targetTechnique &&
      rule.targetTechnique === draft.targetTechnique
    ) {
      return rule;
    }

    if (
      (draft.kind === 'group_frequency' || draft.kind === 'dessert_group_frequency') &&
      groupsOverlap(rule.targetGroups, draft.targetGroups)
    ) {
      return rule;
    }
  }

  // 2. Coincidencia por nombre normalizado similar
  const normDraftName = normalizeText(draft.name);
  if (normDraftName.length >= 4) {
    for (const rule of candidates) {
      const normRuleName = normalizeText(rule.name);
      if (
        normRuleName === normDraftName ||
        (normRuleName.length >= 6 &&
          (normRuleName.includes(normDraftName) || normDraftName.includes(normRuleName)))
      ) {
        return rule;
      }
    }
  }

  return undefined;
}

/**
 * Cruza las reglas extraídas por la IA con las reglas actuales del colegio activo
 * para etiquetar claramente cuáles son "Nueva" y cuáles "Actualiza existente".
 */
export function matchDraftRulesWithExisting(
  drafts: AnalyzedNormativeRuleDraft[],
  existingRules: RegulatoryRule[]
): ReviewableNormativeRule[] {
  const alreadyMatched = new Set<string>();

  return drafts.map((draft, idx) => {
    const matched = findMatchingExistingRule(draft, existingRules, alreadyMatched);
    if (matched) {
      alreadyMatched.add(matched.id);
      const isFreqKind =
        draft.kind === 'group_frequency' ||
        draft.kind === 'fish_frequency' ||
        draft.kind === 'technique_frequency' ||
        draft.kind === 'dessert_group_frequency';
      const normalizedDraft = { ...draft };
      if (isFreqKind && normalizedDraft.min === undefined && normalizedDraft.max === undefined) {
        normalizedDraft.min = matched.min;
        normalizedDraft.max = matched.max;
      }
      return {
        tempId: draft.tempId || `draft-${idx + 1}`,
        selected: true,
        matchType: 'update',
        matchedRuleId: matched.id,
        matchedRuleName: matched.name,
        draft: normalizedDraft,
      };
    }

    return {
      tempId: draft.tempId || `draft-${idx + 1}`,
      selected: true,
      matchType: 'new',
      draft: { ...draft },
    };
  });
}

/**
 * Resumen legible del objetivo numérico o técnico de una regla para revisión y Audit Log.
 */
export function formatRuleTargetSummary(
  rule: Pick<
    RegulatoryRule,
    | 'kind'
    | 'period'
    | 'courseScope'
    | 'carbBase'
    | 'min'
    | 'max'
    | 'maxCostEuro'
    | 'sourcingMetric'
    | 'minPercent'
    | 'targetGroups'
    | 'targetTechnique'
    | 'requiredSubGroup'
    | 'minSubGroupCount'
    | 'guidelineNotes'
  >
): string {
  const periodSuffix = rule.period === 'mensual' ? '/mes' : '/sem';

  switch (rule.kind) {
    case 'sourcing_percentage': {
      const metric =
        rule.sourcingMetric === 'organic'
          ? 'Producto ecológico'
          : 'Producto local / Km 0';
      return `${metric}: mín. ${rule.minPercent ?? 45}%`;
    }
    case 'max_average_cost':
      return `Coste medio máx. ${formatEuro(rule.maxCostEuro ?? 2.5)}/plaza`;
    case 'no_consecutive_group':
      return 'Sin repetir grupo principal en días seguidos';
    case 'no_same_day_duplicate':
      return 'Sin duplicar grupo proteico ni hidrato entre 1.º y 2.º plato';
    case 'daily_vegetables':
      return 'Verduras diarias en 1.º y 2.º plato (5 días/sem)';
    case 'processed_meat_limit':
      return `Carnes procesadas / ultraprocesados: máx. ${rule.max ?? 0}${periodSuffix}`;
    case 'carb_base_frequency': {
      const carbNames: Record<string, string> = {
        pasta: 'Pasta',
        arroz: 'Arroz',
        papa: 'Papa',
        batata: 'Batata',
      };
      const label = carbNames[rule.carbBase ?? 'pasta'] ?? 'Hidrato';
      if (rule.min !== undefined && rule.max !== undefined && rule.min === rule.max) {
        return `${label} (1.º): ${rule.min}${periodSuffix}`;
      }
      if (rule.min !== undefined && rule.max !== undefined) {
        return `${label} (1.º): ${rule.min}–${rule.max}${periodSuffix}`;
      }
      return `${label} (1.º): 1${periodSuffix}`;
    }
    case 'hygiene_guideline':
      return rule.guidelineNotes?.trim() || 'Directriz higiénico-sanitaria / APPCC';
    case 'fish_frequency': {
      const base =
        rule.min !== undefined && rule.max !== undefined
          ? `${rule.min}–${rule.max}${periodSuffix}`
          : rule.min !== undefined
            ? `Mín. ${rule.min}${periodSuffix}`
            : `Máx. ${rule.max ?? 3}${periodSuffix}`;
      const sub =
        rule.minSubGroupCount && rule.minSubGroupCount > 0
          ? ` (mín. ${rule.minSubGroupCount} ${rule.requiredSubGroup ?? 'Pescado azul'})`
          : '';
      return `${base}${sub}`;
    }
    case 'technique_frequency': {
      const tech = rule.targetTechnique ?? 'Fritura';
      if (rule.max !== undefined && (rule.min === undefined || rule.min === 0)) {
        return `${tech}: máx. ${rule.max}${periodSuffix}`;
      }
      if (rule.min !== undefined && rule.max !== undefined) {
        return `${tech}: ${rule.min}–${rule.max}${periodSuffix}`;
      }
      if (rule.min !== undefined) {
        return `${tech}: mín. ${rule.min}${periodSuffix}`;
      }
      return `${tech}: máx. 1${periodSuffix}`;
    }
    case 'group_frequency':
    case 'dessert_group_frequency': {
      const groups = (rule.targetGroups ?? []).join(' / ') || 'Grupo nutricional';
      const scopeTag =
        rule.courseScope === 'Primero'
          ? ' (1.º)'
          : rule.courseScope === 'Segundo'
            ? ' (2.º)'
            : rule.courseScope === 'Ambos'
              ? ' (1.º + 2.º)'
              : '';
      if (rule.min !== undefined && rule.max !== undefined) {
        return rule.min === rule.max
          ? `${groups}${scopeTag}: ${rule.min}${periodSuffix}`
          : `${groups}${scopeTag}: ${rule.min}–${rule.max}${periodSuffix}`;
      }
      if (rule.min !== undefined) {
        return `${groups}${scopeTag}: mín. ${rule.min}${periodSuffix}`;
      }
      if (rule.max !== undefined) {
        return `${groups}${scopeTag}: máx. ${rule.max}${periodSuffix}`;
      }
      return `${groups}${scopeTag}`;
    }
  }
}

/**
 * Aplica al catálogo normativo del colegio activo las reglas aprobadas en la pantalla de revisión,
 * preservando IDs en actualizaciones y generando registros limpios para el Audit Log.
 */
export function mergeApprovedNormativeRules(
  existingRules: RegulatoryRule[],
  reviewed: ReviewableNormativeRule[],
  programName: string
): {
  nextRules: RegulatoryRule[];
  addedCount: number;
  updatedCount: number;
  changeDetails: string[];
  updatedBudgetEuro?: number;
} {
  const selected = reviewed.filter((item) => item.selected);
  const nextRules: RegulatoryRule[] = existingRules.map((r) => ({ ...r }));
  let addedCount = 0;
  let updatedCount = 0;
  const changeDetails: string[] = [];
  let updatedBudgetEuro: number | undefined;

  selected.forEach((item, idx) => {
    const d = item.draft;
    const sanitizedName = d.name.trim() || 'Regla normativa importada';
    const sanitizedDesc = d.description.trim() || sanitizedName;

    if (item.matchType === 'update' && item.matchedRuleId) {
      const existingIdx = nextRules.findIndex((r) => r.id === item.matchedRuleId);
      if (existingIdx >= 0) {
        const prev = nextRules[existingIdx];
        const prevSummary = formatRuleTargetSummary(prev);
        const updatedRule: RegulatoryRule = {
          ...prev,
          name: sanitizedName,
          description: sanitizedDesc,
          enabled: true,
          period: d.period,
          kind: d.kind,
          targetGroups: d.targetGroups ?? prev.targetGroups,
          requiredSubGroup: d.requiredSubGroup ?? prev.requiredSubGroup,
          minSubGroupCount: d.minSubGroupCount ?? prev.minSubGroupCount,
          targetTechnique: d.targetTechnique ?? prev.targetTechnique,
          min: d.min !== undefined ? d.min : d.max !== undefined ? undefined : prev.min,
          max: d.max !== undefined ? d.max : d.min !== undefined ? undefined : prev.max,
          maxCostEuro: d.maxCostEuro ?? prev.maxCostEuro,
          sourcingMetric: d.sourcingMetric ?? prev.sourcingMetric,
          minPercent: d.minPercent ?? prev.minPercent,
          guidelineNotes: d.guidelineNotes ?? prev.guidelineNotes,
          sourceDocument: programName,
        };
        nextRules[existingIdx] = updatedRule;
        updatedCount += 1;
        const nextSummary = formatRuleTargetSummary(updatedRule);
        changeDetails.push(
          `Actualizada "${updatedRule.name}": ${prevSummary} → ${nextSummary}`
        );
        if (updatedRule.kind === 'max_average_cost' && updatedRule.maxCostEuro !== undefined) {
          updatedBudgetEuro = updatedRule.maxCostEuro;
        }
        return;
      }
    }

    const newRule: RegulatoryRule = {
      id: `rule-doc-${Date.now()}-${idx + 1}`,
      name: sanitizedName,
      description: sanitizedDesc,
      enabled: true,
      period: d.period,
      kind: d.kind,
      targetGroups: d.targetGroups,
      requiredSubGroup: d.requiredSubGroup,
      minSubGroupCount: d.minSubGroupCount,
      targetTechnique: d.targetTechnique,
      min: d.min,
      max: d.max,
      maxCostEuro: d.maxCostEuro,
      sourcingMetric: d.sourcingMetric,
      minPercent: d.minPercent,
      guidelineNotes: d.guidelineNotes,
      sourceDocument: programName,
    };

    nextRules.push(newRule);
    addedCount += 1;
    changeDetails.push(
      `Nueva regla "${newRule.name}": ${formatRuleTargetSummary(newRule)}`
    );
    if (newRule.kind === 'max_average_cost' && newRule.maxCostEuro !== undefined) {
      updatedBudgetEuro = newRule.maxCostEuro;
    }
  });

  return {
    nextRules,
    addedCount,
    updatedCount,
    changeDetails,
    updatedBudgetEuro,
  };
}
