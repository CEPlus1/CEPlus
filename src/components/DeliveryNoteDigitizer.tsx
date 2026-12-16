import {
  AlertCircle,
  Archive,
  ArrowRight,
  CheckCircle2,
  Download,
  FileScan,
  FileText,
  ImageUp,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  DeliveryNoteData,
  DeliveryNoteItem,
  DeliveryNoteSyncOverride,
  DeliveryNoteSyncResult,
  DeliveryNoteUnit,
  Ingredient,
  School,
} from '../types';
import { formatEuro, formatNumber } from '../utils/calculations';
import {
  buildDeliveryNoteCsv,
  suggestIngredientMatch,
} from '../utils/deliveryNoteUtils';
import { computeDeliveryNoteTotals } from '../utils/deliveryNotesArchive';
import { prepareDeliveryNoteImage } from '../utils/imageUtils';
import { inferProductType } from '../utils/recipeImportUtils';
import {
  GeminiServiceError,
  analyzeDeliveryNoteImage,
} from '../services/geminiService';
import { CePlusLogo } from './CePlusLogo';

interface DeliveryNoteDigitizerProps {
  school: School;
  ingredients: Ingredient[];
  onSaveDeliveryNote: (params: {
    note: DeliveryNoteData;
    imageDataUrl?: string | null;
    fileName?: string;
    overrides?: DeliveryNoteSyncOverride[];
  }) => DeliveryNoteSyncResult | null;
  onOpenHistory?: (selectedNoteId?: string) => void;
}

interface MatchRowState {
  itemId: string;
  productName: string;
  unit: DeliveryNoteUnit;
  detectedUnitPrice: number;
  selected: boolean;
  /** '' significa crear ingrediente nuevo; un ID existente actualiza ese ingrediente */
  ingredientId: string;
  targetPrice: string;
  confidence: number;
}

function createEmptyNote(): DeliveryNoteData {
  return {
    supplierName: '',
    documentDate: new Date().toISOString().slice(0, 10),
    documentNumber: '',
    notes: '',
    items: [],
  };
}

export function DeliveryNoteDigitizer({
  school,
  ingredients,
  onSaveDeliveryNote,
  onOpenHistory,
}: DeliveryNoteDigitizerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imagePayload, setImagePayload] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    technicalDetail?: string;
  } | null>(null);
  const [successBanner, setSuccessBanner] = useState<{
    message: string;
    savedNoteId?: string;
  } | null>(null);

  const [note, setNote] = useState<DeliveryNoteData>(createEmptyNote);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);

  // Estado del asistente de revisión detallada de emparejamiento
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [matchRows, setMatchRows] = useState<MatchRowState[]>([]);

  const sortedIngredients = useMemo(
    () => [...ingredients].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [ingredients]
  );

  const ingredientsMap = useMemo(
    () => new Map(ingredients.map((i) => [i.id, i])),
    [ingredients]
  );

  const totals = useMemo(
    () => computeDeliveryNoteTotals(note.items),
    [note.items]
  );

  const validItemsCount = useMemo(
    () => note.items.filter((it) => it.productName.trim().length > 0).length,
    [note.items]
  );

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorState(null);
    setSuccessBanner(null);

    try {
      const prepared = await prepareDeliveryNoteImage(file);
      setPreviewUrl(prepared.previewDataUrl);
      setImagePayload({ base64: prepared.base64, mimeType: prepared.mimeType });
      setFileName(file.name);
    } catch (err) {
      setErrorState({
        message: 'No se pudo cargar la imagen del albarán.',
        technicalDetail:
          err instanceof Error ? `${err.name}: ${err.message}` : String(err),
      });
    }
  };

  const handleAnalyzeDocument = async () => {
    if (!imagePayload) {
      setErrorState({ message: 'Sube primero la foto o imagen del albarán.' });
      return;
    }

    setAnalyzing(true);
    setErrorState(null);
    setSuccessBanner(null);

    try {
      const analyzed = await analyzeDeliveryNoteImage({
        imageBase64: imagePayload.base64,
        mimeType: imagePayload.mimeType,
      });

      const items: DeliveryNoteItem[] = analyzed.items.map((it, idx) => ({
        id: it.id || `alb-row-${Date.now()}-${idx}`,
        productName: String(it.productName ?? ''),
        quantity: Number(it.quantity) || 0,
        unit:
          it.unit === 'L' || it.unit === 'ud' || it.unit === 'kg'
            ? it.unit
            : 'kg',
        unitPrice: Number(it.unitPrice) || 0,
        vatPercent:
          typeof it.vatPercent === 'number' && Number.isFinite(it.vatPercent)
            ? it.vatPercent
            : 0,
        totalAmount: Number(it.totalAmount) || 0,
      }));

      setNote({
        supplierName: analyzed.supplierName,
        documentDate: analyzed.documentDate,
        documentNumber: analyzed.documentNumber,
        notes: analyzed.notes,
        items,
      });
      setHasAnalyzed(true);
      setSuccessBanner({
        message:
          items.length > 0
            ? `Albarán analizado: ${items.length} línea${items.length === 1 ? '' : 's'} detectada${items.length === 1 ? '' : 's'}. Revisa los importes y pulsa «Guardar albarán y sincronizar» para archivarlo y actualizar Ingredientes.`
            : 'Albarán analizado, pero no se detectaron líneas legibles. Puedes añadirlas manualmente en la tabla.',
      });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        setErrorState({
          message: err.userMessage,
          technicalDetail: err.technicalDetail,
        });
      } else {
        setErrorState({
          message: 'No se pudo conectar con el servicio de análisis de albaranes.',
          technicalDetail:
            err instanceof Error ? `${err.name}: ${err.message}` : String(err),
        });
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUpdateItem = (
    id: string,
    field: keyof DeliveryNoteItem,
    rawValue: string
  ) => {
    setNote((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== id) return item;
        if (field === 'productName') {
          return { ...item, productName: rawValue };
        }
        if (field === 'unit') {
          return { ...item, unit: rawValue as DeliveryNoteUnit };
        }
        const num = Math.max(0, parseFloat(rawValue.replace(',', '.')) || 0);
        if (field === 'quantity') {
          return {
            ...item,
            quantity: num,
            totalAmount: Number((num * item.unitPrice).toFixed(2)),
          };
        }
        if (field === 'unitPrice') {
          return {
            ...item,
            unitPrice: num,
            totalAmount: Number((item.quantity * num).toFixed(2)),
          };
        }
        if (field === 'vatPercent') {
          return {
            ...item,
            vatPercent: Math.min(100, num),
          };
        }
        if (field === 'totalAmount') {
          return {
            ...item,
            totalAmount: num,
          };
        }
        return item;
      }),
    }));
  };

  const handleAddEmptyRow = () => {
    setHasAnalyzed(true);
    setNote((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `alb-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productName: '',
          quantity: 1,
          unit: 'kg',
          unitPrice: 0,
          vatPercent: 0,
          totalAmount: 0,
        },
      ],
    }));
  };

  const handleRemoveRow = (id: string) => {
    setNote((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== id),
    }));
  };

  const handleClearImage = () => {
    setPreviewUrl(null);
    setImagePayload(null);
    setFileName('');
    setErrorState(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleExportCsv = () => {
    const csv = buildDeliveryNoteCsv(school.name, note);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeDoc = (note.documentNumber || note.documentDate || 'albaran')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    link.download = `ceplus-albaran-${safeDoc}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintDeliveryNote = () => {
    window.print();
  };

  const buildSyncFeedbackMessage = (result: DeliveryNoteSyncResult): string => {
    const parts: string[] = [];
    if (result.createdCount > 0) {
      parts.push(
        `${result.createdCount} ingrediente${result.createdCount === 1 ? '' : 's'} nuevo${result.createdCount === 1 ? '' : 's'} añadido${result.createdCount === 1 ? '' : 's'}`
      );
    }
    if (result.updatedCount > 0) {
      parts.push(
        `${result.updatedCount} ingrediente${result.updatedCount === 1 ? '' : 's'} actualizado${result.updatedCount === 1 ? '' : 's'}`
      );
    }
    const syncSummary =
      parts.length > 0
        ? `Base de Ingredientes sincronizada: ${parts.join(' y ')}.`
        : 'Albarán archivado correctamente.';

    return `Albarán guardado en el histórico. ${syncSummary}`;
  };

  const handleDirectSaveAndSync = () => {
    if (validItemsCount === 0) {
      setErrorState({
        message: 'Añade al menos una línea con nombre de producto antes de guardar el albarán.',
      });
      return;
    }

    setErrorState(null);
    const result = onSaveDeliveryNote({
      note,
      imageDataUrl: previewUrl,
      fileName,
    });

    if (!result) return;

    setSuccessBanner({
      message: buildSyncFeedbackMessage(result),
      savedNoteId: result.archivedNote.id,
    });
  };

  const openCostWizard = () => {
    const validItems = note.items.filter(
      (it) => it.productName.trim().length > 0
    );
    const initialMatches: MatchRowState[] = validItems.map((it) => {
      const suggestion = suggestIngredientMatch(it.productName, ingredients);
      const isStrongMatch =
        Boolean(suggestion.ingredientId) && suggestion.confidence >= 0.55;
      return {
        itemId: it.id,
        productName: it.productName,
        unit: it.unit,
        detectedUnitPrice: it.unitPrice,
        selected: true,
        ingredientId: isStrongMatch ? suggestion.ingredientId ?? '' : '',
        targetPrice: it.unitPrice.toFixed(2),
        confidence: suggestion.confidence,
      };
    });
    setMatchRows(initialMatches);
    setIsWizardOpen(true);
  };

  const selectedSyncCount = matchRows.filter((r) => r.selected).length;
  const selectedCreateCount = matchRows.filter(
    (r) => r.selected && !r.ingredientId
  ).length;
  const selectedUpdateCount = matchRows.filter(
    (r) => r.selected && Boolean(r.ingredientId)
  ).length;

  const handleConfirmWizardSaveAndSync = () => {
    const overrides: DeliveryNoteSyncOverride[] = matchRows.map((row) => {
      if (!row.selected) {
        return { itemId: row.itemId, mode: 'skip' };
      }
      const parsedPrice = parseFloat(row.targetPrice.replace(',', '.'));
      const validPrice =
        Number.isFinite(parsedPrice) && parsedPrice >= 0
          ? Number(parsedPrice.toFixed(2))
          : row.detectedUnitPrice;

      if (row.ingredientId) {
        return {
          itemId: row.itemId,
          mode: 'update',
          ingredientId: row.ingredientId,
          targetPrice: validPrice,
        };
      }
      return {
        itemId: row.itemId,
        mode: 'create',
        targetPrice: validPrice,
      };
    });

    const result = onSaveDeliveryNote({
      note,
      imageDataUrl: previewUrl,
      fileName,
      overrides,
    });

    setIsWizardOpen(false);
    if (!result) return;

    setSuccessBanner({
      message: buildSyncFeedbackMessage(result),
      savedNoteId: result.archivedNote.id,
    });
  };

  return (
    <div className="space-y-6">
      {/* Cabecera solo visible al imprimir el albarán */}
      <div className="hidden print-only border-b border-slate-300 pb-4 mb-4">
        <div className="flex items-center justify-between gap-4">
          <CePlusLogo />
          <div className="flex items-center gap-3 text-right">
            <div>
              <div className="font-display text-base font-bold text-slate-900">
                {school.name}
              </div>
              <div className="text-xs text-slate-600">
                Albarán digitalizado · {note.supplierName || 'Sin proveedor'} · Doc.{' '}
                {note.documentNumber || '—'} · {note.documentDate || '—'}
              </div>
            </div>
            {school.logoDataUrl && (
              <img
                src={school.logoDataUrl}
                alt={`Logotipo de ${school.name}`}
                className="h-11 w-11 rounded object-contain border border-slate-200 bg-white p-0.5"
              />
            )}
          </div>
        </div>
      </div>

      {/* Mensajes de estado */}
      {errorState && (
        <div
          role="alert"
          data-testid="delivery-note-error-alert"
          className="no-print flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-medium text-red-900">{errorState.message}</p>
              {errorState.technicalDetail && (
                <p
                  data-testid="delivery-note-error-technical"
                  className="rounded border border-red-200/80 bg-white/80 px-2.5 py-1.5 font-mono text-[11px] leading-snug text-red-800 break-words"
                >
                  Detalle técnico: {errorState.technicalDetail}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setErrorState(null)}
            className="text-red-700 hover:underline shrink-0 font-medium"
          >
            Cerrar
          </button>
        </div>
      )}

      {successBanner && (
        <div
          data-testid="delivery-note-sync-banner"
          className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
            <span>{successBanner.message}</span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {successBanner.savedNoteId && onOpenHistory && (
              <button
                type="button"
                data-testid="open-saved-note-history-btn"
                onClick={() => onOpenHistory(successBanner.savedNoteId)}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/60"
              >
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                Ver en el histórico
              </button>
            )}
            <button
              type="button"
              onClick={() => setSuccessBanner(null)}
              className="text-emerald-800 hover:underline shrink-0"
            >
              Ocultar
            </button>
          </div>
        </div>
      )}

      {/* Zona principal: Subida + Vista previa (izquierda) y Datos extraídos editables (derecha) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Panel de carga de foto del albarán */}
        <section className="no-print xl:col-span-4 rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              1. Foto o escaneo del albarán
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Sube una fotografía del albarán de entrega (JPG, PNG o WebP) para extraer proveedor, fechas, cantidades y precios automáticamente.
            </p>
          </div>

          <input
            ref={fileInputRef}
            id="delivery-note-upload"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="sr-only"
          />

          {!previewUrl ? (
            <label
              htmlFor="delivery-note-upload"
              className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-10 text-center transition-colors hover:border-emerald-700 hover:bg-emerald-50/30"
            >
              <ImageUp className="h-8 w-8 text-slate-400" aria-hidden="true" />
              <span className="mt-2.5 text-xs font-semibold text-slate-800">
                Seleccionar foto del albarán
              </span>
              <span className="mt-1 text-[11px] text-slate-500">
                Formatos JPG, PNG o WebP
              </span>
            </label>
          ) : (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-100">
                <img
                  src={previewUrl}
                  alt="Vista previa del albarán subido"
                  className="max-h-72 w-full object-contain"
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="truncate font-mono text-[11px]" title={fileName}>
                  {fileName}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <label
                    htmlFor="delivery-note-upload"
                    className="cursor-pointer font-medium text-emerald-800 hover:underline"
                  >
                    Cambiar
                  </label>
                  <button
                    type="button"
                    onClick={handleClearImage}
                    className="text-slate-500 hover:text-red-700"
                  >
                    Quitar
                  </button>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            data-testid="analyze-delivery-note-btn"
            onClick={handleAnalyzeDocument}
            disabled={!imagePayload || analyzing}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Analizando albarán...
              </>
            ) : (
              <>
                <FileScan className="h-4 w-4" aria-hidden="true" />
                Analizar albarán
              </>
            )}
          </button>

          {!hasAnalyzed && note.items.length === 0 && (
            <button
              type="button"
              onClick={handleAddEmptyRow}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Introducir líneas manualmente sin foto
            </button>
          )}
        </section>

        {/* Panel derecho: Cabecera editable + Tabla editable de líneas + Acciones */}
        <section className="xl:col-span-8 rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-800" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-slate-900">
                2. Datos extraídos del albarán (editables)
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={note.items.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                CSV
              </button>
              <button
                type="button"
                onClick={handlePrintDeliveryNote}
                disabled={note.items.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Imprimir
              </button>
              <button
                type="button"
                data-testid="review-delivery-note-sync-btn"
                onClick={openCostWizard}
                disabled={validItemsCount === 0}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Revisar emparejamiento
              </button>
              <button
                type="button"
                data-testid="save-delivery-note-btn"
                onClick={handleDirectSaveAndSync}
                disabled={validItemsCount === 0}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Guardar albarán y sincronizar
              </button>
            </div>
          </div>

          {/* Campos de cabecera del albarán */}
          <div className="grid grid-cols-1 gap-4 border-b border-slate-200 p-5 sm:grid-cols-3">
            <div>
              <label
                htmlFor="alb-supplier"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Proveedor
              </label>
              <input
                id="alb-supplier"
                type="text"
                value={note.supplierName}
                onChange={(e) =>
                  setNote((prev) => ({ ...prev, supplierName: e.target.value }))
                }
                placeholder="Ej. Cárnicas Sierra Alta"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="alb-date"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Fecha del albarán
              </label>
              <input
                id="alb-date"
                type="date"
                value={note.documentDate}
                onChange={(e) =>
                  setNote((prev) => ({ ...prev, documentDate: e.target.value }))
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="alb-number"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Nº de documento
              </label>
              <input
                id="alb-number"
                type="text"
                value={note.documentNumber}
                onChange={(e) =>
                  setNote((prev) => ({ ...prev, documentNumber: e.target.value }))
                }
                placeholder="Ej. ALB-2026-0418"
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
              />
            </div>
          </div>

          {/* Tabla editable de líneas detectadas */}
          {note.items.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                Aún no hay productos cargados en este albarán.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Sube una foto a la izquierda y pulsa «Analizar albarán», o añade líneas manualmente para guardar el albarán y sincronizar ingredientes.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/60 text-slate-500">
                    <th className="py-2.5 pl-5 pr-2 font-semibold">Artículo</th>
                    <th className="px-2 py-2.5 text-right font-semibold w-22">
                      Cantidad
                    </th>
                    <th className="px-2 py-2.5 font-semibold w-20">Unidad</th>
                    <th className="px-2 py-2.5 text-right font-semibold w-26">
                      Precio unit. (€)
                    </th>
                    <th className="px-2 py-2.5 text-right font-semibold w-20">
                      IVA (%)
                    </th>
                    <th className="px-2 py-2.5 text-right font-semibold w-26">
                      Importe (€)
                    </th>
                    <th className="no-print py-2.5 pl-2 pr-4 w-10">
                      <span className="sr-only">Eliminar</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {note.items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50">
                      <td className="py-2 pl-5 pr-2">
                        <input
                          type="text"
                          aria-label="Nombre del artículo"
                          value={item.productName}
                          onChange={(e) =>
                            handleUpdateItem(item.id, 'productName', e.target.value)
                          }
                          placeholder="Nombre del producto"
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label="Cantidad"
                          value={item.quantity}
                          onChange={(e) =>
                            handleUpdateItem(item.id, 'quantity', e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-right font-mono tabular-nums text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <select
                          aria-label="Unidad"
                          value={item.unit}
                          onChange={(e) =>
                            handleUpdateItem(item.id, 'unit', e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-white px-1.5 py-1.5 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                        >
                          <option value="kg">kg</option>
                          <option value="L">L</option>
                          <option value="ud">ud</option>
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label="Precio unitario"
                          value={item.unitPrice}
                          onChange={(e) =>
                            handleUpdateItem(item.id, 'unitPrice', e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-right font-mono tabular-nums text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          max="100"
                          aria-label="IVA (%)"
                          value={item.vatPercent ?? 0}
                          onChange={(e) =>
                            handleUpdateItem(item.id, 'vatPercent', e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-right font-mono tabular-nums text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label="Importe total"
                          value={item.totalAmount}
                          onChange={(e) =>
                            handleUpdateItem(item.id, 'totalAmount', e.target.value)
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-right font-mono font-semibold tabular-nums text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                        />
                      </td>
                      <td className="no-print py-2 pl-2 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(item.id)}
                          aria-label={`Eliminar línea ${item.productName || 'vacía'}`}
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
          )}

          {/* Pie de tabla: Añadir fila + Importe total */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3">
            <button
              type="button"
              onClick={handleAddEmptyRow}
              className="no-print inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Añadir línea
            </button>

            <div className="ml-auto flex flex-wrap items-baseline gap-4">
              {totals.vatAmount > 0 && (
                <div className="flex items-baseline gap-3 text-xs text-slate-500">
                  <span>
                    Base:{' '}
                    <strong className="font-mono text-slate-700">
                      {formatEuro(totals.subtotalAmount)}
                    </strong>
                  </span>
                  <span>
                    IVA:{' '}
                    <strong className="font-mono text-slate-700">
                      {formatEuro(totals.vatAmount)}
                    </strong>
                  </span>
                </div>
              )}
              <div className="flex items-baseline gap-2.5">
                <span className="text-xs font-medium text-slate-500">
                  Importe total albarán
                </span>
                <span
                  data-testid="delivery-note-total"
                  className="font-mono text-base font-bold tabular-nums text-emerald-950"
                >
                  {formatEuro(totals.totalAmount)}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Asistente modal de revisión de emparejamiento y sincronización */}
      {isWizardOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cost-wizard-title"
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <h2
                  id="cost-wizard-title"
                  className="font-display text-lg font-bold text-slate-900"
                >
                  Guardar albarán y sincronizar ingredientes
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Revisa qué productos actualizarán un ingrediente existente (precio y proveedor) y cuáles se crearán como ingredientes nuevos en la base de datos. El albarán se guardará automáticamente en el histórico.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsWizardOpen(false)}
                aria-label="Cerrar asistente"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-6">
              {matchRows.length === 0 ? (
                <p className="text-sm text-slate-600">
                  No hay líneas con nombre de producto para sincronizar.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-2.5 pl-3 pr-2 w-10 text-center font-semibold">
                          Sinc.
                        </th>
                        <th className="px-3 py-2.5 font-semibold">
                          Producto en albarán
                        </th>
                        <th className="px-3 py-2.5 font-semibold">
                          Acción en Ingredientes
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                          Precio actual
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap w-32">
                          Precio albarán (€)
                        </th>
                        <th className="py-2.5 pl-2 pr-3 text-right font-semibold whitespace-nowrap">
                          Estado
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {matchRows.map((row) => {
                        const matchedIng = row.ingredientId
                          ? ingredientsMap.get(row.ingredientId)
                          : undefined;
                        const newPrice = parseFloat(
                          row.targetPrice.replace(',', '.')
                        );
                        const diffPercent =
                          matchedIng &&
                          matchedIng.pricePerUnit > 0 &&
                          Number.isFinite(newPrice)
                            ? ((newPrice - matchedIng.pricePerUnit) /
                                matchedIng.pricePerUnit) *
                              100
                            : null;
                        const inferredType = inferProductType(row.productName);

                        return (
                          <tr
                            key={row.itemId}
                            className={row.selected ? 'bg-white' : 'bg-slate-50/70 opacity-65'}
                          >
                            <td className="py-2.5 pl-3 pr-2 text-center">
                              <input
                                type="checkbox"
                                checked={row.selected}
                                onChange={(e) =>
                                  setMatchRows((prev) =>
                                    prev.map((r) =>
                                      r.itemId === row.itemId
                                        ? { ...r, selected: e.target.checked }
                                        : r
                                    )
                                  )
                                }
                                className="h-4 w-4 rounded border-slate-300 text-emerald-800 focus:ring-emerald-800"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-slate-900">
                                {row.productName}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                Albarán: {formatEuro(row.detectedUnitPrice)}/{row.unit}
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <select
                                value={row.ingredientId}
                                aria-label={`Ingrediente para ${row.productName}`}
                                onChange={(e) => {
                                  const nextId = e.target.value;
                                  setMatchRows((prev) =>
                                    prev.map((r) =>
                                      r.itemId === row.itemId
                                        ? {
                                            ...r,
                                            ingredientId: nextId,
                                            selected: true,
                                          }
                                        : r
                                    )
                                  );
                                }}
                                className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                              >
                                <option value="">
                                  + Crear ingrediente nuevo ({inferredType})
                                </option>
                                {sortedIngredients.map((ing) => (
                                  <option key={ing.id} value={ing.id}>
                                    Actualizar: {ing.name} ({formatEuro(ing.pricePerUnit)}/{ing.unit})
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              {matchedIng
                                ? `${formatEuro(matchedIng.pricePerUnit)}/${matchedIng.unit}`
                                : 'Nuevo'}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center justify-end gap-1">
                                <ArrowRight
                                  className="h-3 w-3 text-slate-400 shrink-0"
                                  aria-hidden="true"
                                />
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={row.targetPrice}
                                  onChange={(e) =>
                                    setMatchRows((prev) =>
                                      prev.map((r) =>
                                        r.itemId === row.itemId
                                          ? { ...r, targetPrice: e.target.value }
                                          : r
                                      )
                                    )
                                  }
                                  className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono tabular-nums text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                                />
                              </div>
                            </td>
                            <td className="py-2.5 pl-2 pr-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {!matchedIng ? (
                                <span className="rounded bg-emerald-50 px-2 py-0.5 font-sans text-[11px] font-semibold text-emerald-800 border border-emerald-200/80">
                                  Nuevo
                                </span>
                              ) : diffPercent === null ? (
                                <span className="text-slate-400">—</span>
                              ) : Math.abs(diffPercent) < 0.05 ? (
                                <span className="text-slate-500">0,0 %</span>
                              ) : (
                                <span
                                  className={
                                    diffPercent > 0
                                      ? 'font-semibold text-red-700'
                                      : 'font-semibold text-emerald-700'
                                  }
                                >
                                  {diffPercent > 0 ? '+' : ''}
                                  {formatNumber(diffPercent, 1)} %
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
              <span className="text-xs text-slate-500">
                <strong className="font-mono text-slate-900">
                  {selectedCreateCount}
                </strong>{' '}
                nuevo{selectedCreateCount === 1 ? '' : 's'} ·{' '}
                <strong className="font-mono text-slate-900">
                  {selectedUpdateCount}
                </strong>{' '}
                actualizado{selectedUpdateCount === 1 ? '' : 's'}
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsWizardOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmWizardSaveAndSync}
                  disabled={selectedSyncCount === 0}
                  className="rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40"
                >
                  Confirmar y guardar albarán
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
