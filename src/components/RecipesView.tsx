import {
  CheckCircle2,
  FileOutput,
  LayoutTemplate,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALLERGENS,
  COURSE_TYPES,
  CULINARY_TECHNIQUES,
  CourseType,
  CulinaryTechnique,
  Ingredient,
  NUTRITIONAL_GROUPS,
  NutritionalGroup,
  Recipe,
  RecipeIngredientLine,
  School,
  TechnicalSheetTemplate,
} from '../types';
import {
  calculateNetRealPrice,
  calculateRecipeCostByAge,
  formatEuro,
  getRecipeAllergens,
} from '../utils/calculations';
import { BulkRecipeImportModal } from './BulkRecipeImportModal';
import { RecipeTemplateExportModal } from './RecipeTemplateExportModal';
import { TemplateConfiguratorModal } from './TemplateConfiguratorModal';

interface RecipesViewProps {
  school: School | null;
  recipes: Recipe[];
  ingredients: Ingredient[];
  usedRecipeIds: Set<string>;
  autoOpenBulkImportSignal?: number;
  allowBulkRecipeImport?: boolean;
  defaultTemplateHtml?: string;
  onSaveRecipe: (recipe: Recipe) => void;
  onDeleteRecipe: (id: string) => void;
  onBulkImportRecipes: (params: {
    newIngredients: Ingredient[];
    newRecipes: Recipe[];
    createdIngredientNames: string[];
    matchedIngredientCount: number;
  }) => void;
  onSaveTechnicalSheetTemplate: (template: TechnicalSheetTemplate | undefined) => void;
}

function createEmptyRecipe(defaultIngredientId: string): Recipe {
  return {
    id: '',
    name: '',
    course: 'Primero',
    mainGroup: 'Verdura',
    technique: 'Guiso',
    ingredients: defaultIngredientId
      ? [
          {
            ingredientId: defaultIngredientId,
            grams: { infantil: 60, primaria1: 80, primaria2: 100 },
          },
        ]
      : [],
    steps: '',
    appccNotes: 'Temperatura de cocción >= 75 °C. Mantenimiento en caliente >= 65 °C.',
  };
}

export function RecipesView({
  school,
  recipes,
  ingredients,
  usedRecipeIds,
  autoOpenBulkImportSignal = 0,
  allowBulkRecipeImport = true,
  defaultTemplateHtml,
  onSaveRecipe,
  onDeleteRecipe,
  onBulkImportRecipes,
  onSaveTechnicalSheetTemplate,
}: RecipesViewProps) {
  const [courseFilter, setCourseFilter] = useState<'Todos' | CourseType>('Todos');
  const [search, setSearch] = useState('');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>(
    recipes[0]?.id ?? ''
  );
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState<boolean>(false);
  const [isTemplateConfigOpen, setIsTemplateConfigOpen] = useState<boolean>(false);
  const [exportingRecipe, setExportingRecipe] = useState<Recipe | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const lastBulkSignalRef = useRef<number>(0);

  const fallbackSchool = useMemo<School>(
    () =>
      school ?? {
        id: 'placeholder-school',
        name: 'Centro Escolar (Sin configurar)',
        code: 'PENDIENTE',
        city: 'Sin especificar',
        diners: { infantil: 0, primaria1: 0, primaria2: 0 },
        maxDailyBudget: 2.5,
        usesCustomCatalog: false,
        menusByDate: {},
        holidaysByDate: {},
        rules: [],
        normativeDocuments: [],
        auditLogs: [],
      },
    [school]
  );

  useEffect(() => {
    if (
      allowBulkRecipeImport &&
      autoOpenBulkImportSignal > 0 &&
      autoOpenBulkImportSignal !== lastBulkSignalRef.current
    ) {
      lastBulkSignalRef.current = autoOpenBulkImportSignal;
      setIsBulkImportOpen(true);
    }
  }, [allowBulkRecipeImport, autoOpenBulkImportSignal]);

  const ingredientsMap = useMemo(
    () => new Map(ingredients.map((i) => [i.id, i])),
    [ingredients]
  );

  const allergenLabelMap = useMemo(
    () => new Map(ALLERGENS.map((a) => [a.id, a.label])),
    []
  );

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes
      .filter((r) => {
        if (courseFilter !== 'Todos' && r.course !== courseFilter) return false;
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.mainGroup.toLowerCase().includes(q) ||
          r.technique.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [recipes, courseFilter, search]);

  const activeRecipe = useMemo(
    () =>
      recipes.find((r) => r.id === selectedRecipeId) ??
      filteredRecipes[0] ??
      null,
    [recipes, selectedRecipeId, filteredRecipes]
  );

  const openCreateModal = () => {
    setFormError(null);
    setEditingRecipe(createEmptyRecipe(ingredients[0]?.id ?? ''));
  };

  const openEditModal = (recipe: Recipe) => {
    setFormError(null);
    setEditingRecipe(structuredClone(recipe));
  };

  const handleAddLine = () => {
    if (!editingRecipe || ingredients.length === 0) return;
    const usedIds = new Set(editingRecipe.ingredients.map((l) => l.ingredientId));
    const nextIng =
      ingredients.find((i) => !usedIds.has(i.id)) ?? ingredients[0];
    setEditingRecipe({
      ...editingRecipe,
      ingredients: [
        ...editingRecipe.ingredients,
        {
          ingredientId: nextIng.id,
          grams: { infantil: 40, primaria1: 60, primaria2: 80 },
        },
      ],
    });
  };

  const handleUpdateLine = (
    index: number,
    updater: (line: RecipeIngredientLine) => RecipeIngredientLine
  ) => {
    if (!editingRecipe) return;
    const updated = editingRecipe.ingredients.map((line, i) =>
      i === index ? updater(line) : line
    );
    setEditingRecipe({ ...editingRecipe, ingredients: updated });
  };

  const handleRemoveLine = (index: number) => {
    if (!editingRecipe) return;
    setEditingRecipe({
      ...editingRecipe,
      ingredients: editingRecipe.ingredients.filter((_, i) => i !== index),
    });
  };

  const handleSaveForm = (e: FormEvent) => {
    e.preventDefault();
    if (!editingRecipe) return;

    const trimmedName = editingRecipe.name.trim();
    if (!trimmedName) {
      setFormError('Introduce el nombre del plato.');
      return;
    }
    if (editingRecipe.ingredients.length === 0) {
      setFormError('Añade al menos un ingrediente a la ficha técnica.');
      return;
    }

    const hasValidGrams = editingRecipe.ingredients.every(
      (l) =>
        l.grams.infantil >= 0 &&
        l.grams.primaria1 >= 0 &&
        l.grams.primaria2 >= 0 &&
        l.grams.infantil + l.grams.primaria1 + l.grams.primaria2 > 0
    );
    if (!hasValidGrams) {
      setFormError('Cada ingrediente debe tener al menos un gramaje mayor que 0.');
      return;
    }

    const saved: Recipe = {
      ...editingRecipe,
      id: editingRecipe.id || `rec-${Date.now()}`,
      name: trimmedName,
      steps: editingRecipe.steps.trim(),
      appccNotes: editingRecipe.appccNotes.trim(),
    };

    onSaveRecipe(saved);
    setSelectedRecipeId(saved.id);
    setEditingRecipe(null);
  };

  const liveModalCosts = editingRecipe
    ? calculateRecipeCostByAge(editingRecipe, ingredientsMap)
    : null;
  const liveModalAllergens = editingRecipe
    ? getRecipeAllergens(editingRecipe, ingredientsMap)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Recetario y fichas técnicas
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Escandallos con gramajes netos por tramo de edad, cálculo automático de costes por ración, alérgenos y notas APPCC.
          </p>
        </div>
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
          {allowBulkRecipeImport && (
            <button
              type="button"
              data-testid="recipes-bulk-ai-btn"
              onClick={() => setIsBulkImportOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-950 transition-colors hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
              Importar lista de platos con IA
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsTemplateConfigOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap shrink-0"
          >
            <LayoutTemplate className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
            Configurar Plantilla de Ficha Técnica
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Nueva ficha técnica
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{feedbackBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Cerrar aviso"
            className="rounded p-1 text-emerald-800 hover:bg-emerald-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filtros y tabs de tipo de plato */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between">
        <div
          role="tablist"
          aria-label="Filtrar por tipo de plato"
          className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-1 self-start"
        >
          {(['Todos', ...COURSE_TYPES] as const).map((tab) => {
            const active = courseFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCourseFilter(tab)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'Todos' ? `Todos (${recipes.length})` : tab}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Buscar receta"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar plato, grupo o técnica..."
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
          />
        </div>
      </div>

      {/* Diseño Maestro-Detalle */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Lista izquierda */}
        <div className="xl:col-span-5 overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3 text-xs font-semibold text-slate-600">
            Catálogo de platos ({filteredRecipes.length})
          </div>
          {filteredRecipes.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No hay recetas que coincidan con el filtro.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {filteredRecipes.map((recipe) => {
                const costs = calculateRecipeCostByAge(recipe, ingredientsMap);
                const allergens = getRecipeAllergens(recipe, ingredientsMap);
                const isSelected = activeRecipe?.id === recipe.id;

                return (
                  <li key={recipe.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedRecipeId(recipe.id)}
                      className={`w-full px-4 py-3.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-emerald-950/5'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-sm text-slate-900 truncate">
                            {recipe.name}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                            <span>{recipe.course}</span>
                            <span aria-hidden="true">·</span>
                            <span>{recipe.mainGroup}</span>
                            <span aria-hidden="true">·</span>
                            <span>{recipe.technique}</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-xs font-semibold tabular-nums text-emerald-900">
                            {formatEuro(costs.primaria1)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Prim. 1
                          </div>
                        </div>
                      </div>
                      {allergens.length > 0 && (
                        <div className="mt-1.5 text-[11px] text-amber-800 truncate">
                          Alérgenos:{' '}
                          {allergens
                            .map((a) => allergenLabelMap.get(a) ?? a)
                            .join(', ')}
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Detalle derecho: Ficha Técnica completa */}
        <div className="xl:col-span-7 rounded-lg border border-slate-200 bg-white">
          {!activeRecipe ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Selecciona una receta del catálogo o crea una nueva ficha técnica.
            </div>
          ) : (
            (() => {
              const costs = calculateRecipeCostByAge(activeRecipe, ingredientsMap);
              const allergens = getRecipeAllergens(activeRecipe, ingredientsMap);
              const isUsed = usedRecipeIds.has(activeRecipe.id);
              const isDeleting = deleteConfirmId === activeRecipe.id;

              return (
                <div className="divide-y divide-slate-200">
                  {/* Cabecera ficha */}
                  <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-500">
                        <span className="text-emerald-900 font-semibold">
                          {activeRecipe.course}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Grupo principal: {activeRecipe.mainGroup}</span>
                        <span aria-hidden="true">·</span>
                        <span>Técnica: {activeRecipe.technique}</span>
                      </div>
                      <h2 className="mt-1.5 font-display text-xl font-bold text-slate-900">
                        {activeRecipe.name}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExportingRecipe(activeRecipe)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50/80 px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-100 whitespace-nowrap"
                      >
                        <FileOutput className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                        Exportar con mi plantilla
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditModal(activeRecipe)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Editar ficha
                      </button>

                      {isDeleting ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteRecipe(activeRecipe.id);
                              setDeleteConfirmId(null);
                            }}
                            className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(null)}
                            className="rounded-md px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(activeRecipe.id)}
                          disabled={isUsed}
                          title={
                            isUsed
                              ? 'Plato asignado actualmente en el calendario'
                              : `Eliminar '${activeRecipe.name}'`
                          }
                          aria-label={`Eliminar '${activeRecipe.name}'`}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Coste por ración en 3 tramos */}
                  <div className="grid grid-cols-3 divide-x divide-slate-200 bg-slate-50/70">
                    <div className="px-5 py-4">
                      <div className="text-xs text-slate-500">
                        Infantil (3–5 años)
                      </div>
                      <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                        {formatEuro(costs.infantil)}
                      </div>
                    </div>
                    <div className="px-5 py-4">
                      <div className="text-xs text-slate-500">
                        Primaria 1 (6–9 años)
                      </div>
                      <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-900">
                        {formatEuro(costs.primaria1)}
                      </div>
                    </div>
                    <div className="px-5 py-4">
                      <div className="text-xs text-slate-500">
                        Primaria 2 (10–12 años)
                      </div>
                      <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                        {formatEuro(costs.primaria2)}
                      </div>
                    </div>
                  </div>

                  {/* Alérgenos declarados */}
                  <div className="px-6 py-4">
                    <div className="text-xs font-semibold text-slate-600">
                      Alérgenos calculados automáticamente
                    </div>
                    <p className="mt-1 text-sm">
                      {allergens.length === 0 ? (
                        <span className="text-emerald-800 font-medium">
                          Libre de los 14 alérgenos de declaración obligatoria
                        </span>
                      ) : (
                        <span className="font-medium text-amber-900">
                          {allergens
                            .map((a) => allergenLabelMap.get(a) ?? a)
                            .join(' · ')}
                        </span>
                      )}
                    </p>
                  </div>

                  {/* Tabla de escandallo */}
                  <div className="p-6">
                    <h3 className="text-xs font-semibold text-slate-700 mb-3">
                      Escandallo de ingredientes (gramos netos por ración)
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-3 font-semibold">Ingrediente</th>
                            <th className="px-2 py-2 text-right font-semibold">Infantil</th>
                            <th className="px-2 py-2 text-right font-semibold">Prim. 1</th>
                            <th className="px-2 py-2 text-right font-semibold">Prim. 2</th>
                            <th className="py-2 pl-3 text-right font-semibold">Coste Prim. 1</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeRecipe.ingredients.map((line, idx) => {
                            const ing = ingredientsMap.get(line.ingredientId);
                            const netPrice = ing
                              ? calculateNetRealPrice(ing.pricePerUnit, ing.wastePercent)
                              : 0;
                            const lineCostP1 = (line.grams.primaria1 / 1000) * netPrice;
                            return (
                              <tr key={`${line.ingredientId}-${idx}`}>
                                <td className="py-2.5 pr-3 font-medium text-slate-800">
                                  <span>{ing?.name ?? 'Ingrediente eliminado'}</span>
                                  {ing?.isEstimatedPrice && (
                                    <span className="ml-2 text-[11px] font-medium text-amber-800">
                                      · Precio estimado
                                    </span>
                                  )}
                                </td>
                                <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-600">
                                  {line.grams.infantil} g
                                </td>
                                <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-900 font-medium">
                                  {line.grams.primaria1} g
                                </td>
                                <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-600">
                                  {line.grams.primaria2} g
                                </td>
                                <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-700">
                                  {formatEuro(lineCostP1)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Pasos y Notas APPCC */}
                  <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-2">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-700 mb-2">
                        Pasos de elaboración
                      </h3>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                        {activeRecipe.steps || 'Sin pasos registrados.'}
                      </p>
                    </div>
                    <div>
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-2">
                        <Thermometer className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                        Control APPCC y temperaturas críticas
                      </h3>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                        {activeRecipe.appccNotes || 'Sin observaciones APPCC.'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      </div>

      {/* Modal Editor de Ficha Técnica */}
      {editingRecipe && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rec-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2
                id="rec-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {editingRecipe.id
                  ? 'Editar ficha técnica'
                  : 'Nueva ficha técnica (escandallo)'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingRecipe(null)}
                aria-label="Cerrar editor de receta"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-6 p-6">
              {formError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label
                    htmlFor="rec-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nombre del plato *
                  </label>
                  <input
                    id="rec-name"
                    type="text"
                    required
                    value={editingRecipe.name}
                    onChange={(e) =>
                      setEditingRecipe({ ...editingRecipe, name: e.target.value })
                    }
                    placeholder="Ej. Crema de brócoli y patata"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="rec-course"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Tipo de plato
                  </label>
                  <select
                    id="rec-course"
                    value={editingRecipe.course}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        course: e.target.value as CourseType,
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  >
                    {COURSE_TYPES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="rec-group"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Grupo principal
                  </label>
                  <select
                    id="rec-group"
                    value={editingRecipe.mainGroup}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        mainGroup: e.target.value as NutritionalGroup,
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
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
                    htmlFor="rec-technique"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Técnica
                  </label>
                  <select
                    id="rec-technique"
                    value={editingRecipe.technique}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        technique: e.target.value as CulinaryTechnique,
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  >
                    {CULINARY_TECHNIQUES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Resumen en tiempo real de costes y alérgenos */}
              {liveModalCosts && (
                <div className="grid grid-cols-1 gap-4 rounded-md border border-emerald-200 bg-emerald-50/60 p-4 sm:grid-cols-4">
                  <div>
                    <div className="text-[11px] font-medium text-emerald-900">
                      Coste Infantil (3–5)
                    </div>
                    <div
                      data-testid="live-cost-infantil"
                      className="mt-0.5 font-mono text-base font-semibold tabular-nums text-emerald-950"
                    >
                      {formatEuro(liveModalCosts.infantil)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-emerald-900">
                      Coste Primaria 1 (6–9)
                    </div>
                    <div
                      data-testid="live-cost-p1"
                      className="mt-0.5 font-mono text-base font-semibold tabular-nums text-emerald-950"
                    >
                      {formatEuro(liveModalCosts.primaria1)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-emerald-900">
                      Coste Primaria 2 (10–12)
                    </div>
                    <div
                      data-testid="live-cost-p2"
                      className="mt-0.5 font-mono text-base font-semibold tabular-nums text-emerald-950"
                    >
                      {formatEuro(liveModalCosts.primaria2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-emerald-900">
                      Alérgenos del plato
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-slate-800">
                      {liveModalAllergens.length === 0
                        ? 'Sin alérgenos'
                        : liveModalAllergens
                            .map((a) => allergenLabelMap.get(a) ?? a)
                            .join(', ')}
                    </div>
                  </div>
                </div>
              )}

              {/* Líneas de ingredientes y gramajes */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Ingredientes y gramajes netos por tramo (g / ml)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Añadir ingrediente
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-1 text-[11px] font-semibold text-slate-500">
                    <div className="col-span-5">Ingrediente</div>
                    <div className="col-span-2 text-right">Infantil (g)</div>
                    <div className="col-span-2 text-right">Primaria 1 (g)</div>
                    <div className="col-span-2 text-right">Primaria 2 (g)</div>
                    <div className="col-span-1" />
                  </div>

                  {editingRecipe.ingredients.map((line, index) => (
                    <div
                      key={index}
                      className="grid grid-cols-1 gap-2 rounded-md border border-slate-200 p-2 sm:grid-cols-12 sm:border-0 sm:p-0 sm:items-center"
                    >
                      <div className="sm:col-span-5">
                        <select
                          aria-label={`Ingrediente fila ${index + 1}`}
                          value={line.ingredientId}
                          onChange={(e) =>
                            handleUpdateLine(index, (l) => ({
                              ...l,
                              ingredientId: e.target.value,
                            }))
                          }
                          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                        >
                          {ingredients.map((ing) => (
                            <option key={ing.id} value={ing.id}>
                              {ing.name} ({formatEuro(calculateNetRealPrice(ing.pricePerUnit, ing.wastePercent))}/{ing.unit} neto)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          aria-label={`Gramos Infantil fila ${index + 1}`}
                          value={line.grams.infantil}
                          onChange={(e) =>
                            handleUpdateLine(index, (l) => ({
                              ...l,
                              grams: {
                                ...l.grams,
                                infantil: Math.max(0, Number(e.target.value) || 0),
                              },
                            }))
                          }
                          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          aria-label={`Gramos Primaria 1 fila ${index + 1}`}
                          value={line.grams.primaria1}
                          onChange={(e) =>
                            handleUpdateLine(index, (l) => ({
                              ...l,
                              grams: {
                                ...l.grams,
                                primaria1: Math.max(0, Number(e.target.value) || 0),
                              },
                            }))
                          }
                          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          aria-label={`Gramos Primaria 2 fila ${index + 1}`}
                          value={line.grams.primaria2}
                          onChange={(e) =>
                            handleUpdateLine(index, (l) => ({
                              ...l,
                              grams: {
                                ...l.grams,
                                primaria2: Math.max(0, Number(e.target.value) || 0),
                              },
                            }))
                          }
                          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(index)}
                          aria-label={`Quitar ingrediente fila ${index + 1}`}
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="rec-steps"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Pasos de elaboración
                  </label>
                  <textarea
                    id="rec-steps"
                    rows={4}
                    value={editingRecipe.steps}
                    onChange={(e) =>
                      setEditingRecipe({ ...editingRecipe, steps: e.target.value })
                    }
                    placeholder="Describe paso a paso la elaboración en cocina..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="rec-appcc"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Notas APPCC (temperaturas críticas y trazabilidad)
                  </label>
                  <textarea
                    id="rec-appcc"
                    rows={4}
                    value={editingRecipe.appccNotes}
                    onChange={(e) =>
                      setEditingRecipe({
                        ...editingRecipe,
                        appccNotes: e.target.value,
                      })
                    }
                    placeholder="Ej. Cocción >= 75 °C, mantenimiento >= 65 °C..."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingRecipe(null)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-emerald-900 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
                >
                  {editingRecipe.id ? 'Guardar ficha técnica' : 'Crear ficha técnica'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Importación Masiva con IA */}
      {allowBulkRecipeImport && isBulkImportOpen && (
        <BulkRecipeImportModal
          existingIngredients={ingredients}
          onClose={() => setIsBulkImportOpen(false)}
          onCommitImport={(params) => {
            onBulkImportRecipes(params);
            if (params.newRecipes[0]) {
              setSelectedRecipeId(params.newRecipes[0].id);
            }
            const extraIngText =
              params.newIngredients.length > 0
                ? ` y ${params.newIngredients.length} ingrediente${params.newIngredients.length === 1 ? '' : 's'} nuevo${params.newIngredients.length === 1 ? '' : 's'} con «Precio estimado»`
                : '';
            setFeedbackBanner(
              `Se han guardado ${params.newRecipes.length} ficha${params.newRecipes.length === 1 ? '' : 's'} técnica${params.newRecipes.length === 1 ? '' : 's'}${extraIngText} en el recetario y registrado el cambio en el Audit Log.`
            );
          }}
        />
      )}

      {/* Modal Configurador de Plantilla Oficial */}
      {isTemplateConfigOpen && (
        <TemplateConfiguratorModal
          school={fallbackSchool}
          recipes={recipes}
          ingredients={ingredients}
          defaultTemplateHtml={defaultTemplateHtml}
          onSaveTemplate={(template) => {
            onSaveTechnicalSheetTemplate(template);
            setFeedbackBanner(
              template
                ? `Plantilla «${template.name}» guardada para ${fallbackSchool.name}. Ya puedes usarla en «Exportar con mi plantilla».`
                : `Se ha restaurado la plantilla estándar de CEPlus para ${fallbackSchool.name}.`
            );
          }}
          onClose={() => setIsTemplateConfigOpen(false)}
        />
      )}

      {/* Modal Exportación de Ficha Técnica con Plantilla */}
      {exportingRecipe && (
        <RecipeTemplateExportModal
          recipe={exportingRecipe}
          school={fallbackSchool}
          ingredientsMap={ingredientsMap}
          defaultTemplateHtml={defaultTemplateHtml}
          onOpenTemplateConfigurator={() => setIsTemplateConfigOpen(true)}
          onClose={() => setExportingRecipe(null)}
        />
      )}
    </div>
  );
}
