import { BarChart3, Calendar, Users, X } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Employee, EmployeeCategory, HolidayEntry } from '../types';
import {
  calculateEmployeeAttendance,
  formatLongSpanishDate,
  getCurrentSchoolYearLabel,
  getElapsedSchoolYearWorkingDays,
} from '../utils/employeeUtils';

interface EmployeeStatsModalProps {
  schoolName: string;
  employees: Employee[];
  effectiveHolidaysByDate: Record<string, HolidayEntry>;
  referenceDate: Date;
  onClose: () => void;
}

export function EmployeeStatsModal({
  schoolName,
  employees,
  effectiveHolidaysByDate,
  referenceDate,
  onClose,
}: EmployeeStatsModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const schoolYearLabel = useMemo(
    () => getCurrentSchoolYearLabel(referenceDate),
    [referenceDate]
  );

  const formattedToday = useMemo(
    () => formatLongSpanishDate(referenceDate),
    [referenceDate]
  );

  const elapsedWorkingDays = useMemo(
    () =>
      getElapsedSchoolYearWorkingDays(
        referenceDate,
        effectiveHolidaysByDate,
        365
      ),
    [referenceDate, effectiveHolidaysByDate]
  );

  const rows = useMemo(() => {
    return [...employees]
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'))
      .map((employee) => ({
        employee,
        summary: calculateEmployeeAttendance(employee, {
          baseMode: 'elapsed',
          holidaysByDate: effectiveHolidaysByDate,
          referenceDate,
        }),
      }));
  }, [employees, effectiveHolidaysByDate, referenceDate]);

  const globalMetrics = useMemo(() => {
    const total = rows.length;
    let sumAttendance = 0;
    let totalJustified = 0;
    let totalUnjustified = 0;
    let totalMedical = 0;
    const byCategory: Record<EmployeeCategory, number> = {
      'Cocinero/a': 0,
      'Ayudante de cocina': 0,
      'Auxiliar de comedor': 0,
    };

    for (const { employee, summary } of rows) {
      byCategory[employee.category] = (byCategory[employee.category] ?? 0) + 1;
      sumAttendance += summary.attendancePercent;
      totalJustified += summary.justifiedDays;
      totalUnjustified += summary.unjustifiedDays;
      totalMedical += summary.medicalAppointmentsCount;
    }

    return {
      total,
      avgAttendance:
        total > 0 ? Number((sumAttendance / total).toFixed(1)) : 100,
      totalJustified,
      totalUnjustified,
      totalAbsences: totalJustified + totalUnjustified,
      totalMedical,
      byCategory,
    };
  }, [rows]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="employee-stats-modal-title"
      data-testid="employee-stats-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Cabecera del modal con fecha exacta de corte */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BarChart3
                className="h-5 w-5 text-emerald-800 shrink-0"
                aria-hidden="true"
              />
              <h2
                id="employee-stats-modal-title"
                className="font-display text-lg font-bold text-slate-900 truncate"
              >
                Estadísticas de Empleados — {schoolName}
              </h2>
            </div>
            <p
              data-testid="stats-cutoff-label"
              className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <Calendar
                  className="h-3.5 w-3.5 text-emerald-700 shrink-0"
                  aria-hidden="true"
                />
                Datos calculados desde el inicio de curso hasta hoy,{' '}
                {formattedToday}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {elapsedWorkingDays}{' '}
                {elapsedWorkingDays === 1
                  ? 'día lectivo transcurrido'
                  : 'días lectivos transcurridos'}{' '}
                (curso {schoolYearLabel})
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar estadísticas de empleados"
            data-testid="close-employee-stats-btn"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenido scrollable */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Resumen general de la plantilla */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3.5">
              <p className="text-xs font-medium text-slate-500">
                Plantilla del centro
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {globalMetrics.total}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {globalMetrics.byCategory['Cocinero/a']} cocinero/a ·{' '}
                {globalMetrics.byCategory['Ayudante de cocina']} ayudante ·{' '}
                {globalMetrics.byCategory['Auxiliar de comedor']} auxiliar
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3.5">
              <p className="text-xs font-medium text-slate-500">
                Asistencia media hasta hoy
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
              <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                Sobre {elapsedWorkingDays} d lectivos reales
              </p>
            </div>

            <div
              className={`rounded-lg border px-4 py-3.5 ${
                globalMetrics.totalUnjustified > 0
                  ? 'border-red-200 bg-red-50/50'
                  : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <p className="text-xs font-medium text-slate-600">
                Faltas acumuladas
              </p>
              <p
                className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                  globalMetrics.totalUnjustified > 0
                    ? 'text-red-700'
                    : 'text-slate-900'
                }`}
              >
                {globalMetrics.totalAbsences}{' '}
                <span className="text-sm font-medium">
                  {globalMetrics.totalAbsences === 1 ? 'día' : 'días'}
                </span>
              </p>
              <p className="mt-1 text-[11px] text-slate-600 font-mono tabular-nums">
                {globalMetrics.totalJustified} justif. ·{' '}
                {globalMetrics.totalUnjustified} no justif.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3.5">
              <p className="text-xs font-medium text-slate-500">
                Citas médicas
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F2942]">
                {globalMetrics.totalMedical}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Registradas hasta hoy en el curso
              </p>
            </div>
          </div>

          {/* Tabla detallada de asistencia en tiempo real por empleado */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Detalle de asistencia por empleado (en tiempo real)
              </h3>
              <span className="text-[11px] text-slate-500">
                Excluye fines de semana, festivos nacionales/locales y vacaciones escolares
              </span>
            </div>

            {rows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/50 px-6 py-10 text-center">
                <Users
                  className="mx-auto h-8 w-8 text-slate-300"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  No hay empleados registrados en este centro
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Cuando añadas personal de cocina o comedor, aquí verás su asistencia real acumulada hasta hoy.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                      <th scope="col" className="px-4 py-2.5">
                        Empleado
                      </th>
                      <th scope="col" className="px-4 py-2.5">
                        Categoría
                      </th>
                      <th scope="col" className="px-4 py-2.5 w-48">
                        Asistencia hasta hoy
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right">
                        Faltas justif.
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right">
                        Faltas no justif.
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right">
                        Citas médicas
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map(({ employee, summary }) => {
                      const barColor =
                        summary.attendancePercent >= 95
                          ? 'bg-emerald-700'
                          : summary.attendancePercent >= 85
                            ? 'bg-amber-500'
                            : 'bg-red-600';
                      const percentTextColor =
                        summary.attendancePercent >= 95
                          ? 'text-emerald-800'
                          : summary.attendancePercent >= 85
                            ? 'text-amber-700'
                            : 'text-red-700';

                      return (
                        <tr
                          key={employee.id}
                          data-testid={`stats-employee-row-${employee.id}`}
                          className="transition-colors hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">
                              {employee.fullName}
                            </p>
                            {employee.dni && (
                              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                                DNI {employee.dni}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {employee.category}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200"
                                role="progressbar"
                                aria-valuenow={summary.attendancePercent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`Asistencia de ${employee.fullName}: ${summary.attendancePercent}%`}
                              >
                                <div
                                  className={`h-full rounded-full ${barColor}`}
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      Math.max(0, summary.attendancePercent)
                                    )}%`,
                                  }}
                                />
                              </div>
                              <span
                                className={`w-12 text-right font-mono font-bold tabular-nums ${percentTextColor}`}
                              >
                                {summary.attendancePercent
                                  .toFixed(1)
                                  .replace('.', ',')}
                                %
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {summary.justifiedDays}{' '}
                            <span className="text-slate-400">
                              {summary.justifiedDays === 1 ? 'día' : 'días'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={
                                summary.unjustifiedDays > 0
                                  ? 'font-semibold text-red-700'
                                  : 'text-slate-500'
                              }
                            >
                              {summary.unjustifiedDays}{' '}
                              <span
                                className={
                                  summary.unjustifiedDays > 0
                                    ? 'text-red-500 font-normal'
                                    : 'text-slate-400'
                                }
                              >
                                {summary.unjustifiedDays === 1 ? 'día' : 'días'}
                              </span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F2942] font-medium whitespace-nowrap">
                            {summary.medicalAppointmentsCount}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Pie del modal */}
        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50/60 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
