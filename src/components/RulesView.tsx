import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Leaf,
  MapPin,
  Plus,
  RotateCcw,
  Scale,
  ShieldCheck,
  Snowflake,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import {
  CARB_BASE_LABELS,
  ECOCOMEDORES_CANARIAS_PROFILE,
  SEASONAL_WHEELS,
} from '../data/ecocomedoresProfile';
import {
  CULINARY_TECHNIQUES,
  CulinaryTechnique,
  NUTRITIONAL_GROUPS,
  NormativeDocumentRecord,
  NormativeHygieneGuideline,
  NormativeProfileId,
  NutritionalGroup,
  RegulatoryRule,
  RuleCourseScope,
  RulePeriod,
  SeasonalWheelId,
  SourcingMetric,
} from '../types';
import { ReviewableNormativeRule } from '../utils/normativeAnalysis';
import { NormativeDocumentImporter } from './NormativeDocumentImporter';

interface RulesViewProps {
  schoolName: string;
  rules: RegulatoryRule[];
  activeProfileId: NormativeProfileId;
  seasonalWheel: SeasonalWheelId;
  normativeDocuments: NormativeDocumentRecord[];
  allowNormativePdfAI?: boolean;
  onUpdateRule: (rule: RegulatoryRule) => void;
  onAddRule: (rule: RegulatoryRule) => void;
  onDeleteRule: (id: string) => void;
  onResetDefaultRules: () => void;
  onApplyNormativeProfile: (
    profileId: NormativeProfileId,
    wheel?: SeasonalWheelId
  ) => void;
  onChangeSeasonalWheel: (wheel: SeasonalWheelId) => void;
  onApplyNormativeDocument: (params: {
    fileName: string;
    programName: string;
    summary: string;
    reviewedRules: ReviewableNormativeRule[];
    guidelines: NormativeHygieneGuideline[];
  }) => void;
}

type NewRuleKindOption =
  | 'group_frequency'
  | 'technique_frequency'
  | 'sourcing_percentage'
  | 'hygiene_guideline';

export function RulesView({
  schoolName,
  rules,
  activeProfileId,
  seasonalWheel,
  normativeDocuments,
  allowNormativePdfAI = true,
  onUpdateRule,
  onAddRule,
  onDeleteRule,
  onResetDefaultRules,
  onApplyNormativeProfile,
  onChangeSeasonalWheel,
  onApplyNormativeDocument,
}: RulesViewProps) {
  const [showTablaMadre, setShowTablaMadre] = useState(true);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newKind, setNewKind] = useState<NewRuleKindOption>('group_frequency');
  const [newPeriod, setNewPeriod] = useState<RulePeriod>('semanal');
  const [newGroup, setNewGroup] = useState<NutritionalGroup>('Verdura');
  const [newCourseScope, setNewCourseScope] = useState<'' | RuleCourseScope>('');
  const [newTechnique, setNewTechnique] = useState<CulinaryTechnique>('Horno');
  const [newSourcingMetric, setNewSourcingMetric] = useState<SourcingMetric>('local');
  const [newMinPercent, setNewMinPercent] = useState('45');
  const [newGuidelineNotes, setNewGuidelineNotes] = useState('');
  const [newMin, setNewMin] = useState('1');
  const [newMax, setNewMax] = useState('3');
  const [formError, setFormError] = useState<string | null>(null);

  const handleCreateRule = (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setFormError('Introduce un nombre descriptivo para la regla.');
      return;
    }

    if (newKind === 'sourcing_percentage') {
      const pct = Number(newMinPercent);
      if (!Number.isFinite(pct) || pct < 1 || pct > 100) {
        setFormError('El porcentaje mínimo debe estar entre 1 % y 100 %.');
        return;
      }
      const metricLabel =
        newSourcingMetric === 'organic'
          ? 'producto ecológico'
          : 'producto local / proximidad (Km 0)';
      const created: RegulatoryRule = {
        id: `rule-custom-${Date.now()}`,
        name: newName.trim(),
        description:
          newDesc.trim() ||
          `Mínimo del ${Math.round(pct)}% de compra en ${metricLabel}.`,
        enabled: true,
        period: newPeriod,
        kind: 'sourcing_percentage',
        sourcingMetric: newSourcingMetric,
        minPercent: Math.round(pct),
      };
      onAddRule(created);
      setNewName('');
      setNewDesc('');
      setFormError(null);
      setIsAddOpen(false);
      return;
    }

    if (newKind === 'hygiene_guideline') {
      const notes = newGuidelineNotes.trim() || newDesc.trim();
      if (!notes) {
        setFormError('Describe la directriz higiénico-sanitaria o APPCC.');
        return;
      }
      const created: RegulatoryRule = {
        id: `rule-custom-${Date.now()}`,
        name: newName.trim(),
        description: newDesc.trim() || notes,
        enabled: true,
        period: newPeriod,
        kind: 'hygiene_guideline',
        guidelineNotes: notes,
      };
      onAddRule(created);
      setNewName('');
      setNewDesc('');
      setNewGuidelineNotes('');
      setFormError(null);
      setIsAddOpen(false);
      return;
    }

    const min = newMin !== '' ? Math.max(0, Number(newMin)) : undefined;
    const max = newMax !== '' ? Math.max(0, Number(newMax)) : undefined;
    if (min !== undefined && max !== undefined && min > max) {
      setFormError('El mínimo no puede ser superior al máximo.');
      return;
    }

    const created: RegulatoryRule = {
      id: `rule-custom-${Date.now()}`,
      name: newName.trim(),
      description:
        newDesc.trim() ||
        `Regla personalizada (${newPeriod}) aplicada en el validador.`,
      enabled: true,
      period: newPeriod,
      kind: newKind,
      targetGroups: newKind === 'group_frequency' ? [newGroup] : undefined,
      courseScope:
        newKind === 'group_frequency' && newCourseScope
          ? newCourseScope
          : undefined,
      targetTechnique: newKind === 'technique_frequency' ? newTechnique : undefined,
      min,
      max,
    };

    onAddRule(created);
    setNewName('');
    setNewDesc('');
    setNewCourseScope('');
    setFormError(null);
    setIsAddOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Motor normativo — {schoolName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configura las reglas higiénico-sanitarias, frecuencias nutricionales, objetivos de producto local/ecológico y techo presupuestario evaluados en tiempo real.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onResetDefaultRules}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restaurar normativa base
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setIsAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Añadir regla
          </button>
        </div>
      </div>

      {/* Selector de Perfil Normativo Oficial y Ciclos Estacionales */}
      <section
        data-testid="normative-profile-section"
        className="rounded-lg border border-slate-200 bg-white overflow-hidden"
      >
        <div className="border-b border-slate-200 px-5 py-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Scale
              className="h-4 w-4 text-emerald-800 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Perfil normativo oficial
              </h2>
              <p className="text-xs text-slate-500">
                Selecciona el marco de referencia sanitario para cargar automáticamente sus frecuencias semanales y reglas de validación.
              </p>
            </div>
          </div>
          {activeProfileId === 'ecocomedores_canarias' && (
            <span className="text-xs font-mono font-semibold tabular-nums text-emerald-800 whitespace-nowrap shrink-0">
              {SEASONAL_WHEELS[seasonalWheel].label} ·{' '}
              {SEASONAL_WHEELS[seasonalWheel].cycleWeeks} semanas
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {/* Opción 1: Normativa base CEPlus */}
          <div
            data-testid="profile-option-base"
            className={`p-5 flex flex-col justify-between gap-4 transition-colors ${
              activeProfileId === 'base' ? 'bg-emerald-50/40' : 'bg-white'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Normativa base CEPlus
                </h3>
                {activeProfileId === 'base' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Perfil activo
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Frecuencias generales de comedor escolar: 2–3 legumbres, mín. 2 pescados (1 azul), 4–5 frutas frescas, máx. 1 fritura, sin repetir grupo en días seguidos y techo de coste.
              </p>
            </div>
            <div>
              <button
                type="button"
                data-testid="activate-profile-base-btn"
                disabled={activeProfileId === 'base'}
                onClick={() => onApplyNormativeProfile('base')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-default whitespace-nowrap"
              >
                {activeProfileId === 'base'
                  ? 'Perfil en uso'
                  : 'Activar normativa base'}
              </button>
            </div>
          </div>

          {/* Opción 2: Ecocomedores de Canarias */}
          <div
            data-testid="profile-option-ecocomedores"
            className={`p-5 flex flex-col justify-between gap-4 transition-colors ${
              activeProfileId === 'ecocomedores_canarias'
                ? 'bg-emerald-50/40'
                : 'bg-white'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {ECOCOMEDORES_CANARIAS_PROFILE.name}
                </h3>
                {activeProfileId === 'ecocomedores_canarias' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Perfil activo
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Tabla Madre de Frecuencias Semanales oficial: verduras diarias (2 aportes/día), 5 bases de 1.er plato (pasta, arroz, papa, batata y legumbre), proteínas equilibradas en 2.º plato, límite estricto de carne roja, 0 procesados, AOVE y control diario anti-duplicidad.
              </p>
            </div>
            <div>
              <button
                type="button"
                data-testid="activate-profile-ecocomedores-btn"
                onClick={() =>
                  onApplyNormativeProfile('ecocomedores_canarias', seasonalWheel)
                }
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  activeProfileId === 'ecocomedores_canarias'
                    ? 'border border-emerald-700 bg-white text-emerald-900 hover:bg-emerald-50'
                    : 'bg-emerald-900 text-white hover:bg-emerald-800'
                }`}
              >
                {activeProfileId === 'ecocomedores_canarias'
                  ? 'Restaurar Tabla Madre oficial'
                  : 'Activar Ecocomedores de Canarias'}
              </button>
            </div>
          </div>
        </div>

        {/* Configuración de Rueda Estacional y Tabla Madre cuando Ecocomedores está activo */}
        {activeProfileId === 'ecocomedores_canarias' && (
          <div className="border-t border-slate-200 bg-slate-50/60 px-5 py-4 space-y-4">
            <div className="flex flex-col gap-2.5">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Ciclo estacional (Rueda de menús)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Ajusta la ventana de rotación del generador automático según la estación del curso escolar.
                </p>
              </div>

              <div
                role="radiogroup"
                aria-label="Seleccionar rueda estacional de Ecocomedores de Canarias"
                className="inline-flex flex-wrap rounded-md border border-slate-300 bg-white p-0.5 self-start"
              >
                {(['frio', 'calor'] as SeasonalWheelId[]).map((wheelId) => {
                  const cfg = SEASONAL_WHEELS[wheelId];
                  const selected = seasonalWheel === wheelId;
                  return (
                    <button
                      key={wheelId}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`wheel-option-${wheelId}`}
                      onClick={() => onChangeSeasonalWheel(wheelId)}
                      className={`inline-flex items-center gap-2 rounded px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-emerald-900 font-semibold text-white'
                          : 'text-slate-700 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      {wheelId === 'frio' ? (
                        <Snowflake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{cfg.label}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          selected ? 'text-emerald-100' : 'text-slate-500'
                        }`}
                      >
                        ({cfg.cycleWeeks} sem · {cfg.monthsLabel})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tabla Madre de Frecuencias Semanales */}
            <div className="border-t border-slate-200 pt-3">
              <button
                type="button"
                data-testid="tabla-madre-toggle"
                onClick={() => setShowTablaMadre((prev) => !prev)}
                className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-800 hover:text-emerald-900"
              >
                <span>
                  Tabla Madre de Frecuencias Semanales (Lunes a Viernes) — Ecocomedores de Canarias
                </span>
                <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                  {showTablaMadre ? 'Ocultar referencia' : 'Ver tabla completa'}
                  {showTablaMadre ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
              </button>

              {showTablaMadre && (
                <div
                  data-testid="tabla-madre-table"
                  className="mt-3 overflow-x-auto rounded-md border border-slate-200 bg-white"
                >
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="px-3.5 py-2">Bloque</th>
                        <th className="px-3.5 py-2">Grupo / Alimento</th>
                        <th className="px-3.5 py-2 whitespace-nowrap">Frecuencia semanal</th>
                        <th className="px-3.5 py-2">Criterio sanitario</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ECOCOMEDORES_CANARIAS_PROFILE.tablaMadreRows.map((row) => (
                        <tr key={`${row.category}-${row.item}`} className="hover:bg-slate-50/70">
                          <td className="px-3.5 py-2 font-medium text-slate-500 whitespace-nowrap">
                            {row.category}
                          </td>
                          <td className="px-3.5 py-2 font-semibold text-slate-900">
                            {row.item}
                          </td>
                          <td className="px-3.5 py-2 font-mono font-semibold tabular-nums text-emerald-900 whitespace-nowrap">
                            {row.frequency}
                          </td>
                          <td className="px-3.5 py-2 text-slate-600">{row.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Subida y Análisis Documental + Historial de documentos aplicados */}
      {allowNormativePdfAI ? (
        <NormativeDocumentImporter
          schoolName={schoolName}
          existingRules={rules}
          normativeDocuments={normativeDocuments}
          onApplyNormativeDocument={onApplyNormativeDocument}
        />
      ) : (
        <div
          data-testid="normative-ai-disabled-notice"
          className="rounded-lg border border-slate-200 bg-slate-50 px-5 py-4 text-xs text-slate-600"
        >
          La importación y análisis automático de documentos normativos está desactivada actualmente por el administrador de la plataforma. Puedes seguir editando o añadiendo reglas manualmente.
        </div>
      )}

      {/* Lista de reglas editables */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white divide-y divide-slate-200">
        {rules.map((rule) => {
          const isRemovable =
            rule.id.startsWith('rule-custom-') || rule.id.startsWith('rule-doc-');

          return (
            <div
              key={rule.id}
              data-testid={`rule-row-${rule.id}`}
              className={`p-5 transition-colors ${
                rule.enabled ? 'bg-white' : 'bg-slate-50/70'
              }`}
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="pt-0.5">
                    <input
                      id={`toggle-${rule.id}`}
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) =>
                        onUpdateRule({ ...rule, enabled: e.target.checked })
                      }
                      aria-label={`Activar o desactivar regla ${rule.name}`}
                      className="h-4 w-4 rounded border-slate-300 accent-emerald-800 cursor-pointer"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor={`toggle-${rule.id}`}
                        className={`font-display text-sm font-semibold cursor-pointer ${
                          rule.enabled ? 'text-slate-900' : 'text-slate-500 line-through'
                        }`}
                      >
                        {rule.name}
                      </label>
                      {rule.kind === 'sourcing_percentage' && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                          {rule.sourcingMetric === 'organic' ? (
                            <>
                              <Leaf className="h-3 w-3" aria-hidden="true" />
                              Ecológico
                            </>
                          ) : (
                            <>
                              <MapPin className="h-3 w-3" aria-hidden="true" />
                              Km 0 / Local
                            </>
                          )}
                        </span>
                      )}
                      {rule.kind === 'hygiene_guideline' && (
                        <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          APPCC / Higiene
                        </span>
                      )}
                      {rule.sourceDocument && (
                        <span className="text-[11px] font-medium text-emerald-800">
                          · Origen: {rule.sourceDocument}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {rule.description}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">
                        {rule.enabled ? 'Activa' : 'Desactivada'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Ámbito {rule.period}</span>
                      {rule.courseScope && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {rule.courseScope === 'Primero'
                              ? '1.er plato'
                              : rule.courseScope === 'Segundo'
                                ? '2.º plato'
                                : rule.courseScope === 'Ambos'
                                  ? '1.er y 2.º plato'
                                  : rule.courseScope}
                          </span>
                        </>
                      )}
                      {rule.carbBase && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Base: {CARB_BASE_LABELS[rule.carbBase]}</span>
                        </>
                      )}
                      {rule.targetGroups && rule.targetGroups.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Grupos: {rule.targetGroups.join(', ')}</span>
                        </>
                      )}
                      {rule.targetTechnique && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Técnica: {rule.targetTechnique}</span>
                        </>
                      )}
                    </div>

                    {rule.kind === 'hygiene_guideline' && (
                      <div className="mt-2.5 max-w-2xl">
                        <label
                          htmlFor={`guideline-${rule.id}`}
                          className="sr-only"
                        >
                          Detalle directriz higiénico-sanitaria
                        </label>
                        <input
                          id={`guideline-${rule.id}`}
                          type="text"
                          disabled={!rule.enabled}
                          value={rule.guidelineNotes ?? rule.description}
                          onChange={(e) =>
                            onUpdateRule({
                              ...rule,
                              guidelineNotes: e.target.value,
                            })
                          }
                          className="w-full rounded-md border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-800 disabled:opacity-50 focus:border-emerald-800 focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Controles de parámetros editables */}
                <div className="flex flex-wrap items-end gap-3 shrink-0 pl-7 lg:pl-0">
                  <div>
                    <label
                      htmlFor={`period-${rule.id}`}
                      className="block text-[11px] font-medium text-slate-500 mb-1"
                    >
                      Periodicidad
                    </label>
                    <select
                      id={`period-${rule.id}`}
                      value={rule.period}
                      disabled={!rule.enabled}
                      onChange={(e) =>
                        onUpdateRule({
                          ...rule,
                          period: e.target.value as RulePeriod,
                        })
                      }
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 disabled:opacity-50 focus:border-emerald-800 focus:outline-none"
                    >
                      <option value="semanal">Semanal</option>
                      <option value="mensual">Mensual</option>
                    </select>
                  </div>

                  {rule.kind === 'sourcing_percentage' && (
                    <>
                      <div>
                        <label
                          htmlFor={`metric-${rule.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Tipo de compra
                        </label>
                        <select
                          id={`metric-${rule.id}`}
                          value={rule.sourcingMetric ?? 'local'}
                          disabled={!rule.enabled}
                          onChange={(e) =>
                            onUpdateRule({
                              ...rule,
                              sourcingMetric: e.target.value as SourcingMetric,
                            })
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 disabled:opacity-50 focus:border-emerald-800 focus:outline-none"
                        >
                          <option value="local">Local / Km 0</option>
                          <option value="organic">Ecológico</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor={`pct-${rule.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Mínimo (%)
                        </label>
                        <input
                          id={`pct-${rule.id}`}
                          type="number"
                          min="1"
                          max="100"
                          disabled={!rule.enabled}
                          value={rule.minPercent ?? 45}
                          onChange={(e) =>
                            onUpdateRule({
                              ...rule,
                              minPercent: Math.min(
                                100,
                                Math.max(1, Number(e.target.value) || 1)
                              ),
                            })
                          }
                          className="w-20 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 disabled:opacity-50 focus:border-emerald-800 focus:outline-none"
                        />
                      </div>
                    </>
                  )}

                  {rule.kind === 'max_average_cost' && (
                    <div>
                      <label
                        htmlFor={`cost-${rule.id}`}
                        className="block text-[11px] font-medium text-slate-500 mb-1"
                      >
                        Coste máx. (€/día)
                      </label>
                      <input
                        id={`cost-${rule.id}`}
                        type="number"
                        step="0.05"
                        min="0.50"
                        max="15"
                        disabled={!rule.enabled}
                        value={rule.maxCostEuro ?? 2.5}
                        onChange={(e) =>
                          onUpdateRule({
                            ...rule,
                            maxCostEuro: Math.max(0.1, Number(e.target.value) || 0),
                          })
                        }
                        className="w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 disabled:opacity-50 focus:border-emerald-800 focus:outline-none"
                      />
                    </div>
                  )}

                  {(rule.kind === 'group_frequency' ||
                    rule.kind === 'fish_frequency' ||
                    rule.kind === 'technique_frequency' ||
                    rule.kind === 'dessert_group_frequency' ||
                    rule.kind === 'carb_base_frequency' ||
                    rule.kind === 'daily_vegetables' ||
                    rule.kind === 'processed_meat_limit') && (
                    <>
                      <div>
                        <label
                          htmlFor={`min-${rule.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Mínimo
                        </label>
                        <input
                          id={`min-${rule.id}`}
                          type="number"
                          min="0"
                          max={rule.period === 'mensual' ? 20 : 5}
                          disabled={!rule.enabled}
                          placeholder="—"
                          value={rule.min ?? ''}
                          onChange={(e) =>
                            onUpdateRule({
                              ...rule,
                              min:
                                e.target.value === ''
                                  ? undefined
                                  : Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-16 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 disabled:opacity-50 focus:border-emerald-800 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`max-${rule.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Máximo
                        </label>
                        <input
                          id={`max-${rule.id}`}
                          type="number"
                          min="0"
                          max={rule.period === 'mensual' ? 20 : 5}
                          disabled={!rule.enabled}
                          placeholder="—"
                          value={rule.max ?? ''}
                          onChange={(e) =>
                            onUpdateRule({
                              ...rule,
                              max:
                                e.target.value === ''
                                  ? undefined
                                  : Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-16 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 disabled:opacity-50 focus:border-emerald-800 focus:outline-none"
                        />
                      </div>
                    </>
                  )}

                  {rule.kind === 'fish_frequency' && (
                    <div>
                      <label
                        htmlFor={`sub-${rule.id}`}
                        className="block text-[11px] font-medium text-slate-500 mb-1"
                      >
                        Mín. azul
                      </label>
                      <input
                        id={`sub-${rule.id}`}
                        type="number"
                        min="0"
                        max="5"
                        disabled={!rule.enabled}
                        value={rule.minSubGroupCount ?? 1}
                        onChange={(e) =>
                          onUpdateRule({
                            ...rule,
                            minSubGroupCount: Math.max(
                              0,
                              Number(e.target.value) || 0
                            ),
                          })
                        }
                        className="w-16 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-900 disabled:opacity-50 focus:border-emerald-800 focus:outline-none"
                      />
                    </div>
                  )}

                  {isRemovable && (
                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule.id)}
                      aria-label={`Eliminar regla '${rule.name}'`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal para añadir una regla personalizada */}
      {isAddOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rule-modal-title"
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2
                id="rule-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                Nueva regla normativa
              </h2>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                aria-label="Cerrar diálogo de nueva regla"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRule} className="space-y-4 p-6">
              {formError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="new-rule-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nombre de la regla *
                </label>
                <input
                  id="new-rule-name"
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Mínimo 45% de compra local (Ecocomedores)"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-rule-desc"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Descripción
                </label>
                <input
                  id="new-rule-desc"
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Ej. Porcentaje mínimo exigido por el programa del centro"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="new-rule-kind"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Tipo de criterio
                  </label>
                  <select
                    id="new-rule-kind"
                    value={newKind}
                    onChange={(e) =>
                      setNewKind(e.target.value as NewRuleKindOption)
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="group_frequency">Grupo nutricional</option>
                    <option value="technique_frequency">Técnica culinaria</option>
                    <option value="sourcing_percentage">
                      Proximidad (Km 0) / Ecológico (%)
                    </option>
                    <option value="hygiene_guideline">
                      Directriz APPCC / Higiene
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="new-rule-period"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Periodicidad
                  </label>
                  <select
                    id="new-rule-period"
                    value={newPeriod}
                    onChange={(e) => setNewPeriod(e.target.value as RulePeriod)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="semanal">Semanal</option>
                    <option value="mensual">Mensual</option>
                  </select>
                </div>
              </div>

              {newKind === 'sourcing_percentage' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="new-rule-sourcing"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Criterio de origen
                    </label>
                    <select
                      id="new-rule-sourcing"
                      value={newSourcingMetric}
                      onChange={(e) =>
                        setNewSourcingMetric(e.target.value as SourcingMetric)
                      }
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
                    >
                      <option value="local">Producto Local / Proximidad (Km 0)</option>
                      <option value="organic">Producto Ecológico</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="new-rule-min-pct"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Porcentaje mínimo (%)
                    </label>
                    <input
                      id="new-rule-min-pct"
                      type="number"
                      min="1"
                      max="100"
                      value={newMinPercent}
                      onChange={(e) => setNewMinPercent(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-right font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>
              ) : newKind === 'hygiene_guideline' ? (
                <div>
                  <label
                    htmlFor="new-rule-guideline"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Directriz obligatoria (APPCC / sal / azúcar / técnica) *
                  </label>
                  <textarea
                    id="new-rule-guideline"
                    rows={3}
                    value={newGuidelineNotes}
                    onChange={(e) => setNewGuidelineNotes(e.target.value)}
                    placeholder="Ej. Mantener platos calientes por encima de 65 °C y limitar sal yodada a < 2 g/ración."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="new-rule-target"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {newKind === 'group_frequency' ? 'Grupo' : 'Técnica'}
                    </label>
                    {newKind === 'group_frequency' ? (
                      <select
                        id="new-rule-target"
                        value={newGroup}
                        onChange={(e) =>
                          setNewGroup(e.target.value as NutritionalGroup)
                        }
                        className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
                      >
                        {NUTRITIONAL_GROUPS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        id="new-rule-target"
                        value={newTechnique}
                        onChange={(e) =>
                          setNewTechnique(e.target.value as CulinaryTechnique)
                        }
                        className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
                      >
                        {CULINARY_TECHNIQUES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="new-rule-min"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Mínimo
                    </label>
                    <input
                      id="new-rule-min"
                      type="number"
                      min="0"
                      max="20"
                      value={newMin}
                      onChange={(e) => setNewMin(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-right font-mono text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="new-rule-max"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Máximo
                    </label>
                    <input
                      id="new-rule-max"
                      type="number"
                      min="0"
                      max="20"
                      value={newMax}
                      onChange={(e) => setNewMax(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-right font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>
              )}

              {newKind === 'group_frequency' && (
                <div>
                  <label
                    htmlFor="new-rule-course-scope"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Ámbito de plato (opcional)
                  </label>
                  <select
                    id="new-rule-course-scope"
                    value={newCourseScope}
                    onChange={(e) =>
                      setNewCourseScope(e.target.value as '' | RuleCourseScope)
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
                  >
                    <option value="">Cualquier plato (1.º, 2.º y Guarnición)</option>
                    <option value="Primero">Solo 1.er plato</option>
                    <option value="Segundo">Solo 2.º plato</option>
                    <option value="Guarnición">Solo Guarniciones</option>
                  </select>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-emerald-900 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
                >
                  Guardar regla
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
