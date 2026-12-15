import {
  Calendar,
  Camera,
  Download,
  Edit3,
  Eye,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Employee,
  EmployeeAttachment,
  EmployeeIncident,
  HolidayEntry,
  INCIDENT_TYPES,
  IncidentType,
} from '../types';
import { formatDateKey } from '../utils/calendarDates';
import {
  AttendanceBaseMode,
  calculateEmployeeAttendance,
  countIncidentWorkingDays,
  formatFileSize,
  formatShortSpanishDate,
  isSafeAttachmentDataUrl,
  sanitizeAttachmentFileName,
} from '../utils/employeeUtils';
import { processEmployeeAttachmentFile } from '../utils/imageUtils';

interface EmployeeIncidentsModalProps {
  employee: Employee;
  holidaysByDate: Record<string, HolidayEntry>;
  configuredWorkingDays: number;
  baseMode: AttendanceBaseMode;
  onClose: () => void;
  onSaveIncident: (
    employeeId: string,
    incident: EmployeeIncident,
    isEdit: boolean
  ) => void;
  onDeleteIncident: (employeeId: string, incidentId: string) => void;
  onPreviewAttachment: (attachment: EmployeeAttachment) => void;
  onDownloadAttachment: (attachment: EmployeeAttachment) => void;
}

export function EmployeeIncidentsModal({
  employee,
  holidaysByDate,
  configuredWorkingDays,
  baseMode,
  onClose,
  onSaveIncident,
  onDeleteIncident,
  onPreviewAttachment,
  onDownloadAttachment,
}: EmployeeIncidentsModalProps) {
  const todayKey = formatDateKey(new Date());

  const [editingIncidentId, setEditingIncidentId] = useState<string | null>(null);
  const [type, setType] = useState<IncidentType>('Falta justificada');
  const [startDate, setStartDate] = useState<string>(todayKey);
  const [endDate, setEndDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [attachments, setAttachments] = useState<EmployeeAttachment[]>([]);
  const [uploading, setUploading] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(
    () =>
      calculateEmployeeAttendance(employee, {
        configuredWorkingDays,
        baseMode,
        holidaysByDate,
      }),
    [employee, configuredWorkingDays, baseMode, holidaysByDate]
  );

  const computedDays = useMemo(() => {
    if (!startDate) return 1;
    return countIncidentWorkingDays(startDate, endDate || undefined, holidaysByDate);
  }, [startDate, endDate, holidaysByDate]);

  const sortedIncidents = useMemo(
    () =>
      [...(employee.incidents ?? [])].sort((a, b) =>
        b.startDate.localeCompare(a.startDate)
      ),
    [employee.incidents]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const resetForm = () => {
    setEditingIncidentId(null);
    setType('Falta justificada');
    setStartDate(todayKey);
    setEndDate('');
    setNotes('');
    setAttachments([]);
    setFormError(null);
  };

  const handleStartEdit = (incident: EmployeeIncident) => {
    setEditingIncidentId(incident.id);
    setType(incident.type);
    setStartDate(incident.startDate);
    setEndDate(incident.endDate ?? '');
    setNotes(incident.notes);
    setAttachments([...(incident.attachments ?? [])]);
    setFormError(null);
  };

  const handleAttachmentSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setFormError(null);
    setUploading(true);
    try {
      const added: EmployeeAttachment[] = [];
      for (const file of Array.from(files)) {
        const processed = await processEmployeeAttachmentFile(file);
        added.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: processed.fileName,
          mimeType: processed.mimeType,
          sizeBytes: processed.sizeBytes,
          dataUrl: processed.dataUrl,
          uploadedAt: new Date().toISOString(),
        });
      }
      setAttachments((prev) => [...prev, ...added]);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar el archivo seleccionado.'
      );
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!startDate) {
      setFormError('Indica la fecha de la incidencia.');
      return;
    }
    if (endDate && endDate < startDate) {
      setFormError('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }

    const existing = editingIncidentId
      ? employee.incidents.find((i) => i.id === editingIncidentId)
      : undefined;

    const payload: EmployeeIncident = {
      id: existing?.id ?? `inc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      startDate,
      endDate: endDate && endDate !== startDate ? endDate : undefined,
      type,
      notes: notes.trim(),
      attachments,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };

    onSaveIncident(employee.id, payload, Boolean(editingIncidentId));
    resetForm();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="incidents-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2
              id="incidents-modal-title"
              className="font-display text-lg font-bold text-slate-900 truncate"
            >
              Faltas, citas médicas y justificantes — {employee.fullName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {employee.category}
              {employee.dni ? ` · DNI ${employee.dni}` : ''}
              {employee.phone ? ` · ${employee.phone}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de incidencias"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cuerpo con scroll */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Resumen compacto de asistencia del curso */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">
                {baseMode === 'elapsed'
                  ? `Asistencia hasta hoy (${summary.baseWorkingDays} d)`
                  : `Asistencia curso (${summary.baseWorkingDays} d)`}
              </p>
              <p
                className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${
                  summary.attendancePercent >= 95
                    ? 'text-emerald-800'
                    : summary.attendancePercent >= 85
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                {summary.attendancePercent.toFixed(1).replace('.', ',')}%
              </p>
            </div>
            <div
              className={`rounded-md border px-3.5 py-2.5 ${
                summary.unjustifiedDays > 0
                  ? 'border-red-200 bg-red-50/70'
                  : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-600">
                Faltas no justificadas
              </p>
              <p
                className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${
                  summary.unjustifiedDays > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {summary.unjustifiedDays} d{' '}
                <span className="text-xs font-medium">
                  ({summary.unjustifiedPercent.toFixed(1).replace('.', ',')}%)
                </span>
              </p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">
                Faltas justificadas
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900">
                {summary.justifiedDays} d
              </p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">
                Citas médicas
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#0F2942]">
                {summary.medicalAppointmentsCount}
              </p>
            </div>
          </div>

          {/* Formulario para registrar o editar incidencia */}
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingIncidentId
                  ? 'Editar incidencia registrada'
                  : 'Registrar nueva falta o cita médica'}
              </h3>
              {editingIncidentId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                >
                  Cancelar edición
                </button>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="inc-type"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Tipo de incidencia *
                </label>
                <select
                  id="inc-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as IncidentType)}
                  required
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                >
                  {INCIDENT_TYPES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="inc-start-date"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Fecha inicio *
                </label>
                <input
                  id="inc-start-date"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (endDate && endDate < e.target.value) {
                      setEndDate(e.target.value);
                    }
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
              </div>

              <div>
                <label
                  htmlFor="inc-end-date"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Fecha fin{' '}
                  <span className="font-normal text-slate-400">
                    (si varios días)
                  </span>
                </label>
                <input
                  id="inc-end-date"
                  type="date"
                  min={startDate || undefined}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Duración calculada:{' '}
                <strong className="font-mono font-semibold text-slate-800 tabular-nums">
                  {computedDays} {computedDays === 1 ? 'día lectivo' : 'días lectivos'}
                </strong>
              </span>
              {type === 'Cita médica' && (
                <span>
                  Las citas médicas se contabilizan en el contador específico sin penalizar día completo de ausencia.
                </span>
              )}
            </div>

            <div>
              <label
                htmlFor="inc-notes"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Observaciones / Motivo
              </label>
              <input
                id="inc-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Justificante médico de atención primaria, baja por gripe..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>

            {/* Adjuntar justificante (archivo o foto desde cámara móvil) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Justificantes adjuntos (PDF, JPG, PNG)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(e) => void handleAttachmentSelected(e)}
                    className="hidden"
                    data-testid="incident-file-input"
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handleAttachmentSelected(e)}
                    className="hidden"
                    data-testid="incident-camera-input"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    {uploading ? 'Comprimiendo...' : 'Subir archivo'}
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-800/30 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    Tomar foto
                  </button>
                </div>
              </div>

              {attachments.length > 0 && (
                <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
                  {attachments.map((att) => (
                    <li
                      key={att.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {att.mimeType === 'application/pdf' ? (
                          <FileText
                            className="h-4 w-4 text-red-600 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <ImageIcon
                            className="h-4 w-4 text-emerald-700 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate font-medium text-slate-800">
                          {att.fileName}
                        </span>
                        <span className="text-slate-400 shrink-0 font-mono tabular-nums">
                          {formatFileSize(att.sizeBytes)}
                        </span>
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPreviewAttachment(att)}
                          aria-label={`Ver ${att.fileName}`}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) =>
                              prev.filter((item) => item.id !== att.id)
                            )
                          }
                          aria-label={`Quitar ${att.fileName}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={uploading}
                data-testid="save-incident-btn"
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {editingIncidentId ? 'Guardar cambios' : 'Registrar incidencia'}
              </button>
            </div>
          </form>

          {/* Listado histórico de incidencias */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Historial de faltas y citas médicas ({sortedIncidents.length})
            </h3>

            {sortedIncidents.length === 0 ? (
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/50 px-4 py-6 text-center text-xs text-slate-500">
                No hay faltas ni citas médicas registradas para este empleado.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {sortedIncidents.map((inc) => {
                  const days = countIncidentWorkingDays(
                    inc.startDate,
                    inc.endDate,
                    holidaysByDate
                  );
                  const dateRangeLabel =
                    inc.endDate && inc.endDate !== inc.startDate
                      ? `${formatShortSpanishDate(inc.startDate)} – ${formatShortSpanishDate(inc.endDate)}`
                      : formatShortSpanishDate(inc.startDate);

                  return (
                    <div
                      key={inc.id}
                      className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              inc.type === 'Falta no justificada'
                                ? 'text-red-700'
                                : inc.type === 'Cita médica'
                                  ? 'text-[#0F2942]'
                                  : 'text-amber-800'
                            }`}
                          >
                            {inc.type}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-slate-700 tabular-nums">
                            <Calendar className="h-3 w-3 text-slate-400" aria-hidden="true" />
                            {dateRangeLabel}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {days} {days === 1 ? 'día' : 'días'}
                          </span>
                        </div>

                        {inc.notes && (
                          <p className="text-xs text-slate-600">{inc.notes}</p>
                        )}

                        {inc.attachments && inc.attachments.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {inc.attachments.map((att) => (
                              <div
                                key={att.id}
                                className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700"
                              >
                                <Paperclip
                                  className="h-3 w-3 text-slate-400 shrink-0"
                                  aria-hidden="true"
                                />
                                <button
                                  type="button"
                                  onClick={() => onPreviewAttachment(att)}
                                  className="max-w-[160px] truncate font-medium hover:text-emerald-900 hover:underline"
                                >
                                  {att.fileName}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDownloadAttachment(att)}
                                  aria-label={`Descargar ${att.fileName}`}
                                  className="text-slate-400 hover:text-slate-800"
                                >
                                  <Download className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(inc)}
                          aria-label={`Editar incidencia del ${dateRangeLabel}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          Editar
                        </button>
                        {confirmDeleteId === inc.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteIncident(employee.id, inc.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(inc.id)}
                            aria-label={`Eliminar incidencia del ${dateRangeLabel}`}
                            className="rounded-md border border-slate-200 p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Documentación general de la ficha del empleado */}
          {employee.attachments && employee.attachments.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold text-slate-700">
                Documentación adjunta en la ficha del empleado ({employee.attachments.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                {employee.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onPreviewAttachment(att)}
                      className="inline-flex items-center gap-1.5 font-medium text-slate-800 hover:text-emerald-900 hover:underline"
                    >
                      {att.mimeType === 'application/pdf' ? (
                        <FileText className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                      ) : (
                        <ImageIcon className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      )}
                      <span>{att.fileName}</span>
                    </button>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {formatFileSize(att.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDownloadAttachment(att)}
                      aria-label={`Descargar ${att.fileName}`}
                      className="rounded p-0.5 text-slate-500 hover:text-slate-900"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Modal seguro de vista previa y descarga para justificantes PDF o imágenes */
export function AttachmentPreviewModal({
  attachment,
  onClose,
  onDownload,
}: {
  attachment: EmployeeAttachment;
  onClose: () => void;
  onDownload: (att: EmployeeAttachment) => void;
}) {
  const isPdf = attachment.mimeType === 'application/pdf';
  const safeData = isSafeAttachmentDataUrl(attachment.dataUrl);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isPdf || !safeData) return;
    try {
      const base64 = attachment.dataUrl.split(',')[1] ?? '';
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      setPdfBlobUrl(url);
      return () => URL.revokeObjectURL(url);
    } catch {
      setPdfBlobUrl(null);
    }
  }, [attachment.dataUrl, isPdf, safeData]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="attachment-preview-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="min-w-0">
            <h2
              id="attachment-preview-title"
              className="truncate text-sm font-semibold text-slate-900"
            >
              {sanitizeAttachmentFileName(attachment.fileName)}
            </h2>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              {attachment.mimeType === 'application/pdf' ? 'Documento PDF' : 'Imagen comprimida'} ·{' '}
              {formatFileSize(attachment.sizeBytes)}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDownload(attachment)}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Descargar
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar vista previa"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center min-h-[420px]">
          {!safeData ? (
            <p className="text-xs text-red-700">
              No se puede mostrar este adjunto por motivos de seguridad de formato.
            </p>
          ) : isPdf ? (
            pdfBlobUrl ? (
              <iframe
                src={pdfBlobUrl}
                title={attachment.fileName}
                className="h-[70vh] w-full rounded border border-slate-200 bg-white"
              />
            ) : (
              <div className="text-center space-y-2">
                <FileText className="mx-auto h-10 w-10 text-slate-400" />
                <p className="text-xs text-slate-600">
                  Pulsa «Descargar» para abrir el documento PDF.
                </p>
              </div>
            )
          ) : (
            <img
              src={attachment.dataUrl}
              alt={attachment.fileName}
              className="max-h-[72vh] max-w-full rounded border border-slate-200 bg-white object-contain shadow-xs"
            />
          )}
        </div>
      </div>
    </div>
  );
}
