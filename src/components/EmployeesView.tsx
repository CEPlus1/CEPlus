import {
  BarChart3,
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
  DEFAULT_SCHOOL_YEAR_WORKING_DAYS,
  formatFileSize,
  formatShortSpanishDate,
  getCurrentSchoolYearLabel,
  getSchoolYearStartDate,
  isSafeAttachmentDataUrl,
  sanitizeAttachmentFileName,
} from '../utils/employeeUtils';
import { processEmployeeAttachmentFile } from '../utils/imageUtils';
import { resolveSchoolHolidaysForYears } from '../utils/spanishSchoolCalendar';
import { generateEmployeeId } from '../services/employeesService';
import {
  AttachmentPreviewModal,
  EmployeeIncidentsModal,
} from './EmployeeIncidentsModal';
import { EmployeeStatsModal } from './EmployeeStatsModal';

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
  onUpdateSchoolYearWorkingDays?: (days: number) => void;
}

export function EmployeesView({
  school,
  onSaveEmployee,
  onDeleteEmployee,
  onSaveIncident,
  onDeleteIncident,
}: EmployeesViewProps) {
  const employees = school.employees ?? [];
  const configuredWorkingDays =
    school.schoolYearWorkingDays ?? DEFAULT_SCHOOL_YEAR_WORKING_DAYS;

  const [categoryFilter, setCategoryFilter] = useState<'Todos' | EmployeeCategory>('Todos');
  const [search, setSearch] = useState('');

  // Modal de Estadísticas bajo demanda (con fecha de corte en tiempo real al abrir)
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [statsReferenceDate, setStatsReferenceDate] = useState<Date>(() => new Date());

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

  // Calendario efectivo del centro (festivos nacionales, Semana Santa, Navidad, verano y locales)
  const effectiveHolidaysByDate = useMemo(() => {
    const startYear = getSchoolYearStartDate(statsReferenceDate).getFullYear();
    return resolveSchoolHolidaysForYears(school, [startYear, startYear + 1]);
  }, [school, statsReferenceDate]);

  const activeIncidentsEmployee = useMemo(
    () => employees.find((e) => e.id === incidentsEmployeeId) ?? null,
    [employees, incidentsEmployeeId]
  );

  const categoryCounts = useMemo(() => {
    const byCategory: Record<EmployeeCategory, number> = {
      'Cocinero/a': 0,
      'Ayudante de cocina': 0,
      'Auxiliar de comedor': 0,
    };
    for (const emp of employees) {
      byCategory[emp.category] = (byCategory[emp.category] ?? 0) + 1;
    }
    return byCategory;
  }, [employees]);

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

  const openStatsModal = () => {
    setStatsReferenceDate(new Date());
    setIsStatsOpen(true);
  };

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
      id: editingEmployee?.id ?? generateEmployeeId(),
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

  return (
    <div className="space-y-4">
      {/* Cabecera compacta y acción primaria */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Empleados — {school.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Personal de cocina y comedor, fichas, incidencias y justificantes del curso {schoolYearLabel}.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          data-testid="add-employee-btn"
          className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Nuevo empleado
        </button>
      </div>

      {/* Barra superior de búsqueda + botón compacto de estadísticas + filtros por categoría */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Búsqueda + icono pequeño de estadísticas */}
        <div className="flex flex-1 items-center gap-2 max-w-md">
          <div className="relative flex-1">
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

          <button
            type="button"
            onClick={openStatsModal}
            title="Ver estadísticas de asistencia"
            aria-label="Ver estadísticas de asistencia"
            data-testid="open-employee-stats-btn"
            className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 transition-colors hover:border-emerald-800/40 hover:bg-emerald-50 hover:text-emerald-900 focus-visible:outline-2 focus-visible:outline-emerald-800"
          >
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </button>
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
              cat === 'Todos' ? employees.length : categoryCounts[cat] ?? 0;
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

      {/* Listado compacto de empleados */}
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
              ? 'Añade al personal de cocina y comedor para gestionar sus fichas, incidencias y justificantes.'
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
            const totalAttachmentsCount =
              (emp.attachments ?? []).length +
              (emp.incidents ?? []).reduce(
                (acc, inc) => acc + (inc.attachments ?? []).length,
                0
              );

            return (
              <div
                key={emp.id}
                data-testid={`employee-row-${emp.id}`}
                className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
              >
                {/* Identidad y datos esenciales del empleado */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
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
                          <Phone
                            className="h-3 w-3 text-slate-400"
                            aria-hidden="true"
                          />
                          {emp.phone}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span className="font-mono tabular-nums">
                      Alta {formatShortSpanishDate(emp.hireDate)}
                    </span>
                    {totalAttachmentsCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <Paperclip
                            className="h-3 w-3 text-slate-400"
                            aria-hidden="true"
                          />
                          {totalAttachmentsCount}{' '}
                          {totalAttachmentsCount === 1
                            ? 'justificante'
                            : 'justificantes'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Accesos rápidos a incidencias y ficha */}
                <div className="flex flex-nowrap items-center justify-end gap-1.5 shrink-0">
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

      {/* Modal bajo demanda de Estadísticas de Empleados (calculado hasta hoy) */}
      {isStatsOpen && (
        <EmployeeStatsModal
          schoolName={school.name}
          employees={employees}
          effectiveHolidaysByDate={effectiveHolidaysByDate}
          referenceDate={statsReferenceDate}
          onClose={() => setIsStatsOpen(false)}
        />
      )}

      {/* Modal de faltas, citas médicas y justificantes */}
      {activeIncidentsEmployee && (
        <EmployeeIncidentsModal
          employee={activeIncidentsEmployee}
          holidaysByDate={effectiveHolidaysByDate}
          configuredWorkingDays={configuredWorkingDays}
          baseMode="elapsed"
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
