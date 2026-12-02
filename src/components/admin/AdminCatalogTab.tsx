import {
  BookOpen,
  CheckCircle2,
  LayoutTemplate,
  Package,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import {
  INITIAL_INGREDIENTS,
  INITIAL_RECIPES,
  INITIAL_RULES,
} from '../../data/seedData';
import {
  COURSE_TYPES,
  CULINARY_TECHNIQUES,
  CourseType,
  CulinaryTechnique,
  Ingredient,
  MasterCatalogConfig,
  NUTRITIONAL_GROUPS,
  NutritionalGroup,
  Recipe,
  RegulatoryRule,
  School,
} from '../../types';
import { formatEuro } from '../../utils/calculations';
import {
  DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML,
  renderTechnicalSheetHtml,
  sanitizeTemplateHtml,
} from '../../utils/technicalSheetTemplate';

interface AdminCatalogTabProps {
  masterCatalog: MasterCatalogConfig;
  onUpdateMasterCatalog: (
    nextCatalog: MasterCatalogConfig,
    auditSummary: string
  ) => void;
}

type CatalogSubTab = 'ingredients' | 'recipes' | 'rules' | 'template';

const SAMPLE_PREVIEW_SCHOOL: School = {
  id: 'preview-school',
  name: 'CEIP Modelo Base',
  code: '28000001',
  city: 'Madrid',
  diners: { infantil: 50, primaria1: 80, primaria2: 70 },
  maxDailyBudget: 2.5,
  usesCustomCatalog: false,
  menusByDate: {},
  holidaysByDate: {},
  rules: [],
  auditLogs: [],
};

export function AdminCatalogTab({
  masterCatalog,
  onUpdateMasterCatalog,
}: AdminCatalogTabProps) {
  const [subTab, setSubTab] = useState<CatalogSubTab>('ingredients');
  const [notice, setNotice] = useState<string | null>(null);

  // Alta rápida de ingrediente maestro
  const [ingName, setIngName] = useState('');
  const [ingSupplier, setIngSupplier] = useState('');
  const [ingPrice, setIngPrice] = useState('2.50');
  const [ingWaste, setIngWaste] = useState('10');
  const [ingGroup, setIngGroup] = useState<NutritionalGroup>('Verdura');
  const [ingUnit, setIngUnit] = useState<'kg' | 'L'>('kg');

  // Alta rápida de receta modelo
  const [recName, setRecName] = useState('');
  const [recCourse, setRecCourse] = useState<CourseType>('Primero');
  const [recGroup, setRecGroup] = useState<NutritionalGroup>('Verdura');
  const [recTechnique, setRecTechnique] = useState<CulinaryTechnique>('Guiso');
  const [recSteps, setRecSteps] = useState('');

  // Editor de plantilla HTML maestra
  const [templateDraft, setTemplateDraft] = useState<string>(
    masterCatalog.defaultTechnicalSheetHtml ||
      DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML
  );

  const showSaved = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const handleAddMasterIngredient = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = ingName.trim();
    if (!cleanName) return;
    const nextItem: Ingredient = {
      id: `ing-master-${Date.now()}`,
      name: cleanName,
      supplier: ingSupplier.trim() || 'Proveedor homologado base',
      pricePerUnit: Math.max(0.1, Number(ingPrice) || 1),
      unit: ingUnit,
      wastePercent: Math.min(90, Math.max(0, Number(ingWaste) || 0)),
      nutritionalGroup: ingGroup,
      season: 'Todo el año',
      allergens: [],
    };
    onUpdateMasterCatalog(
      {
        ...masterCatalog,
        ingredients: [nextItem, ...masterCatalog.ingredients],
      },
      `Ingrediente maestro añadido: ${nextItem.name} (${formatEuro(nextItem.pricePerUnit)}/${nextItem.unit}).`
    );
    setIngName('');
    setIngSupplier('');
    showSaved(`Ingrediente maestro «${nextItem.name}» añadido.`);
  };

  const handleDeleteMasterIngredient = (ing: Ingredient) => {
    onUpdateMasterCatalog(
      {
        ...masterCatalog,
        ingredients: masterCatalog.ingredients.filter((i) => i.id !== ing.id),
      },
      `Ingrediente maestro eliminado: ${ing.name}.`
    );
    showSaved(`Ingrediente maestro «${ing.name}» eliminado.`);
  };

  const handleAddMasterRecipe = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = recName.trim();
    if (!cleanName) return;
    const defaultIngId = masterCatalog.ingredients[0]?.id;
    const nextRecipe: Recipe = {
      id: `rec-master-${Date.now()}`,
      name: cleanName,
      course: recCourse,
      mainGroup: recGroup,
      technique: recTechnique,
      ingredients: defaultIngId
        ? [
            {
              ingredientId: defaultIngId,
              grams: { infantil: 60, primaria1: 80, primaria2: 100 },
            },
          ]
        : [],
      steps:
        recSteps.trim() ||
        '1. Preparar e higienizar ingredientes según protocolo.\n2. Cocinar y servir manteniendo temperatura de seguridad.',
      appccNotes:
        'Cocción en centro >= 75 °C. Mantenimiento en caliente >= 65 °C.',
    };
    onUpdateMasterCatalog(
      {
        ...masterCatalog,
        recipes: [nextRecipe, ...masterCatalog.recipes],
      },
      `Receta modelo añadida al catálogo maestro: ${nextRecipe.name}.`
    );
    setRecName('');
    setRecSteps('');
    showSaved(`Receta modelo «${nextRecipe.name}» añadida.`);
  };

  const handleDeleteMasterRecipe = (recipe: Recipe) => {
    onUpdateMasterCatalog(
      {
        ...masterCatalog,
        recipes: masterCatalog.recipes.filter((r) => r.id !== recipe.id),
      },
      `Receta modelo eliminada del catálogo maestro: ${recipe.name}.`
    );
    showSaved(`Receta modelo «${recipe.name}» eliminada.`);
  };

  const handleUpdateMasterRule = (updated: RegulatoryRule) => {
    onUpdateMasterCatalog(
      {
        ...masterCatalog,
        rules: masterCatalog.rules.map((r) =>
          r.id === updated.id ? updated : r
        ),
      },
      `Normativa base actualizada: ${updated.name} (${updated.enabled ? 'Activa' : 'Desactivada'}).`
    );
  };

  const handleSaveMasterTemplate = () => {
    const cleanHtml = sanitizeTemplateHtml(templateDraft);
    setTemplateDraft(cleanHtml);
    onUpdateMasterCatalog(
      {
        ...masterCatalog,
        defaultTechnicalSheetHtml: cleanHtml,
      },
      'Plantilla HTML de Ficha Técnica por defecto actualizada en el catálogo maestro.'
    );
    showSaved('Plantilla maestra de ficha técnica guardada correctamente.');
  };

  const handleRestoreMasterSection = (section: CatalogSubTab) => {
    if (section === 'ingredients') {
      onUpdateMasterCatalog(
        { ...masterCatalog, ingredients: structuredClone(INITIAL_INGREDIENTS) },
        'Ingredientes base restaurados a los valores estándar de CEPlus.'
      );
      showSaved('Ingredientes base restaurados.');
    } else if (section === 'recipes') {
      onUpdateMasterCatalog(
        { ...masterCatalog, recipes: structuredClone(INITIAL_RECIPES) },
        'Recetas modelo restauradas a los valores estándar de CEPlus.'
      );
      showSaved('Recetas modelo restauradas.');
    } else if (section === 'rules') {
      onUpdateMasterCatalog(
        { ...masterCatalog, rules: structuredClone(INITIAL_RULES) },
        'Normativas estándar restauradas a los valores base de CEPlus.'
      );
      showSaved('Normativas estándar restauradas.');
    } else {
      setTemplateDraft(DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML);
      onUpdateMasterCatalog(
        {
          ...masterCatalog,
          defaultTechnicalSheetHtml: DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML,
        },
        'Plantilla de Ficha Técnica por defecto restaurada al modelo CEPlus.'
      );
      showSaved('Plantilla maestra restaurada.');
    }
  };

  const previewHtml = useMemo(() => {
    const sampleRecipe = masterCatalog.recipes[0] ?? INITIAL_RECIPES[0];
    const ingMap = new Map(masterCatalog.ingredients.map((i) => [i.id, i]));
    return renderTechnicalSheetHtml({
      templateHtml: templateDraft,
      recipe: sampleRecipe,
      ingredientsMap: ingMap,
      school: SAMPLE_PREVIEW_SCHOOL,
    });
  }, [templateDraft, masterCatalog.recipes, masterCatalog.ingredients]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Secciones del catálogo maestro"
          className="inline-flex flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-1 self-start"
        >
          {(
            [
              {
                id: 'ingredients',
                label: `Ingredientes base (${masterCatalog.ingredients.length})`,
                icon: Package,
              },
              {
                id: 'recipes',
                label: `Recetas modelo (${masterCatalog.recipes.length})`,
                icon: BookOpen,
              },
              {
                id: 'rules',
                label: `Normativas estándar (${masterCatalog.rules.length})`,
                icon: ShieldCheck,
              },
              {
                id: 'template',
                label: 'Plantilla Ficha Técnica',
                icon: LayoutTemplate,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => handleRestoreMasterSection(subTab)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Restaurar sección base
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-950"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* SUBTAB 1: INGREDIENTES BASE */}
      {subTab === 'ingredients' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddMasterIngredient}
            className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-12 items-end"
          >
            <div className="sm:col-span-3">
              <label
                htmlFor="master-ing-name"
                className="mb-1 block text-[11px] font-semibold text-slate-600"
              >
                Nuevo ingrediente base *
              </label>
              <input
                id="master-ing-name"
                type="text"
                required
                value={ingName}
                onChange={(e) => setIngName(e.target.value)}
                placeholder="Ej. Garbanzo pedrosillano"
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="master-ing-supplier"
                className="mb-1 block text-[11px] font-semibold text-slate-600"
              >
                Proveedor base
              </label>
              <input
                id="master-ing-supplier"
                type="text"
                value={ingSupplier}
                onChange={(e) => setIngSupplier(e.target.value)}
                placeholder="Distribuidor"
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="master-ing-group"
                className="mb-1 block text-[11px] font-semibold text-slate-600"
              >
                Grupo
              </label>
              <select
                id="master-ing-group"
                value={ingGroup}
                onChange={(e) =>
                  setIngGroup(e.target.value as NutritionalGroup)
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {NUTRITIONAL_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="master-ing-price"
                className="mb-1 block text-[11px] font-semibold text-slate-600"
              >
                Precio (€/{ingUnit})
              </label>
              <div className="flex gap-1">
                <input
                  id="master-ing-price"
                  type="number"
                  step="0.05"
                  min="0.1"
                  value={ingPrice}
                  onChange={(e) => setIngPrice(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-right font-mono text-xs tabular-nums"
                />
                <select
                  aria-label="Unidad"
                  value={ingUnit}
                  onChange={(e) => setIngUnit(e.target.value as 'kg' | 'L')}
                  className="rounded-md border border-slate-300 bg-white px-1.5 py-1.5 text-xs"
                >
                  <option value="kg">kg</option>
                  <option value="L">L</option>
                </select>
              </div>
            </div>
            <div className="sm:col-span-1">
              <label
                htmlFor="master-ing-waste"
                className="mb-1 block text-[11px] font-semibold text-slate-600"
              >
                Merma %
              </label>
              <input
                id="master-ing-waste"
                type="number"
                min="0"
                max="90"
                value={ingWaste}
                onChange={(e) => setIngWaste(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-right font-mono text-xs tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Añadir base
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="max-h-[420px] overflow-y-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pl-4 pr-3 font-semibold">Ingrediente</th>
                    <th className="px-3 py-2.5 font-semibold">Proveedor</th>
                    <th className="px-3 py-2.5 font-semibold">Grupo</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Precio</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Merma</th>
                    <th className="py-2.5 pl-3 pr-4 text-right font-semibold">
                      Acción
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {masterCatalog.ingredients.map((ing) => (
                    <tr key={ing.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pl-4 pr-3 font-medium text-slate-900">
                        {ing.name}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{ing.supplier}</td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {ing.nutritionalGroup}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900">
                        {formatEuro(ing.pricePerUnit)}/{ing.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {ing.wastePercent}%
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteMasterIngredient(ing)}
                          aria-label={`Eliminar ingrediente maestro ${ing.name}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: RECETAS MODELO */}
      {subTab === 'recipes' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddMasterRecipe}
            className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-12 items-end"
          >
            <div className="sm:col-span-4">
              <label
                htmlFor="master-rec-name"
                className="mb-1 block text-[11px] font-semibold text-slate-600"
              >
                Nombre de receta modelo *
              </label>
              <input
                id="master-rec-name"
                type="text"
                required
                value={recName}
                onChange={(e) => setRecName(e.target.value)}
                placeholder="Ej. Crema de calabaza y zanahoria"
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="master-rec-course"
                className="mb-1 block text-[11px] font-semibold text-slate-600"
              >
                Plato
              </label>
              <select
                id="master-rec-course"
                value={recCourse}
                onChange={(e) => setRecCourse(e.target.value as CourseType)}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                {COURSE_TYPES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="master-rec-group"
                className="mb-1 block text-[11px] font-semibold text-slate-600"
              >
                Grupo
              </label>
              <select
                id="master-rec-group"
                value={recGroup}
                onChange={(e) =>
                  setRecGroup(e.target.value as NutritionalGroup)
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                {NUTRITIONAL_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="master-rec-tech"
                className="mb-1 block text-[11px] font-semibold text-slate-600"
              >
                Técnica
              </label>
              <select
                id="master-rec-tech"
                value={recTechnique}
                onChange={(e) =>
                  setRecTechnique(e.target.value as CulinaryTechnique)
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                {CULINARY_TECHNIQUES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Añadir modelo
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="max-h-[420px] overflow-y-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pl-4 pr-3 font-semibold">Receta modelo</th>
                    <th className="px-3 py-2.5 font-semibold">Plato</th>
                    <th className="px-3 py-2.5 font-semibold">Grupo</th>
                    <th className="px-3 py-2.5 font-semibold">Técnica</th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      Ingredientes
                    </th>
                    <th className="py-2.5 pl-3 pr-4 text-right font-semibold">
                      Acción
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {masterCatalog.recipes.map((recipe) => (
                    <tr key={recipe.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pl-4 pr-3 font-medium text-slate-900">
                        {recipe.name}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{recipe.course}</td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {recipe.mainGroup}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {recipe.technique}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {recipe.ingredients.length}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteMasterRecipe(recipe)}
                          aria-label={`Eliminar receta modelo ${recipe.name}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: NORMATIVAS ESTÁNDAR */}
      {subTab === 'rules' && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
          {masterCatalog.rules.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3 min-w-0">
                <input
                  id={`master-rule-${rule.id}`}
                  type="checkbox"
                  checked={rule.enabled}
                  onChange={(e) =>
                    handleUpdateMasterRule({
                      ...rule,
                      enabled: e.target.checked,
                    })
                  }
                  className="mt-0.5 h-4 w-4 cursor-pointer rounded border-slate-300 accent-emerald-800"
                />
                <div className="min-w-0">
                  <label
                    htmlFor={`master-rule-${rule.id}`}
                    className={`block cursor-pointer text-xs font-semibold ${
                      rule.enabled
                        ? 'text-slate-900'
                        : 'text-slate-400 line-through'
                    }`}
                  >
                    {rule.name}
                  </label>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {rule.description}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                {rule.kind === 'max_average_cost' && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                    Máx. €/día
                    <input
                      type="number"
                      step="0.05"
                      min="0.5"
                      value={rule.maxCostEuro ?? 2.5}
                      onChange={(e) =>
                        handleUpdateMasterRule({
                          ...rule,
                          maxCostEuro: Math.max(0.1, Number(e.target.value) || 2.5),
                        })
                      }
                      className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs tabular-nums"
                    />
                  </label>
                )}
                {(rule.kind === 'group_frequency' ||
                  rule.kind === 'fish_frequency' ||
                  rule.kind === 'technique_frequency' ||
                  rule.kind === 'dessert_group_frequency') && (
                  <>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                      Mín.
                      <input
                        type="number"
                        min="0"
                        max="20"
                        value={rule.min ?? ''}
                        onChange={(e) =>
                          handleUpdateMasterRule({
                            ...rule,
                            min:
                              e.target.value === ''
                                ? undefined
                                : Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-14 rounded border border-slate-300 px-1.5 py-1 text-right font-mono text-xs tabular-nums"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                      Máx.
                      <input
                        type="number"
                        min="0"
                        max="20"
                        value={rule.max ?? ''}
                        onChange={(e) =>
                          handleUpdateMasterRule({
                            ...rule,
                            max:
                              e.target.value === ''
                                ? undefined
                                : Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-14 rounded border border-slate-300 px-1.5 py-1 text-right font-mono text-xs tabular-nums"
                      />
                    </label>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUBTAB 4: PLANTILLA DE FICHA TÉCNICA POR DEFECTO */}
      {subTab === 'template' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-6 flex flex-col rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-xs font-semibold text-slate-700">
                Código HTML/CSS maestro (usado por nuevos centros)
              </span>
              <button
                type="button"
                onClick={handleSaveMasterTemplate}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Guardar plantilla
              </button>
            </div>
            <textarea
              aria-label="Código HTML de plantilla maestra de ficha técnica"
              value={templateDraft}
              onChange={(e) => setTemplateDraft(e.target.value)}
              rows={18}
              className="w-full flex-1 resize-none border-0 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-emerald-100 focus:outline-none"
            />
          </div>

          <div className="xl:col-span-6 rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700">
              Vista previa aislada de la plantilla maestra
            </div>
            <iframe
              title="Vista previa de plantilla maestra de ficha técnica"
              sandbox=""
              srcDoc={previewHtml}
              className="h-[420px] w-full border-0 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
