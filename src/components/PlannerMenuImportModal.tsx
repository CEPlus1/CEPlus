import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  FileText,
  FileUp,
  Loader2,
  Package,
  X,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import {
  GeneratedRecipeDraft,
  HolidayEntry,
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

interface PlannerMenuImportModalProps {
  schoolName: string;
  recipes: Recipe[];
  ingredients: Ingredient[];
  calendarConfig?: Partial<SchoolCalendarConfig> | null;
  existingHolidaysByDate?: Record<string, HolidayEntry>;
  visibleWeekReferenceDate: Date;
  visibleWeekLabel?: string;
  onClose: () => void;
  onImportComplete: (payload: SchoolInitialMenuImportPayload) => void;
}

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const RECIPE_GENERATION_CONCURRENCY = 3;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () =>
      reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function sanitizeErrorMessage(raw: string): string {
  return raw
    .replace(/al servicio de IA/gi, 'al servicio de análisis')
    .replace(/El servicio de IA/gi, 'El servicio de análisis')
    .replace(/con IA/gi, 'automáticamente')
    .replace(/\bIA\b/g, 'análisis');
}

export function PlannerMenuImportModal({
  schoolName,
  recipes,
  ingredients,
  calendarConfig,
  existingHolidaysByDate,
  visibleWeekReferenceDate,
  visibleWeekLabel,
  onClose,
  onImportComplete,
}: PlannerMenuImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressDetail, setProgressDetail] = useState('');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleCancel = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    onClose();
  };

  const processMenuFile = async (file: File) => {
    setError(null);

    if (file.size > MAX_UPLOAD_BYTES) {
      setError(
        'El archivo supera el límite de 12 MB. Comprime el PDF, el documento o la imagen e inténtalo de nuevo.'
      );
      return;
    }

    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isDocx =
      file.type ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      file.type === 'application/msword' ||
      lower.endsWith('.docx') ||
      lower.endsWith('.doc');
    const isImage =
      file.type.startsWith('image/') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.png') ||
      lower.endsWith('.webp');

    if (!isPdf && !isDocx && !isImage) {
      setError(
        'Formato no admitido. Adjunta un menú en formato imagen (JPG/PNG), Word (.doc/.docx) o PDF.'
      );
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSelectedFileName(file.name);
    setAnalyzing(true);
    setProgressPercent(12);
    setProgressDetail(`Leyendo fechas y platos de «${file.name}»...`);

    try {
      const fileBase64 = await readFileAsDataUrl(file);
      const resolvedMime =
        file.type ||
        (isPdf
          ? 'application/pdf'
          : lower.endsWith('.docx')
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : lower.endsWith('.doc')
              ? 'application/msword'
              : 'image/jpeg');

      const extractedDoc = await extractSchoolMenuFromDocument({
        fileName: file.name,
        schoolName: schoolName.trim() || 'Centro Escolar',
        mimeType: resolvedMime,
        fileBase64,
        referenceYear: visibleWeekReferenceDate.getFullYear(),
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const { pending } = collectUniqueDishesToGenerate(
        extractedDoc.days,
        recipes
      );
      const totalPending = pending.length;

      setProgressPercent(30);
      if (totalPending > 0) {
        setProgressDetail(
          `Creando fichas técnicas e ingredientes (0 de ${totalPending} platos nuevos)...`
        );
      } else {
        setProgressDetail('Asignando los platos al calendario de planificación...');
      }

      const catalogSummary = ingredients.map((ing) => ({
        id: ing.id,
        name: ing.name,
        unit: ing.unit,
        nutritionalGroup: ing.nutritionalGroup,
      }));

      const generatedDrafts: GeneratedRecipeDraft[] = [];
      let completedCount = 0;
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
              tempId: `planner-import-dish-${currentIdx}-${Date.now()}`,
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
            console.warn(
              `No se pudo completar la ficha de "${target.dishName}":`,
              dishErr
            );
          } finally {
            completedCount += 1;
            if (!controller.signal.aborted) {
              const pct = Math.min(
                94,
                30 + Math.round((completedCount / Math.max(1, totalPending)) * 64)
              );
              setProgressPercent(pct);
              setProgressDetail(
                `Creando fichas técnicas e ingredientes (${completedCount} de ${totalPending} platos nuevos)...`
              );
            }
          }
        }
      };

      if (totalPending > 0) {
        const workers = Array.from(
          { length: Math.min(RECIPE_GENERATION_CONCURRENCY, totalPending) },
          () => worker()
        );
        await Promise.all(workers);
      }

      if (controller.signal.aborted) return;

      const payload = buildSchoolInitialMenuImportCommit({
        extractedDoc,
        generatedDrafts,
        existingRecipes: recipes,
        existingIngredients: ingredients,
        referenceDate: visibleWeekReferenceDate,
        calendarConfig,
        undatedFallbackMode: 'current_week',
        existingHolidaysByDate,
      });

      if (payload.plannedDaysCount === 0 && payload.newRecipes.length === 0) {
        setAnalyzing(false);
        setProgressPercent(0);
        setError(
          'No se detectaron platos válidos en el archivo adjunto. Prueba con una imagen más nítida, un PDF o un Word (.docx).'
        );
        return;
      }

      setProgressPercent(100);
      setAnalyzing(false);
      onImportComplete(payload);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (controller.signal.aborted) return;

      setAnalyzing(false);
      setProgressPercent(0);
      if (err instanceof GeminiServiceError) {
        setError(sanitizeErrorMessage(err.userMessage));
      } else {
        setError(
          sanitizeErrorMessage(
            err instanceof Error
              ? err.message
              : 'No se pudo procesar el documento de menú. Inténtalo de nuevo.'
          )
        );
      }
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (!file) return;
    void processMenuFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (analyzing) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    void processMenuFile(file);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="planner-import-menu-title"
      data-testid="planner-import-menu-modal"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Cabecera */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900">
              <FileUp className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="planner-import-menu-title"
                className="font-display text-lg font-bold text-slate-900 truncate"
              >
                Importar menú
              </h2>
              <p className="text-xs text-slate-500">
                Carga un menú en imagen (JPG/PNG), Word (.doc/.docx) o PDF para {schoolName}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Cerrar importador de menú"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cuerpo */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div
              role="alert"
              data-testid="planner-import-menu-error"
              className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
            >
              <AlertCircle
                className="h-4 w-4 shrink-0 mt-0.5 text-red-600"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {analyzing ? (
            <div
              data-testid="planner-import-menu-loading"
              className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Loader2
                    className="h-5 w-5 animate-spin text-emerald-800 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">
                      Analizando menú y cargando platos...
                    </div>
                    <div className="mt-0.5 text-xs text-slate-600 truncate">
                      {progressDetail || `Procesando «${selectedFileName}»`}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-emerald-900 shrink-0">
                  {progressPercent}%
                </span>
              </div>

              <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-emerald-100"
                role="progressbar"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-emerald-800 transition-all duration-300"
                  style={{ width: `${Math.max(8, progressPercent)}%` }}
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Se están asignando las fechas en el calendario y creando las fichas técnicas e ingredientes nuevos.
              </p>
            </div>
          ) : (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`rounded-lg border-2 border-dashed p-7 text-center transition-colors ${
                  isDragging
                    ? 'border-emerald-700 bg-emerald-50/60'
                    : 'border-slate-300 bg-slate-50/60 hover:border-emerald-700/60 hover:bg-emerald-50/30'
                }`}
              >
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-md border border-slate-200 bg-white text-emerald-900 shadow-2xs">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  Arrastra aquí tu archivo de menú o selecciónalo desde tu equipo
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Formatos admitidos: imagen (JPG, PNG), Word (.doc, .docx) o PDF · Máx. 12 MB
                </p>

                <div className="mt-4">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800">
                    <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                    Seleccionar archivo de menú
                    <input
                      ref={fileInputRef}
                      type="file"
                      data-testid="planner-menu-import-file-input"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <CalendarDays
                      className="h-3.5 w-3.5 text-emerald-800 shrink-0"
                      aria-hidden="true"
                    />
                    Planificador
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    Coloca primero, segundo y postre en sus fechas exactas
                    {visibleWeekLabel
                      ? ` (o en la semana ${visibleWeekLabel.charAt(0).toLowerCase()}${visibleWeekLabel.slice(1)} si no trae fechas)`
                      : ' (o en la semana visible si no trae fechas)'}
                    .
                  </p>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <BookOpen
                      className="h-3.5 w-3.5 text-emerald-800 shrink-0"
                      aria-hidden="true"
                    />
                    Fichas técnicas
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    Crea automáticamente cada plato nuevo con gramaje unificado, coste medio, alérgenos y APPCC.
                  </p>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Package
                      className="h-3.5 w-3.5 text-emerald-800 shrink-0"
                      aria-hidden="true"
                    />
                    Ingredientes
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    Añade los ingredientes nuevos con su tipo de producto y tarifa estimada inicial.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Pie */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {analyzing ? 'Cancelar importación' : 'Cerrar'}
          </button>
        </div>
      </div>
    </div>
  );
}
