import {
  AlertCircle,
  CalendarClock,
  Camera,
  Download,
  Edit3,
  Eye,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Phone,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import {
  EMPLOYEE_CATEGORIES,
  Employee,
  EmployeeAttachment,
  EmployeeCategory,
  EmployeeIncident,
  School,
} from '../types';
import { formatDateKey } from '../utils/calendarDates';
import {
  AttendanceBaseMode,
  DEFAULT_SCHOOL_YEAR_WORKING_DAYS,
  calculateEmployeeAttendance,
  formatFileSize,
  formatShortSpanishDate,
  getCurrentSchoolYearLabel,
  getElapsedSchoolYearWorkingDays,
  isSafeAttachmentDataUrl,
  sanitizeAttachmentFileName,
} from '../utils/employeeUtils';
import { processEmployeeAttachmentFile } from '../utils/imageUtils';
import {
  AttachmentPreviewModal,
  EmployeeIncidentsModal,
} from './EmployeeIncidentsModal';

interface EmployeesViewProps {
  school: School;
  onSaveEmployee: (employee: Employee, isEdit: boolean) => void;
  onDeleteEmployee: (employeeId: string) => void;
  onSaveIncident: (
    employeeId: string,
    incident: EmployeeIncident,
    isEdit: boolean
  ) => void;
  onDeleteIncident: (employeeId: string, incidentId: string) => void;
  onUpdateSchoolYearWorkingDays: (days: number) => void;
}

export function EmployeesView({
  school,
  onSaveEmployee,
  onDeleteEmployee,
  onSaveIncident,
  onDeleteIncident,
  onUpdateSchoolYearWorkingDays,
}: EmployeesViewProps) {
  const employees = school.employees ?? [];
  const holidaysByDate = school.holidaysByDate ?? {};
  const configuredWorkingDays =
    school.schoolYearWorkingDays ?? DEFAULT_SCHOOL_YEAR_WORKING_DAYS;

  const [categoryFilter, setCategoryFilter] = useState<'Todos' | EmployeeCategory>('Todos');
  const [search, setSearch] = useState('');
  const [baseMode, setBaseMode] = useState<AttendanceBaseMode>('configured');
  const [workingDaysDraft, setWorkingDaysDraft] = useState<string>(
    String(configuredWorkingDays)
  );

  // Modal Alta / Edición de empleado
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [fullName, setFullName] = useState('');
  const [dni, setDni] = useState('');
  const [phone, setPhone] = useState('');
  const [hireDate, setHireDate] = useState(formatDateKey(new Date()));
  const [category, setCategory] = useState<EmployeeCategory>('Cocinero/a');
  const [profileAttachments, setProfileAttachments] = useState<EmployeeAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Modal Incidencias y Vista Previa
  const [incidentsEmployeeId, setIncidentsEmployeeId] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] =
    useState<EmployeeAttachment | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const profileFileInputRef = useRef<HTMLInputElement | null>(null);
  const profileCameraInputRef = useRef<HTMLInputElement | null>(null);

  const schoolYearLabel = useMemo(() => getCurrentSchoolYearLabel(), []);
  const elapsedWorkingDays = useMemo(
    () =>
      getElapsedSchoolYearWorkingDays(
        new Date(),
        holidaysByDate,
        configuredWorkingDays
      ),
    [holidaysByDate, configuredWorkingDays]
  );

  const activeIncidentsEmployee = useMemo(
    () => employees.find((e) => e.id === incidentsEmployeeId) ?? null,
    [employees, incidentsEmployeeId]
  );

  const summariesById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateEmployeeAttendance>>();
    for (const emp of employees) {
      map.set(
        emp.id,
        calculateEmployeeAttendance(emp, {
          configuredWorkingDays,
          baseMode,
          holidaysByDate,
        })
      );
    }
    return map;
  }, [employees, configuredWorkingDays, baseMode, holidaysByDate]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees
      .filter((emp) => {
        if (categoryFilter !== 'Todos' && emp.category !== categoryFilter) {
          return false;
        }
        if (!q) return true;
        return (
          emp.fullName.toLowerCase().includes(q) ||
          (emp.dni ?? '').toLowerCase().includes(q) ||
          emp.phone.toLowerCase().includes(q) ||
          emp.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
  }, [employees, categoryFilter, search]);

  const globalMetrics = useMemo(() => {
    const total = employees.length;
    let sumAttendance = 0;
    let totalUnjustified = 0;
    let totalMedical = 0;
    const byCategory: Record<EmployeeCategory, number> = {
      'Cocinero/a': 0,
      'Ayudante de cocina': 0,
      'Auxiliar de comedor': 0,
    };

    for (const emp of employees) {
      byCategory[emp.category] = (byCategory[emp.category] ?? 0) + 1;
      const sum = summariesById.get(emp.id);
      if (sum) {
        sumAttendance += sum.attendancePercent;
        totalUnjustified += sum.unjustifiedDays;
        totalMedical += sum.medicalAppointmentsCount;
      }
    }

    return {
      total,
      avgAttendance: total > 0 ? Number((sumAttendance / total).toFixed(1)) : 100,
      totalUnjustified,
      totalMedical,
      byCategory,
    };
  }, [employees, summariesById]);

  const openCreateModal = () => {
    setEditingEmployee(null);
    setFullName('');
    setDni('');
    setPhone('');
    setHireDate(formatDateKey(new Date()));
    setCategory('Cocinero/a');
    setProfileAttachments([]);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setFullName(emp.fullName);
    setDni(emp.dni ?? '');
    setPhone(emp.phone);
    setHireDate(emp.hireDate);
    setCategory(emp.category);
    setProfileAttachments([...(emp.attachments ?? [])]);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleProfileAttachmentSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setFormError(null);
    setUploadingFile(true);
    try {
      const added: EmployeeAttachment[] = [];
      for (const file of Array.from(files)) {
        const processed = await processEmployeeAttachmentFile(file);
        added.push({
          id: `att-emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: processed.fileName,
          mimeType: processed.mimeType,
          sizeBytes: processed.sizeBytes,
          dataUrl: processed.dataUrl,
          uploadedAt: new Date().toISOString(),
        });
      }
      setProfileAttachments((prev) => [...prev, ...added]);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar el archivo seleccionado.'
      );
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSubmitEmployee = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setFormError('Introduce el nombre completo del empleado (mínimo 2 caracteres).');
      return;
    }
    if (!EMPLOYEE_CATEGORIES.includes(category)) {
      setFormError('Selecciona una categoría laboral válida.');
      return;
    }
    if (!hireDate) {
      setFormError('Indica la fecha de alta del empleado.');
      return;
    }

    const payload: Employee = {
      id:
        editingEmployee?.id ??
        `emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fullName: cleanName,
      dni: dni.trim() || undefined,
      phone: phone.trim(),
      hireDate,
      category,
      attachments: profileAttachments,
      incidents: editingEmployee?.incidents ?? [],
    };

    onSaveEmployee(payload, Boolean(editingEmployee));
    setIsFormOpen(false);
  };

  const handleDownloadAttachment = (att: EmployeeAttachment) => {
    if (!isSafeAttachmentDataUrl(att.dataUrl)) return;
    const link = document.createElement('a');
    link.href = att.dataUrl;
    link.download = sanitizeAttachmentFileName(att.fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCommitWorkingDays = () => {
    const parsed = Math.round(Number(workingDaysDraft));
    if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 365) {
      onUpdateSchoolYearWorkingDays(parsed);
    } else {
      setWorkingDaysDraft(String(configuredWorkingDays));
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabecera principal y acción primaria */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Empleados — {school.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Control de personal de cocina y comedor, registro de faltas, citas médicas y justificantes del curso {schoolYearLabel}.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          data-testid="add-employee-btn"
          className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Nuevo empleado
        </button>
      </div>

      {/* KPIs del equipo (superficie plana, cifras tabulares) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500">Plantilla del centro</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {globalMetrics.total}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {globalMetrics.byCategory['Cocinero/a']} cocinero/a ·{' '}
            {globalMetrics.byCategory['Ayudante de cocina']} ayudante ·{' '}
            {globalMetrics.byCategory['Auxiliar de comedor']} auxiliar
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500">
            Asistencia media ({baseMode === 'elapsed' ? `${elapsedWorkingDays} d transcurridos` : `${configuredWorkingDays} d curso`})
          </p>
          <p
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              globalMetrics.avgAttendance >= 95
                ? 'text-emerald-800'
                : globalMetrics.avgAttendance >= 85
                  ? 'text-amber-700'
                  : 'text-red-700'
            }`}
          >
            {globalMetrics.avgAttendance.toFixed(1).replace('.', ',')}%
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Curso escolar {schoolYearLabel}
          </p>
        </div>

        <div
          className={`rounded-lg border px-4 py-3.5 ${
            globalMetrics.totalUnjustified > 0
              ? 'border-red-200 bg-red-50/40'
              : 'border-slate-200 bg-white'
          }`}
        >
          <p className="text-xs font-medium text-slate-600">
            Faltas no justificadas
          </p>
          <p
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              globalMetrics.totalUnjustified > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {globalMetrics.totalUnjustified}{' '}
            <span className="text-sm font-medium">
              {globalMetrics.totalUnjustified === 1 ? 'día' : 'días'}
            </span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {globalMetrics.totalUnjustified > 0
              ? 'Requiere seguimiento de justificante'
              : 'Sin faltas sin justificar'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500">Citas médicas</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F2942]">
            {globalMetrics.totalMedical}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Registradas en el curso actual
          </p>
        </div>
      </div>

      {/* Barra de filtros por categoría + configuración de base de días lectivos */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Búsqueda */}
          <div className="relative flex-1 max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, DNI o teléfono..."
              aria-label="Buscar empleados"
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
            />
          </div>

          {/* Filtro rápido por categoría laboral */}
          <div
            role="group"
            aria-label="Filtrar por categoría laboral"
            className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1"
          >
            {(['Todos', ...EMPLOYEE_CATEGORIES] as const).map((cat) => {
              const active = categoryFilter === cat;
              const count =
                cat === 'Todos'
                  ? employees.length
                  : globalMetrics.byCategory[cat] ?? 0;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#0F2942] shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}{' '}
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selector de referencia de días lectivos del curso */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-700">
              Cálculo de asistencia del curso:
            </span>
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setBaseMode('configured')}
                className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                  baseMode === 'configured'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Curso completo
              </button>
              <button
                type="button"
                onClick={() => setBaseMode('elapsed')}
                className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                  baseMode === 'elapsed'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Transcurridos ({elapsedWorkingDays} d)
              </button>
            </div>
          </div>

          {baseMode === 'configured' && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="school-working-days-input"
                className="text-xs text-slate-500 whitespace-nowrap"
              >
                Días lectivos del curso:
              </label>
              <input
                id="school-working-days-input"
                type="number"
                min={10}
                max={365}
                value={workingDaysDraft}
                onChange={(e) => setWorkingDaysDraft(e.target.value)}
                onBlur={handleCommitWorkingDays}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCommitWorkingDays();
                }}
                className="w-20 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Listado de empleados */}
      {filteredEmployees.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Users className="mx-auto h-9 w-9 text-slate-300" aria-hidden="true" />
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
            {employees.length === 0
              ? 'Todavía no hay empleados dados de alta en este colegio'
              : 'No se han encontrado empleados con ese filtro'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {employees.length === 0
              ? 'Añade al personal de cocina y comedor para llevar el control de asistencia, faltas, citas médicas y justificantes.'
              : 'Prueba a limpiar el buscador o cambiar la categoría seleccionada.'}
          </p>
          {employees.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Añadir primer empleado
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white overflow-hidden">
          {filteredEmployees.map((emp) => {
            const sum = summariesById.get(emp.id)!;
            const barColor =
              sum.attendancePercent >= 95
                ? 'bg-emerald-700'
                : sum.attendancePercent >= 85
                  ? 'bg-amber-500'
                  : 'bg-red-600';
            const percentTextColor =
              sum.attendancePercent >= 95
                ? 'text-emerald-800'
                : sum.attendancePercent >= 85
                  ? 'text-amber-700'
                  : 'text-red-700';

            return (
              <div
                key={emp.id}
                data-testid={`employee-row-${emp.id}`}
                className="grid grid-cols-1 gap-4 px-5 py-4 transition-colors hover:bg-slate-50/70 lg:grid-cols-12 lg:items-center"
              >
                {/* Identidad y datos del empleado */}
                <div className="min-w-0 lg:col-span-5">
                  <div className="flex items-center gap-2.5">
                    <h2 className="truncate text-sm font-semibold text-slate-900">
                      {emp.fullName}
                    </h2>
                    <span className="text-xs font-medium text-emerald-900 shrink-0">
                      {emp.category}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                    {emp.dni && (
                      <>
                        <span className="font-mono tabular-nums">
                          DNI {emp.dni}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    {emp.phone && (
                      <>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Phone className="h-3 w-3 text-slate-400" aria-hidden="true" />
                          {emp.phone}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span className="font-mono tabular-nums">
                      Alta {formatShortSpanishDate(emp.hireDate)}
                    </span>
                    {sum.totalAttachmentsCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <Paperclip className="h-3 w-3 text-slate-400" aria-hidden="true" />
                          {sum.totalAttachmentsCount}{' '}
                          {sum.totalAttachmentsCount === 1
                            ? 'justificante'
                            : 'justificantes'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Casilla compacta y visual de Asistencia (% del curso) */}
                <div className="lg:col-span-4">
                  <div
                    data-testid={`attendance-box-${emp.id}`}
                    className="rounded-md border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-600">
                        Asistencia curso ({sum.baseWorkingDays} d)
                      </span>
                      <span
                        className={`font-mono font-bold tabular-nums ${percentTextColor}`}
                      >
                        {sum.attendancePercent.toFixed(1).replace('.', ',')}%
                      </span>
                    </div>

                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
                      role="progressbar"
                      aria-valuenow={sum.attendancePercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Asistencia de ${emp.fullName}: ${sum.attendancePercent}%`}
                    >
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${Math.min(100, Math.max(0, sum.attendancePercent))}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span
                        className={
                          sum.unjustifiedDays > 0
                            ? 'inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 font-semibold text-red-700 font-mono tabular-nums'
                            : 'text-slate-500 font-mono tabular-nums'
                        }
                      >
                        {sum.unjustifiedDays > 0 && (
                          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        {sum.unjustifiedDays} d no justif. (
                        {sum.unjustifiedPercent.toFixed(1).replace('.', ',')}%)
                      </span>

                      <span className="inline-flex items-center gap-1.5 text-slate-500 font-mono tabular-nums">
                        <span>{sum.justifiedDays} d justif.</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[#0F2942] font-medium">
                          <Stethoscope className="h-3 w-3" aria-hidden="true" />
                          {sum.medicalAppointmentsCount}{' '}
                          {sum.medicalAppointmentsCount === 1 ? 'cita' : 'citas'}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Acciones por fila */}
                <div className="flex flex-nowrap items-center justify-end gap-1.5 lg:col-span-3">
                  <button
                    type="button"
                    onClick={() => setIncidentsEmployeeId(emp.id)}
                    data-testid={`open-incidents-btn-${emp.id}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-800/30 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 whitespace-nowrap"
                  >
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                    Faltas y citas
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(emp)}
                    aria-label={`Editar ficha de ${emp.fullName}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Editar
                  </button>

                  {confirmDeleteId === emp.id ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteEmployee(emp.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                      >
                        Borrar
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
                      onClick={() => setConfirmDeleteId(emp.id)}
                      aria-label={`Eliminar empleado ${emp.fullName}`}
                      className="rounded-md border border-slate-200 p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-700 shrink-0"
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

      {/* Modal Alta / Edición de ficha de empleado + Adjuntos */}
      {isFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="employee-form-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2
                id="employee-form-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {editingEmployee ? 'Editar ficha de empleado' : 'Alta de nuevo empleado'}
              </h2>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                aria-label="Cerrar formulario de empleado"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitEmployee}
              className="flex-1 overflow-y-auto p-6 space-y-4"
            >
              {formError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                >
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="emp-full-name"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Nombre completo *
                </label>
                <input
                  id="emp-full-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej. Elena Torres Giménez"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="emp-category"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Categoría laboral *
                  </label>
                  <select
                    id="emp-category"
                    required
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as EmployeeCategory)
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  >
                    {EMPLOYEE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="emp-hire-date"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Fecha de alta *
                  </label>
                  <input
                    id="emp-hire-date"
                    type="date"
                    required
                    value={hireDate}
                    onChange={(e) => setHireDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="emp-dni"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    DNI / Identificador{' '}
                    <span className="font-normal text-slate-400">(opcional)</span>
                  </label>
                  <input
                    id="emp-dni"
                    type="text"
                    value={dni}
                    onChange={(e) => setDni(e.target.value)}
                    placeholder="Ej. 12345678A"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="emp-phone"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Teléfono / Contacto
                  </label>
                  <input
                    id="emp-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ej. 600 123 456"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>
              </div>

              {/* Documentación / Justificantes de la ficha con soporte cámara móvil */}
              <div className="space-y-2.5 border-t border-slate-200 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-xs font-semibold text-slate-700">
                      Documentos y justificantes de la ficha
                    </span>
                    <span className="text-[11px] text-slate-500">
                      PDF, JPG o PNG (las fotos se comprimen automáticamente).
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={profileFileInputRef}
                      type="file"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      multiple
                      onChange={(e) => void handleProfileAttachmentSelected(e)}
                      className="hidden"
                      data-testid="employee-file-input"
                    />
                    <input
                      ref={profileCameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handleProfileAttachmentSelected(e)}
                      className="hidden"
                      data-testid="employee-camera-input"
                    />
                    <button
                      type="button"
                      disabled={uploadingFile}
                      onClick={() => profileFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      {uploadingFile ? 'Procesando...' : 'Subir archivo'}
                    </button>
                    <button
                      type="button"
                      disabled={uploadingFile}
                      onClick={() => profileCameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-800/30 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      Tomar foto
                    </button>
                  </div>
                </div>

                {profileAttachments.length > 0 && (
                  <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-slate-50/50">
                    {profileAttachments.map((att) => (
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
                            onClick={() => setPreviewAttachment(att)}
                            aria-label={`Ver ${att.fileName}`}
                            className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadAttachment(att)}
                            aria-label={`Descargar ${att.fileName}`}
                            className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setProfileAttachments((prev) =>
                                prev.filter((item) => item.id !== att.id)
                              )
                            }
                            aria-label={`Eliminar ${att.fileName}`}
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

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uploadingFile}
                  data-testid="save-employee-btn"
                  className="rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {editingEmployee ? 'Guardar cambios' : 'Guardar empleado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de faltas, citas médicas y justificantes */}
      {activeIncidentsEmployee && (
        <EmployeeIncidentsModal
          employee={activeIncidentsEmployee}
          holidaysByDate={holidaysByDate}
          configuredWorkingDays={configuredWorkingDays}
          baseMode={baseMode}
          onClose={() => setIncidentsEmployeeId(null)}
          onSaveIncident={onSaveIncident}
          onDeleteIncident={onDeleteIncident}
          onPreviewAttachment={(att) => setPreviewAttachment(att)}
          onDownloadAttachment={handleDownloadAttachment}
        />
      )}

      {/* Modal de vista previa segura de justificante */}
      {previewAttachment && (
        <AttachmentPreviewModal
          attachment={previewAttachment}
          onClose={() => setPreviewAttachment(null)}
          onDownload={handleDownloadAttachment}
        />
      )}
    </div>
  );
}
