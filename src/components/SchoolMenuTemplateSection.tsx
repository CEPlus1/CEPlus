import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChefHat,
  FileUp,
  Loader2,
  Package,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  GeneratedRecipeDraft,
  Ingredient,
  Recipe,
  SchoolCalendarConfig,
} from '../types';
import {
  extractSchoolMenuFromDocument,
  GeminiServiceError,
  generateRecipeSheet,
} from '../services/geminiService';
import {
  buildSchoolInitialMenuImportCommit,
  collectUniqueDishesToGenerate,
  SchoolInitialMenuImportPayload,
} from '../utils/schoolInitialMenuImport';

interface SchoolMenuTemplateSectionProps {
  schoolName: string;
  recipes: Recipe[];
  ingredients: Ingredient[];
  calendarConfig?: Partial<SchoolCalendarConfig> | null;
  initialImport: SchoolInitialMenuImportPayload | null;
  onChangeInitialImport: (next: SchoolInitialMenuImportPayload | null) => void;
  onAnalyzingChange?: (analyzing: boolean) => void;
}

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const RECIPE_GENERATION_CONCURRENCY = 3;

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () =>
      reject(new Error('No se pudo leer el contenido del documento seleccionado.'));
    reader.readAsText(file, 'utf-8');
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () =>
      reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

export function SchoolMenuTemplateSection({
  schoolName,
  recipes,
  ingredients,
  calendarConfig,
  initialImport,
  onChangeInitialImport,
  onAnalyzingChange,
}: SchoolMenuTemplateSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [progressDetail, setProgressDetail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | null>(null);

  useEffect(() => {
    onAnalyzingChange?.(analyzing);
  }, [analyzing, onAnalyzingChange]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleCancelAnalysis = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setAnalyzing(false);
    setProgressPercent(0);
    setProgressLabel('');
    setProgressDetail('');
  };

  const handleClearImport = () => {
    onChangeInitialImport(null);
    setError(null);
    setPartialWarning(null);
  };

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    setError(null);
    setPartialWarning(null);

    if (file.size > MAX_UPLOAD_BYTES) {
      setError(
        'El archivo supera el límite de 12 MB. Comprime el PDF o la imagen e inténtalo de nuevo.'
      );
      return;
    }

    const lower = file.name.toLowerCase();
    const isTextDoc =
      file.type === 'text/html' ||
      file.type === 'text/plain' ||
      file.type === 'text/csv' ||
      lower.endsWith('.html') ||
      lower.endsWith('.htm') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.csv');
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isDocx =
      file.type ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      lower.endsWith('.docx') ||
      lower.endsWith('.doc');
    const isImage =
      file.type.startsWith('image/') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.png') ||
      lower.endsWith('.webp');

    if (!isTextDoc && !isPdf && !isDocx && !isImage) {
      setError(
        'Formato no soportado. Adjunta un archivo PDF, imagen (JPG/PNG/WebP), Word (.docx), HTML, CSV o texto.'
      );
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setAnalyzing(true);
    setProgressPercent(12);
    setProgressLabel('Analizando menú inicial y generando recetario e ingredientes...');
    setProgressDetail(`Leyendo fechas y platos de «${file.name}»`);

    try {
      // Fase 1: Extraer fechas, días lectivos y platos del documento adjunto
      const extractedDoc = isTextDoc
        ? await extractSchoolMenuFromDocument({
            fileName: file.name,
            schoolName: schoolName.trim() || 'Centro Escolar',
            mimeType: file.type || 'text/plain',
            textContent: await readFileAsText(file),
            signal: controller.signal,
          })
        : await extractSchoolMenuFromDocument({
            fileName: file.name,
            schoolName: schoolName.trim() || 'Centro Escolar',
            mimeType:
              file.type ||
              (isPdf
                ? 'application/pdf'
                : isDocx
                  ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                  : 'image/jpeg'),
            fileBase64: await readFileAsDataUrl(file),
            signal: controller.signal,
          });

      if (controller.signal.aborted) return;

      // Fase 2: Identificar platos nuevos que aún no existen en el recetario
      const { pending } = collectUniqueDishesToGenerate(extractedDoc.days, recipes);
      const totalPending = pending.length;

      setProgressPercent(28);
      if (totalPending > 0) {
        setProgressDetail(
          `Creando fichas técnicas e ingredientes (0 de ${totalPending} platos nuevos)`
        );
      } else {
        setProgressDetail('Enlazando los platos detectados con el calendario del centro');
      }

      const catalogSummary = ingredients.map((ing) => ({
        id: ing.id,
        name: ing.name,
        unit: ing.unit,
        nutritionalGroup: ing.nutritionalGroup,
      }));

      const generatedDrafts: GeneratedRecipeDraft[] = [];
      let completedCount = 0;
      let failedCount = 0;
      let nextIndex = 0;

      const worker = async () => {
        while (nextIndex < totalPending) {
          if (controller.signal.aborted) return;
          const currentIdx = nextIndex;
          nextIndex += 1;
          const target = pending[currentIdx];

          try {
            const generated = await generateRecipeSheet({
              dishName: target.dishName,
              courseHint: target.courseHint,
              existingIngredients: catalogSummary,
              signal: controller.signal,
            });
            generatedDrafts.push({
              tempId: `init-dish-${currentIdx}-${Date.now()}`,
              sourceDishName: target.dishName,
              name: generated.name,
              course: generated.course,
              mainGroup: generated.mainGroup,
              technique: generated.technique,
              steps: generated.steps,
              appccNotes: generated.appccNotes,
              ingredients: generated.ingredients,
              selected: true,
            });
          } catch (dishErr) {
            if (controller.signal.aborted) return;
            failedCount += 1;
            console.warn(
              `No se pudo generar la ficha de "${target.dishName}":`,
              dishErr
            );
          } finally {
            completedCount += 1;
            if (!controller.signal.aborted) {
              const pct = Math.min(
                94,
                28 + Math.round((completedCount / Math.max(1, totalPending)) * 66)
              );
              setProgressPercent(pct);
              setProgressDetail(
                `Generando fichas técnicas e ingredientes (${completedCount} de ${totalPending} platos nuevos)`
              );
            }
          }
        }
      };

      if (totalPending > 0) {
        const workersCount = Math.min(RECIPE_GENERATION_CONCURRENCY, totalPending);
        await Promise.all(Array.from({ length: workersCount }, () => worker()));
      }

      if (controller.signal.aborted) return;

      // Fase 3: Construir el paquete atómico (Planificador + Recetario + Ingredientes)
      setProgressPercent(98);
      setProgressDetail('Preparando el volcado al Planificador, Recetario e Ingredientes');

      const commitPayload = buildSchoolInitialMenuImportCommit({
        extractedDoc,
        generatedDrafts,
        existingRecipes: recipes,
        existingIngredients: ingredients,
        referenceDate: new Date(),
        calendarConfig,
      });

      if (
        commitPayload.plannedDaysCount === 0 &&
        commitPayload.newRecipes.length === 0 &&
        Object.keys(commitPayload.holidaysByDate).length === 0
      ) {
        setError(
          'No se pudieron completar platos válidos a partir del menú adjunto. Revisa el archivo e inténtalo de nuevo.'
        );
        return;
      }

      onChangeInitialImport(commitPayload);
      if (failedCount > 0) {
        setPartialWarning(
          `${failedCount} ${failedCount === 1 ? 'plato no pudo completarse' : 'platos no pudieron completarse'} y se omitió del volcado.`
        );
      }
      setProgressPercent(100);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof GeminiServiceError) {
        setError(err.userMessage.replace(/\s+con IA\b/gi, '').replace(/\bLa IA\b/g, 'El sistema'));
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo analizar el menú adjunto. Comprueba el archivo e inténtalo de nuevo.'
        );
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setAnalyzing(false);
    }
  };

  return (
    <div
      data-testid="school-initial-menu-section"
      className="rounded-md border border-slate-200 bg-slate-50/70 p-4 space-y-3"
    >
      <div className="min-w-0">
        <h3 className="text-xs font-semibold text-slate-900">
          Adjuntar menú para un análisis inicial
        </h3>
        <p className="mt-0.5 text-[11px] text-slate-600">
          Sube un menú en PDF, imagen o documento. Se rellenará automáticamente el Planificador por fecha (o en la semana anterior si no incluye fechas), se crearán los platos nuevos en el Recetario y se darán de alta sus ingredientes.
        </p>
      </div>

      {/* Indicador de progreso limpio durante el análisis */}
      {analyzing && (
        <div
          data-testid="school-initial-menu-progress"
          role="status"
          aria-live="polite"
          className="rounded-md border border-emerald-200 bg-white p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-emerald-800"
                aria-hidden="true"
              />
              <span className="text-xs font-semibold text-emerald-950 truncate">
                {progressLabel ||
                  'Analizando menú inicial y generando recetario e ingredientes...'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancelAnalysis}
              className="shrink-0 text-[11px] font-medium text-slate-500 hover:text-red-700"
            >
              Cancelar
            </button>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-800 transition-all duration-300"
              style={{ width: `${Math.max(8, progressPercent)}%` }}
            />
          </div>
          {progressDetail && (
            <p className="text-[11px] text-slate-600">{progressDetail}</p>
          )}
        </div>
      )}

      {/* Resumen del menú listo para volcar al guardar el colegio */}
      {!analyzing && initialImport && (
        <div
          data-testid="school-initial-menu-summary"
          className="rounded-md border border-emerald-200 bg-white p-3 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-950 truncate">
                  Menú inicial listo · {initialImport.fileName}
                </p>
                <p className="text-[11px] text-slate-600">
                  {initialImport.summary}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearImport}
              aria-label="Quitar menú inicial adjunto"
              className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-2 sm:grid-cols-3">
            <div className="flex items-start gap-2 text-[11px]">
              <CalendarDays
                className="h-3.5 w-3.5 shrink-0 text-emerald-800 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">
                  {initialImport.plannedDaysCount}{' '}
                  {initialImport.plannedDaysCount === 1
                    ? 'día planificado'
                    : 'días planificados'}
                </div>
                <div className="text-slate-500">
                  {initialImport.dateRangeLabel}
                  {initialImport.usedPreviousWeekFallback
                    ? ' (semana anterior)'
                    : ''}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 text-[11px]">
              <ChefHat
                className="h-3.5 w-3.5 shrink-0 text-emerald-800 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">
                  {initialImport.newRecipes.length}{' '}
                  {initialImport.newRecipes.length === 1
                    ? 'plato nuevo'
                    : 'platos nuevos'}
                </div>
                <div className="text-slate-500">
                  {initialImport.reusedRecipesCount > 0
                    ? `${initialImport.reusedRecipesCount} ya existentes en recetario`
                    : 'Directos al recetario'}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 text-[11px]">
              <Package
                className="h-3.5 w-3.5 shrink-0 text-emerald-800 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">
                  {initialImport.newIngredients.length}{' '}
                  {initialImport.newIngredients.length === 1
                    ? 'ingrediente nuevo'
                    : 'ingredientes nuevos'}
                </div>
                <div className="text-slate-500">
                  Con tipo de producto y precio
                </div>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-emerald-900/90">
            Al guardar el centro se volcarán automáticamente en el Planificador de Menús, Recetario y Fichas Técnicas e Ingredientes.
          </p>
        </div>
      )}

      {partialWarning && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{partialWarning}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <input
        ref={fileInputRef}
        id="school-initial-menu-input"
        data-testid="school-initial-menu-input"
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp,.docx,.doc,text/html,.html,.htm,text/plain,.txt,text/csv,.csv"
        onChange={handleFileSelected}
        className="sr-only"
      />

      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor="school-initial-menu-input"
          className={`inline-flex items-center gap-1.5 rounded-md border border-emerald-800 bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap ${
            analyzing ? 'pointer-events-none opacity-60' : 'cursor-pointer'
          }`}
        >
          {analyzing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Analizando menú inicial...
            </>
          ) : (
            <>
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              {initialImport
                ? 'Sustituir archivo de menú'
                : 'Adjuntar menú (PDF, imagen o documento)'}
            </>
          )}
        </label>
      </div>
    </div>
  );
}
