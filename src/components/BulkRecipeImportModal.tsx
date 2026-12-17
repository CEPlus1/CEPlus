import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileUp,
  Library,
  ListPlus,
  Loader2,
  RefreshCw,
  StopCircle,
  X,
} from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { DISH_DATABASE_PACKS, DishDatabasePack } from '../data/resourcesData';
import {
  ALLERGENS,
  COURSE_TYPES,
  CourseType,
  CulinaryTechnique,
  GeneratedIngredientProposal,
  GeneratedRecipeDraft,
  Ingredient,
  NutritionalGroup,
  PRODUCT_TYPES,
  ProductType,
  Recipe,
} from '../types';
import { formatEuro } from '../utils/calculations';
import {
  MAX_BATCH_DISHES,
  buildRecipeImportCommit,
  computeDraftUnifiedStats,
  computeUnifiedPortionGrams,
  inferProductType,
  matchGeneratedIngredient,
  parseDishNamesInput,
  splitImportedDishEntries,
} from '../utils/recipeImportUtils';
import {
  GeminiServiceError,
  generateRecipeSheet,
} from '../services/geminiService';
import {
  getPackImportStatus,
  importDishPackIntoCatalog,
} from '../utils/recipePackImport';

interface BulkRecipeImportModalProps {
  existingIngredients: Ingredient[];
  existingRecipes?: Recipe[];
  onClose: () => void;
  onCommitImport: (params: {
    newIngredients: Ingredient[];
    newRecipes: Recipe[];
    createdIngredientNames: string[];
    matchedIngredientCount: number;
    sourceLabel?: string;
  }) => void;
}

const SAMPLE_DISHES_TEXT = [
  'Lentejas estofadas con verduras',
  'Merluza al horno con patata panadera',
  'Arroz a la cubana con tomate natural',
].join('\n');

type ModalStep = 'input' | 'processing' | 'review';

export function BulkRecipeImportModal({
  existingIngredients,
  existingRecipes = [],
  onClose,
  onCommitImport,
}: BulkRecipeImportModalProps) {
  const [step, setStep] = useState<ModalStep>('input');
  const [rawInput, setRawInput] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [showResourcePacks, setShowResourcePacks] = useState(false);

  const [queueDishes, setQueueDishes] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [currentDishLabel, setCurrentDishLabel] = useState<string>('');
  const [drafts, setDrafts] = useState<GeneratedRecipeDraft[]>([]);
  const [expandedDraftIds, setExpandedDraftIds] = useState<Record<string, boolean>>({});
  const [retryingTempId, setRetryingTempId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef<boolean>(false);

  const parsedDishes = useMemo(() => parseDishNamesInput(rawInput), [rawInput]);
  const preparedEntries = useMemo(
    () => splitImportedDishEntries(parsedDishes),
    [parsedDishes]
  );
  const detectedSideDishesCount = useMemo(
    () => preparedEntries.filter((e) => e.courseHint === 'Guarnición').length,
    [preparedEntries]
  );

  const allergenLabelMap = useMemo(
    () => new Map(ALLERGENS.map((a) => [a.id, a.label])),
    []
  );

  const catalogPayload = useMemo(
    () =>
      existingIngredients.map((i) => ({
        id: i.id,
        name: i.name,
        unit: i.unit,
        nutritionalGroup: i.nutritionalGroup,
      })),
    [existingIngredients]
  );

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setInputError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.txt') && !lower.endsWith('.csv')) {
      setInputError('Solo se admiten archivos de texto (.txt) o CSV (.csv).');
      e.target.value = '';
      return;
    }
    if (file.size > 1024 * 1024) {
      setInputError('El archivo de lista supera 1 MB. Sube un archivo más ligero.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (!content.trim()) {
        setInputError('El archivo seleccionado está vacío.');
        return;
      }
      setRawInput((prev) => (prev.trim() ? `${prev.trim()}\n${content.trim()}` : content.trim()));
      setUploadedFileName(file.name);
    };
    reader.onerror = () => {
      setInputError('No se pudo leer el archivo seleccionado.');
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  };

  const requestSingleDish = async (
    dishName: string,
    index: number,
    signal?: AbortSignal,
    courseHint?: CourseType
  ): Promise<GeneratedRecipeDraft> => {
    const tempId = `draft-rec-${Date.now()}-${index}`;
    try {
      const generated = await generateRecipeSheet({
        dishName,
        courseHint,
        existingIngredients: catalogPayload,
        signal,
      });

      const rawIngredients: GeneratedIngredientProposal[] = Array.isArray(
        generated.ingredients
      )
        ? generated.ingredients
        : [];

      // Resolver coincidencias exactas contra la BD actual de ingredientes y tipo de producto
      const enrichedIngredients = rawIngredients.map((item) => {
        const matched = matchGeneratedIngredient(item, existingIngredients);
        const resolvedProductType = matched
          ? matched.productType ?? inferProductType(matched.name, matched.nutritionalGroup)
          : inferProductType(item.name, item.nutritionalGroup, item.productType);
        return {
          ...item,
          matchedIngredientId: matched?.id,
          productType: resolvedProductType,
        };
      });

      return {
        tempId,
        sourceDishName: dishName,
        name: generated.name || dishName,
        course:
          courseHint === 'Guarnición'
            ? 'Guarnición'
            : ((generated.course as CourseType) || courseHint || 'Primero'),
        mainGroup: (generated.mainGroup as NutritionalGroup) || 'Verdura',
        technique: (generated.technique as CulinaryTechnique) || 'Guiso',
        steps: generated.steps,
        appccNotes: generated.appccNotes,
        ingredients: enrichedIngredients,
        selected: enrichedIngredients.length > 0,
      };
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof GeminiServiceError) {
        const cleanUserError = err.userMessage
          .replace(/al servicio de IA/gi, 'al servicio de análisis')
          .replace(/El servicio de IA/gi, 'El servicio de análisis')
          .replace(/\s+con IA\b/gi, '');
        return {
          tempId,
          sourceDishName: dishName,
          name: dishName,
          course: courseHint ?? 'Primero',
          mainGroup: 'Verdura',
          technique: 'Guiso',
          steps: '',
          appccNotes: '',
          ingredients: [],
          selected: false,
          error: cleanUserError,
          technicalDetail: err.technicalDetail,
        };
      }
      const msg = err instanceof Error ? err.message : String(err);
      return {
        tempId,
        sourceDishName: dishName,
        name: dishName,
        course: courseHint ?? 'Primero',
        mainGroup: 'Verdura',
        technique: 'Guiso',
        steps: '',
        appccNotes: '',
        ingredients: [],
        selected: false,
        error: 'Error de conexión al generar esta ficha técnica.',
        technicalDetail: msg,
      };
    }
  };

  const handleStartAnalysis = async () => {
    setInputError(null);
    if (preparedEntries.length === 0) {
      setInputError('Pega al menos un nombre de plato o sube un archivo .txt / .csv.');
      return;
    }

    cancelledRef.current = false;
    const controller = new AbortController();
    abortRef.current = controller;

    setQueueDishes(preparedEntries.map((e) => e.dishName));
    setDrafts([]);
    setCurrentIndex(0);
    setCurrentDishLabel(preparedEntries[0].dishName);
    setStep('processing');

    const accumulated: GeneratedRecipeDraft[] = [];

    for (let i = 0; i < preparedEntries.length; i++) {
      if (cancelledRef.current) break;
      const entry = preparedEntries[i];
      setCurrentIndex(i);
      setCurrentDishLabel(entry.dishName);

      try {
        const draft = await requestSingleDish(
          entry.dishName,
          i,
          controller.signal,
          entry.courseHint
        );
        accumulated.push(draft);
        setDrafts([...accumulated]);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          break;
        }
      }
    }

    abortRef.current = null;
    if (accumulated.length > 0) {
      setExpandedDraftIds({ [accumulated[0].tempId]: true });
      setStep('review');
    } else {
      setStep('input');
    }
  };

  const handleStopProcessing = () => {
    cancelledRef.current = true;
    abortRef.current?.abort();
  };

  const handleRetryDraft = async (draft: GeneratedRecipeDraft) => {
    setRetryingTempId(draft.tempId);
    const regenerated = await requestSingleDish(
      draft.sourceDishName,
      Date.now(),
      undefined,
      draft.course === 'Guarnición' ? 'Guarnición' : undefined
    );
    setDrafts((prev) =>
      prev.map((d) =>
        d.tempId === draft.tempId ? { ...regenerated, tempId: draft.tempId } : d
      )
    );
    setRetryingTempId(null);
  };

  const toggleDraftSelection = (tempId: string) => {
    setDrafts((prev) =>
      prev.map((d) =>
        d.tempId === tempId && !d.error ? { ...d, selected: !d.selected } : d
      )
    );
  };

  const toggleExpandDraft = (tempId: string) => {
    setExpandedDraftIds((prev) => ({ ...prev, [tempId]: !prev[tempId] }));
  };

  const updateDraftCourse = (tempId: string, course: CourseType) => {
    setDrafts((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, course } : d))
    );
  };

  const updateDraftIngredientProductType = (
    tempId: string,
    ingredientIndex: number,
    productType: ProductType
  ) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.tempId !== tempId) return d;
        return {
          ...d,
          ingredients: d.ingredients.map((ing, idx) =>
            idx === ingredientIndex ? { ...ing, productType } : ing
          ),
        };
      })
    );
  };

  const previewCommit = useMemo(
    () => buildRecipeImportCommit(drafts, existingIngredients, 1),
    [drafts, existingIngredients]
  );

  const selectedCount = drafts.filter((d) => d.selected && !d.error).length;
  const errorCount = drafts.filter((d) => Boolean(d.error)).length;

  const handleSaveSelected = () => {
    const commit = buildRecipeImportCommit(drafts, existingIngredients, Date.now());
    if (commit.newRecipes.length === 0) return;
    onCommitImport(commit);
    onClose();
  };

  const handleImportResourcePack = (pack: DishDatabasePack) => {
    setInputError(null);
    const result = importDishPackIntoCatalog({
      pack,
      existingRecipes,
      existingIngredients,
    });

    if (result.addedRecipes.length === 0) {
      setInputError(
        `Todos los platos de «${pack.title}» ya están incluidos en tu recetario.`
      );
      return;
    }

    const totalLines = result.addedRecipes.reduce(
      (sum, rec) => sum + rec.ingredients.length,
      0
    );
    const matchedIngredientCount = Math.max(
      0,
      totalLines - result.createdIngredients.length
    );

    onCommitImport({
      newIngredients: result.createdIngredients,
      newRecipes: result.addedRecipes,
      createdIngredientNames: result.createdIngredients.map((i) => i.name),
      matchedIngredientCount,
      sourceLabel: pack.title,
    });
    onClose();
  };

  const progressPercent =
    queueDishes.length > 0
      ? Math.min(100, Math.round((drafts.length / queueDishes.length) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-import-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Cabecera */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <ListPlus className="h-5 w-5 text-emerald-800 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="bulk-import-title"
                className="font-display text-lg font-bold text-slate-900 truncate"
              >
                Importar lista de platos
              </h2>
              <p className="text-xs text-slate-500">
                Generación automática de fichas técnicas, escandallo, alérgenos y notas APPCC.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              handleStopProcessing();
              onClose();
            }}
            aria-label="Cerrar importador de platos"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenido desplazable */}
        <div className="flex-1 overflow-y-auto p-6">
          {step === 'input' && (
            <div className="space-y-5">
              {inputError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                  <span>{inputError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="bulk-dish-textarea"
                  className="text-xs font-semibold text-slate-700"
                >
                  Lista de platos (uno por línea, máx. {MAX_BATCH_DISHES} platos por lote)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="toggle-resource-packs-btn"
                    aria-expanded={showResourcePacks}
                    onClick={() => {
                      setShowResourcePacks((prev) => !prev);
                      setInputError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      showResourcePacks
                        ? 'border-emerald-800 bg-emerald-900 text-white'
                        : 'border-emerald-700/40 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                    }`}
                  >
                    <Library className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Bases de datos de platos (Recursos)
                    {showResourcePacks ? (
                      <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRawInput(SAMPLE_DISHES_TEXT);
                      setInputError(null);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Cargar ejemplo (3 platos)
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                    <FileUp className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                    Subir archivo .txt / .csv
                    <input
                      type="file"
                      accept=".txt,.csv,text/plain,text/csv"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {showResourcePacks && (
                <div
                  data-testid="modal-resource-packs-panel"
                  className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-slate-900">
                        Bases de datos disponibles en Recursos y Enlaces
                      </h3>
                      <p className="text-[11px] text-slate-600">
                        Incorpora colecciones completas con un solo clic: gramaje unificado, coste medio, alérgenos, pasos, notas APPCC e ingredientes clasificados por tipo de producto.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {DISH_DATABASE_PACKS.map((pack) => {
                      const status = getPackImportStatus(pack, existingRecipes);
                      const fullyImported = status.pendingCount === 0;

                      return (
                        <div
                          key={pack.id}
                          data-testid={`modal-resource-pack-${pack.id}`}
                          className="flex flex-col justify-between gap-2.5 rounded-md border border-slate-200 bg-white p-3.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900">
                                {pack.title}
                              </span>
                              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                                {pack.dishes.length} platos
                              </span>
                              <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                                {pack.category}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                              {pack.subtitle}
                            </p>
                            <p className="mt-1.5 text-[11px] text-slate-500 line-clamp-2">
                              {pack.dishes.map((d) => d.name).join(' · ')}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                            <span className="text-[11px] text-slate-500">
                              {fullyImported
                                ? 'Colección completa en tu recetario'
                                : status.alreadyPresentCount > 0
                                  ? `${status.pendingCount} nuevos · ${status.alreadyPresentCount} ya existen`
                                  : `${status.totalDishes} platos listos`}
                            </span>
                            {fullyImported ? (
                              <span
                                data-testid={`modal-pack-imported-${pack.id}`}
                                className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                Ya en tu recetario
                              </span>
                            ) : (
                              <button
                                type="button"
                                data-testid={`modal-import-pack-btn-${pack.id}`}
                                onClick={() => handleImportResourcePack(pack)}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-900 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
                              >
                                <Download className="h-3 w-3" aria-hidden="true" />
                                Importar en 1 clic
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <textarea
                id="bulk-dish-textarea"
                rows={8}
                value={rawInput}
                onChange={(e) => {
                  setRawInput(e.target.value);
                  setInputError(null);
                }}
                placeholder={
                  'Lentejas estofadas con verduras\nMerluza al horno con patata panadera\nArroz a la cubana\nPollo asado con ensalada de temporada'
                }
                className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                <div>
                  <strong className="font-mono tabular-nums text-slate-900">
                    {preparedEntries.length}
                  </strong>{' '}
                  {preparedEntries.length === 1
                    ? 'ficha detectada'
                    : 'fichas detectadas'}
                  {detectedSideDishesCount > 0 && (
                    <>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="font-medium text-teal-800">
                        {detectedSideDishesCount}{' '}
                        {detectedSideDishesCount === 1
                          ? 'guarnición separada automáticamente'
                          : 'guarniciones separadas automáticamente'}
                      </span>
                    </>
                  )}
                  {uploadedFileName && (
                    <>
                      <span className="mx-2 text-slate-300">·</span>
                      <span>Archivo cargado: {uploadedFileName}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {step === 'processing' && (
            <div className="space-y-6 py-4">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <Loader2
                      className="h-5 w-5 animate-spin text-emerald-800 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">
                        Analizando plato {Math.min(currentIndex + 1, queueDishes.length)} de{' '}
                        {queueDishes.length}…
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600 truncate">
                        Procesando «{currentDishLabel}» (escandallo, gramajes y APPCC)
                      </div>
                    </div>
                  </div>
                  <div className="font-mono text-sm font-semibold tabular-nums text-emerald-900 shrink-0">
                    {progressPercent}%
                  </div>
                </div>

                <div
                  className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-emerald-100"
                  role="progressbar"
                  aria-valuenow={progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full bg-emerald-800 transition-all duration-300"
                    style={{ width: `${Math.max(6, progressPercent)}%` }}
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                {queueDishes.map((dish, idx) => {
                  const done = drafts[idx];
                  const isActive = idx === currentIndex && !done;
                  return (
                    <div
                      key={`${dish}-${idx}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {done ? (
                          done.error ? (
                            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                          )
                        ) : isActive ? (
                          <Loader2 className="h-4 w-4 animate-spin text-emerald-800 shrink-0" />
                        ) : (
                          <span className="h-2 w-2 rounded-full bg-slate-300 mx-1 shrink-0" />
                        )}
                        <span
                          className={`truncate ${
                            isActive
                              ? 'font-semibold text-slate-900'
                              : done
                                ? 'text-slate-700'
                                : 'text-slate-400'
                          }`}
                        >
                          {dish}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {done
                          ? done.error
                            ? 'Error'
                            : `${done.course} · ${done.ingredients.length} ing.`
                          : isActive
                            ? 'Generando…'
                            : 'En cola'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="space-y-5">
              {/* Resumen de revisión previa */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500">Fichas seleccionadas</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-900">
                    {selectedCount} / {drafts.length}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500">Ingredientes de tu BD</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
                    {previewCommit.matchedIngredientCount}
                  </div>
                </div>
                <div className="rounded-md border border-amber-200 bg-amber-50/60 px-3.5 py-2.5">
                  <div className="text-[11px] text-amber-900">Nuevos (Precio estimado)</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-amber-950">
                    {previewCommit.newIngredients.length}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500">Incidencias</div>
                  <div
                    className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                      errorCount > 0 ? 'text-red-700' : 'text-slate-700'
                    }`}
                  >
                    {errorCount}
                  </div>
                </div>
              </div>

              {previewCommit.newIngredients.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-950">
                  <strong>Ingredientes nuevos con precio estimado:</strong>{' '}
                  {previewCommit.createdIngredientNames.join(', ')}. Se añadirán automáticamente a tu base de datos etiquetados como <strong>«Precio estimado»</strong> para que puedas ajustar su proveedor y tarifa real cuando quieras.
                </div>
              )}

              {/* Lista de fichas generadas para revisión */}
              <div className="space-y-3">
                {drafts.map((draft) => {
                  const isExpanded = Boolean(expandedDraftIds[draft.tempId]);

                  if (draft.error) {
                    return (
                      <div
                        key={draft.tempId}
                        role="alert"
                        className="rounded-lg border border-red-200 bg-red-50 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-red-900">
                                {draft.sourceDishName}
                              </div>
                              <p className="mt-0.5 text-xs text-red-800">{draft.error}</p>
                              {draft.technicalDetail && (
                                <p className="mt-1 font-mono text-[11px] text-red-700 break-words">
                                  Detalle técnico: {draft.technicalDetail}
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={retryingTempId === draft.tempId}
                            onClick={() => handleRetryDraft(draft)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-2.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                retryingTempId === draft.tempId ? 'animate-spin' : ''
                              }`}
                            />
                            Reintentar
                          </button>
                        </div>
                      </div>
                    );
                  }

                  const stats = computeDraftUnifiedStats(draft, existingIngredients);
                  const newCountInDish = draft.ingredients.filter(
                    (i) => !matchGeneratedIngredient(i, existingIngredients)
                  ).length;

                  return (
                    <div
                      key={draft.tempId}
                      data-testid={`bulk-draft-card-${draft.tempId}`}
                      className={`rounded-lg border transition-colors ${
                        draft.selected
                          ? 'border-emerald-300 bg-white'
                          : 'border-slate-200 bg-slate-50/70 opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                        <label className="flex items-start gap-3 cursor-pointer min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={draft.selected}
                            onChange={() => toggleDraftSelection(draft.tempId)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 accent-emerald-800"
                          />
                          <div className="min-w-0">
                            <div className="font-display text-sm font-bold text-slate-900">
                              {draft.name}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                              <span className="font-semibold text-emerald-900">
                                {draft.course}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{draft.mainGroup}</span>
                              <span aria-hidden="true">·</span>
                              <span>{draft.technique}</span>
                              <span aria-hidden="true">·</span>
                              <span>{draft.ingredients.length} ingredientes</span>
                              {newCountInDish > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-amber-800">
                                    {newCountInDish} nuevo{newCountInDish === 1 ? '' : 's'} (Precio estimado)
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="mt-1.5 text-xs text-slate-500">
                              Alérgenos:{' '}
                              {stats.allergens.length === 0 ? (
                                <span className="text-emerald-800 font-medium">Ninguno</span>
                              ) : (
                                <span className="text-amber-900 font-medium">
                                  {stats.allergens
                                    .map((a) => allergenLabelMap.get(a as never) ?? a)
                                    .join(', ')}
                                </span>
                              )}
                            </div>
                          </div>
                        </label>

                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            data-testid={`draft-average-cost-${draft.tempId}`}
                            className="font-mono text-sm font-semibold tabular-nums text-emerald-900 whitespace-nowrap"
                          >
                            {formatEuro(stats.averageCost)}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleExpandDraft(draft.tempId)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            {isExpanded ? (
                              <>
                                Ocultar
                                <ChevronUp className="h-3.5 w-3.5" />
                              </>
                            ) : (
                              <>
                                Revisar detalle
                                <ChevronDown className="h-3.5 w-3.5" />
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-slate-200 bg-slate-50/40 p-4 space-y-4">
                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <label
                              htmlFor={`draft-course-${draft.tempId}`}
                              className="font-semibold text-slate-700"
                            >
                              Categoría del plato:
                            </label>
                            <select
                              id={`draft-course-${draft.tempId}`}
                              value={draft.course}
                              onChange={(e) =>
                                updateDraftCourse(
                                  draft.tempId,
                                  e.target.value as CourseType
                                )
                              }
                              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800/20"
                            >
                              {COURSE_TYPES.map((courseOption) => (
                                <option key={courseOption} value={courseOption}>
                                  {courseOption === 'Guarnición'
                                    ? 'Guarnición'
                                    : courseOption}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-xs">
                              <thead>
                                <tr className="border-b border-slate-200 text-slate-500">
                                  <th className="py-1.5 pr-3 font-semibold">Ingrediente</th>
                                  <th className="px-2 py-1.5 font-semibold">Tipo de producto</th>
                                  <th className="px-2 py-1.5 text-right font-semibold">Gramaje (g)</th>
                                  <th className="py-1.5 pl-2 text-right font-semibold">Tarifa</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {draft.ingredients.map((item, idx) => {
                                  const matched = matchGeneratedIngredient(
                                    item,
                                    existingIngredients
                                  );
                                  const resolvedProductType = matched
                                    ? matched.productType ??
                                      inferProductType(matched.name, matched.nutritionalGroup)
                                    : inferProductType(
                                        item.name,
                                        item.nutritionalGroup,
                                        item.productType
                                      );
                                  const unifiedGrams = computeUnifiedPortionGrams(item.grams);

                                  return (
                                    <tr key={`${item.name}-${idx}`}>
                                      <td className="py-2 pr-3 font-medium text-slate-800">
                                        {matched ? matched.name : item.name}
                                      </td>
                                      <td className="px-2 py-2">
                                        {matched ? (
                                          <span className="text-slate-700">
                                            {resolvedProductType}
                                          </span>
                                        ) : (
                                          <select
                                            aria-label={`Tipo de producto para ${item.name}`}
                                            value={resolvedProductType}
                                            onChange={(e) =>
                                              updateDraftIngredientProductType(
                                                draft.tempId,
                                                idx,
                                                e.target.value as ProductType
                                              )
                                            }
                                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800/20"
                                          >
                                            {PRODUCT_TYPES.map((pt) => (
                                              <option key={pt} value={pt}>
                                                {pt}
                                              </option>
                                            ))}
                                          </select>
                                        )}
                                      </td>
                                      <td className="px-2 py-2 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                                        {unifiedGrams} g
                                      </td>
                                      <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                        {matched
                                          ? `${formatEuro(matched.pricePerUnit)}/${matched.unit}`
                                          : `~${formatEuro(item.estimatedPricePerUnit)}/${item.unit}`}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                            <div>
                              <div className="font-semibold text-slate-700 mb-1">
                                Elaboración paso a paso
                              </div>
                              <p className="whitespace-pre-line text-slate-600 leading-relaxed">
                                {draft.steps}
                              </p>
                            </div>
                            <div>
                              <div className="font-semibold text-slate-700 mb-1">
                                Control APPCC y temperaturas críticas
                              </div>
                              <p className="whitespace-pre-line text-slate-600 leading-relaxed">
                                {draft.appccNotes}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Pie del modal */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          {step === 'input' && (
            <div className="ml-auto flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={preparedEntries.length === 0}
                onClick={handleStartAnalysis}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                Analizar y generar fichas ({preparedEntries.length})
              </button>
            </div>
          )}

          {step === 'processing' && (
            <>
              <span className="text-xs text-slate-500">
                Puedes detener el lote en cualquier momento y conservar los platos ya generados.
              </span>
              <button
                type="button"
                onClick={handleStopProcessing}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
              >
                <StopCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Detener análisis
              </button>
            </>
          )}

          {step === 'review' && (
            <>
              <button
                type="button"
                onClick={() => setStep('input')}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Volver a la lista
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={handleSaveSelected}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Guardar {selectedCount} {selectedCount === 1 ? 'ficha' : 'fichas'} en el recetario
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
