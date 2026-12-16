import {
  Archive,
  ArrowLeft,
  ArrowUpDown,
  Calendar,
  Download,
  FileImage,
  FileText,
  RotateCcw,
  Search,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ArchivedDeliveryNote,
  DeliveryNoteSortOrder,
} from '../types';
import { formatEuro, formatNumber } from '../utils/calculations';
import { buildDeliveryNoteCsv } from '../utils/deliveryNoteUtils';
import {
  computeDeliveryNoteTotals,
  sortDeliveryNotes,
} from '../utils/deliveryNotesArchive';

interface DeliveryNotesHistoryModalProps {
  isOpen: boolean;
  schoolName: string;
  notes: ArchivedDeliveryNote[];
  initialSelectedNoteId?: string | null;
  onClose: () => void;
  onDeleteNote: (noteId: string) => void;
  onGoToDigitizer?: () => void;
}

const SORT_OPTIONS: { value: DeliveryNoteSortOrder; label: string }[] = [
  { value: 'date_desc', label: 'Fecha: más reciente primero' },
  { value: 'date_asc', label: 'Fecha: más antiguo primero' },
  { value: 'amount_desc', label: 'Importe: mayor a menor' },
  { value: 'amount_asc', label: 'Importe: menor a mayor' },
];

function formatDisplayDate(rawDate: string): string {
  if (!rawDate) return 'Sin fecha';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(rawDate.trim());
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return rawDate;
}

export function DeliveryNotesHistoryModal({
  isOpen,
  schoolName,
  notes,
  initialSelectedNoteId = null,
  onClose,
  onDeleteNote,
  onGoToDigitizer,
}: DeliveryNotesHistoryModalProps) {
  const [sortBy, setSortBy] = useState<DeliveryNoteSortOrder>('date_desc');
  const [search, setSearch] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(
    initialSelectedNoteId
  );
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedNoteId(initialSelectedNoteId ?? null);
      setZoomPercent(100);
      setPendingDeleteId(null);
    }
  }, [isOpen, initialSelectedNoteId]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? notes.filter(
          (note) =>
            note.supplierName.toLowerCase().includes(q) ||
            note.documentNumber.toLowerCase().includes(q) ||
            note.documentDate.toLowerCase().includes(q) ||
            note.items.some((it) => it.productName.toLowerCase().includes(q))
        )
      : notes;
    return sortDeliveryNotes(filtered, sortBy);
  }, [notes, search, sortBy]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? null,
    [notes, selectedNoteId]
  );

  const activeTotals = useMemo(() => {
    if (!activeNote) return null;
    if (
      typeof activeNote.subtotalAmount === 'number' &&
      typeof activeNote.vatAmount === 'number' &&
      typeof activeNote.totalAmount === 'number'
    ) {
      return {
        subtotalAmount: activeNote.subtotalAmount,
        vatAmount: activeNote.vatAmount,
        totalAmount: activeNote.totalAmount,
      };
    }
    return computeDeliveryNoteTotals(activeNote.items);
  }, [activeNote]);

  if (!isOpen) return null;

  const handleSelectNote = (noteId: string) => {
    setSelectedNoteId(noteId);
    setZoomPercent(100);
    setPendingDeleteId(null);
  };

  const handleBackToList = () => {
    setSelectedNoteId(null);
    setZoomPercent(100);
    setPendingDeleteId(null);
  };

  const handleZoomIn = () => {
    setZoomPercent((prev) => Math.min(300, prev + 25));
  };

  const handleZoomOut = () => {
    setZoomPercent((prev) => Math.max(100, prev - 25));
  };

  const handleResetZoom = () => {
    setZoomPercent(100);
  };

  const handleToggleImageZoom = () => {
    setZoomPercent((prev) => (prev > 100 ? 100 : 175));
  };

  const handleExportCsv = (note: ArchivedDeliveryNote) => {
    const csv = buildDeliveryNoteCsv(schoolName, {
      supplierName: note.supplierName,
      documentDate: note.documentDate,
      documentNumber: note.documentNumber,
      notes: note.notes,
      items: note.items,
    });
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

  const handleConfirmDelete = (noteId: string) => {
    onDeleteNote(noteId);
    setPendingDeleteId(null);
    if (selectedNoteId === noteId) {
      setSelectedNoteId(null);
    }
  };

  const totalArchivedAmount = filteredAndSorted.reduce(
    (sum, n) => sum + (Number.isFinite(n.totalAmount) ? n.totalAmount : 0),
    0
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivery-notes-history-title"
      data-testid="delivery-notes-history-modal"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        {/* Cabecera superior */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/90 px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            {activeNote ? (
              <button
                type="button"
                onClick={handleBackToList}
                data-testid="history-back-to-list-btn"
                className="mt-0.5 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Volver al listado
              </button>
            ) : (
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800">
                <Archive className="h-4 w-4" aria-hidden="true" />
              </div>
            )}

            <div className="min-w-0">
              <h2
                id="delivery-notes-history-title"
                className="font-display text-lg font-bold text-slate-900 truncate"
              >
                {activeNote
                  ? `Albarán · ${activeNote.supplierName}`
                  : `Histórico de albaranes — ${schoolName}`}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {activeNote
                  ? `Doc. ${activeNote.documentNumber} · Fecha ${formatDisplayDate(activeNote.documentDate)} · ${activeNote.items.length} línea${activeNote.items.length === 1 ? '' : 's'}`
                  : `${notes.length} albarán${notes.length === 1 ? '' : 'es'} guardado${notes.length === 1 ? '' : 's'} para este centro. Pulsa cualquier fila para consultar la imagen original y el desglose completo.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar histórico de albaranes"
            data-testid="history-close-btn"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Vista de detalle dividida (Imagen con zoom + Desglose completo en tabla) */}
        {activeNote && activeTotals ? (
          <div
            data-testid="delivery-note-detail-split"
            className="flex-1 overflow-y-auto p-5"
          >
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
              {/* Panel izquierdo: Imagen original con controles de zoom */}
              <section className="lg:col-span-5 flex flex-col rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <FileImage className="h-4 w-4 text-emerald-800" aria-hidden="true" />
                    Imagen original del albarán
                  </div>

                  {activeNote.imageDataUrl && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleZoomOut}
                        disabled={zoomPercent <= 100}
                        aria-label="Reducir zoom"
                        data-testid="history-zoom-out-btn"
                        className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <span
                        data-testid="history-zoom-level"
                        className="min-w-[3.2rem] text-center font-mono text-[11px] font-semibold tabular-nums text-slate-700"
                      >
                        {zoomPercent}%
                      </span>
                      <button
                        type="button"
                        onClick={handleZoomIn}
                        disabled={zoomPercent >= 300}
                        aria-label="Ampliar zoom"
                        data-testid="history-zoom-in-btn"
                        className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleResetZoom}
                        disabled={zoomPercent === 100}
                        aria-label="Restablecer zoom al 100%"
                        data-testid="history-zoom-reset-btn"
                        className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        title="Restablecer zoom (100%)"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {activeNote.imageDataUrl ? (
                  <>
                    <div
                      data-testid="history-image-viewport"
                      className="h-[420px] lg:h-[500px] overflow-auto bg-slate-100/90 p-3"
                    >
                      <img
                        src={activeNote.imageDataUrl}
                        alt={`Albarán original de ${activeNote.supplierName}`}
                        onClick={handleToggleImageZoom}
                        data-testid="history-detail-image"
                        style={{
                          width: `${zoomPercent}%`,
                          maxWidth: zoomPercent > 100 ? 'none' : '100%',
                        }}
                        className={`mx-auto block rounded border border-slate-200 bg-white shadow-xs transition-all duration-150 ${
                          zoomPercent > 100 ? 'cursor-zoom-out' : 'cursor-zoom-in'
                        }`}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-3.5 py-2 text-[11px] text-slate-500">
                      <span className="truncate font-mono">
                        {activeNote.fileName || 'Imagen archivada'}
                      </span>
                      <span className="shrink-0">
                        Pulsa la imagen o usa + / − para ampliar
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex h-[320px] flex-col items-center justify-center px-6 text-center text-slate-500">
                    <FileText className="h-9 w-9 text-slate-300" aria-hidden="true" />
                    <p className="mt-2.5 text-xs font-semibold text-slate-700">
                      Albarán guardado sin imagen adjunta
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Este registro se introdujo manualmente o se archivó sin fotografía.
                    </p>
                  </div>
                )}
              </section>

              {/* Panel derecho: Desglose completo por escrito en formato tabla */}
              <section className="lg:col-span-7 flex flex-col rounded-lg border border-slate-200 bg-white overflow-hidden">
                {/* Resumen de cabecera del albarán */}
                <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-4">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Proveedor
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-slate-900">
                      {activeNote.supplierName}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Fecha del albarán
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                      {formatDisplayDate(activeNote.documentDate)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Nº documento
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                      {activeNote.documentNumber}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Importe total
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-900">
                      {formatEuro(activeTotals.totalAmount)}
                    </div>
                  </div>
                </div>

                {/* Tabla de desglose completo */}
                <div className="overflow-x-auto">
                  <table
                    data-testid="history-detail-table"
                    className="w-full border-collapse text-left text-xs"
                  >
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600">
                        <th className="py-2.5 pl-4 pr-2 font-semibold">
                          Producto / Ingrediente
                        </th>
                        <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">
                          Cantidad
                        </th>
                        <th className="px-2 py-2.5 font-semibold whitespace-nowrap">
                          Unidad
                        </th>
                        <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">
                          Precio unit.
                        </th>
                        <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">
                          IVA
                        </th>
                        <th className="py-2.5 pl-2 pr-4 text-right font-semibold whitespace-nowrap">
                          Subtotal línea
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeNote.items.map((item) => {
                        const vatPct =
                          typeof item.vatPercent === 'number' &&
                          item.vatPercent > 0
                            ? item.vatPercent
                            : 0;
                        const lineWithVat =
                          vatPct > 0
                            ? Number(
                                (item.totalAmount * (1 + vatPct / 100)).toFixed(2)
                              )
                            : item.totalAmount;

                        return (
                          <tr key={item.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 pl-4 pr-2 font-medium text-slate-900">
                              {item.productName}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-700">
                              {formatNumber(item.quantity, 2)}
                            </td>
                            <td className="px-2 py-2.5 text-slate-600">
                              {item.unit}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-700">
                              {formatEuro(item.unitPrice)}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {vatPct > 0 ? `${formatNumber(vatPct, 0)}%` : '—'}
                            </td>
                            <td className="py-2.5 pl-2 pr-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatEuro(lineWithVat)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pie de totales */}
                <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-3.5 space-y-1.5">
                  {activeTotals.vatAmount > 0 && (
                    <>
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>Base imponible</span>
                        <span className="font-mono tabular-nums font-medium text-slate-800">
                          {formatEuro(activeTotals.subtotalAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>IVA aplicado</span>
                        <span className="font-mono tabular-nums font-medium text-slate-800">
                          {formatEuro(activeTotals.vatAmount)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between border-t border-slate-200/80 pt-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                      Importe total del albarán
                    </span>
                    <span
                      data-testid="history-detail-total"
                      className="font-mono text-base font-bold tabular-nums text-emerald-950"
                    >
                      {formatEuro(activeTotals.totalAmount)}
                    </span>
                  </div>
                </div>

                {activeNote.notes && (
                  <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">
                      Observaciones:{' '}
                    </span>
                    {activeNote.notes}
                  </div>
                )}

                {/* Acciones de pie */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3">
                  <div className="text-[11px] text-slate-500">
                    Sincronización registrada:{' '}
                    <strong className="text-slate-700">
                      {activeNote.createdIngredientsCount} nuevo
                      {activeNote.createdIngredientsCount === 1 ? '' : 's'}
                    </strong>
                    {' · '}
                    <strong className="text-slate-700">
                      {activeNote.updatedIngredientsCount} actualizado
                      {activeNote.updatedIngredientsCount === 1 ? '' : 's'}
                    </strong>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportCsv(activeNote)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Exportar CSV
                    </button>

                    {pendingDeleteId === activeNote.id ? (
                      <div className="flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1">
                        <span className="text-[11px] font-medium text-red-800">
                          ¿Eliminar del histórico?
                        </span>
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(activeNote.id)}
                          className="rounded bg-red-700 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-red-800"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(null)}
                          className="text-[11px] text-slate-600 hover:underline"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(activeNote.id)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:border-red-300 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
              </section>
            </div>
          </div>
        ) : (
          /* Vista de listado de albaranes guardados */
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Barra de filtros y ordenación */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por proveedor, nº documento o producto..."
                  aria-label="Buscar en histórico de albaranes"
                  className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label
                  htmlFor="delivery-notes-sort"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600"
                >
                  <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  Ordenar por:
                </label>
                <select
                  id="delivery-notes-sort"
                  data-testid="history-sort-select"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as DeliveryNoteSortOrder)
                  }
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-800 focus:outline-none"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Tabla / Estado vacío */}
            <div className="flex-1 overflow-y-auto">
              {filteredAndSorted.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  <Archive className="h-10 w-10 text-slate-300" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-900">
                    {notes.length === 0
                      ? 'Todavía no hay albaranes guardados en este centro'
                      : 'No se encontraron albaranes con ese criterio de búsqueda'}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-500">
                    {notes.length === 0
                      ? 'Cuando digitalices y guardes un albarán, se archivará automáticamente aquí con su imagen original y el desglose completo de productos.'
                      : 'Prueba con otro proveedor, fecha o nombre de producto.'}
                  </p>
                  {notes.length === 0 && onGoToDigitizer && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onGoToDigitizer();
                      }}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Digitalizar primer albarán
                    </button>
                  )}
                </div>
              ) : (
                <table
                  data-testid="history-notes-table"
                  className="w-full border-collapse text-left text-xs"
                >
                  <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="py-2.5 pl-5 pr-3 font-semibold whitespace-nowrap">
                        Fecha
                      </th>
                      <th className="px-3 py-2.5 font-semibold">Proveedor</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                        Nº documento
                      </th>
                      <th className="px-3 py-2.5 text-center font-semibold whitespace-nowrap">
                        Líneas
                      </th>
                      <th className="px-3 py-2.5 text-center font-semibold whitespace-nowrap">
                        Imagen
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                        Importe total
                      </th>
                      <th className="py-2.5 pl-3 pr-5 text-right font-semibold whitespace-nowrap">
                        Detalle
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAndSorted.map((note) => (
                      <tr
                        key={note.id}
                        data-testid={`history-note-row-${note.id}`}
                        onClick={() => handleSelectNote(note.id)}
                        className="cursor-pointer transition-colors hover:bg-emerald-50/45"
                      >
                        <td className="py-3 pl-5 pr-3 font-mono text-slate-700 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                            {formatDisplayDate(note.documentDate)}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-900">
                          {note.supplierName}
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-600 whitespace-nowrap">
                          {note.documentNumber}
                        </td>
                        <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-700">
                          {note.items.length}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {note.imageDataUrl ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 border border-emerald-200/80">
                              <FileImage className="h-3 w-3" aria-hidden="true" />
                              Sí
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Sin foto
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold tabular-nums text-emerald-950 whitespace-nowrap">
                          {formatEuro(note.totalAmount)}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          <span className="text-xs font-semibold text-emerald-800 hover:underline">
                            Abrir
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Pie del listado */}
            {filteredAndSorted.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/80 px-5 py-3 text-xs text-slate-600">
                <span>
                  Mostrando{' '}
                  <strong className="font-mono text-slate-900">
                    {filteredAndSorted.length}
                  </strong>{' '}
                  de{' '}
                  <strong className="font-mono text-slate-900">
                    {notes.length}
                  </strong>{' '}
                  albarán{notes.length === 1 ? '' : 'es'}
                </span>
                <div className="flex items-baseline gap-2">
                  <span>Importe acumulado listado:</span>
                  <strong className="font-mono text-sm font-bold tabular-nums text-emerald-950">
                    {formatEuro(totalArchivedAmount)}
                  </strong>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
