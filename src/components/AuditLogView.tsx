import { Download, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AuditAction, AuditLogEntry, AuditScope } from '../types';
import { buildAuditCsv, formatAuditTimestamp } from '../utils/audit';

interface AuditLogViewProps {
  schoolName: string;
  logs: AuditLogEntry[];
  onClearLogs: () => void;
}

const ACTION_LABELS: Record<AuditAction, string> = {
  create: 'Alta',
  update: 'Modificación',
  delete: 'Eliminación',
  generate: 'Generación automática',
  clear: 'Vaciado',
};

const SCOPE_LABELS: Record<AuditScope, string> = {
  planner: 'Planificador de menús',
  recipes: 'Escandallos y fichas técnicas',
  ingredients: 'Precios e ingredientes',
  rules: 'Normativa y pliegos',
  employees: 'Personal y empleados',
  admin: 'Administración global',
};

export function AuditLogView({ schoolName, logs, onClearLogs }: AuditLogViewProps) {
  const [scopeFilter, setScopeFilter] = useState<'Todos' | AuditScope>('Todos');
  const [authorFilter, setAuthorFilter] = useState<string>('Todos');
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const authors = useMemo(() => {
    const set = new Set(logs.map((l) => l.author).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (scopeFilter !== 'Todos' && entry.scope !== scopeFilter) return false;
      if (authorFilter !== 'Todos' && entry.author !== authorFilter) return false;
      if (!q) return true;
      return (
        entry.entityName.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.author.toLowerCase().includes(q) ||
        (entry.schoolName ?? '').toLowerCase().includes(q) ||
        (entry.details ?? []).some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [logs, scopeFilter, authorFilter, search]);

  const handleExportCsv = () => {
    const csv = buildAuditCsv(filteredLogs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeSchool = schoolName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `ceplus-audit-log-${safeSchool}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Registro de cambios — {schoolName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Histórico persistente de las modificaciones realizadas en el planificador de menús, escandallos, precios y normativa, indicando colegio, responsable y fecha exacta.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Exportar histórico CSV
          </button>

          {confirmClear ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearLogs();
                  setConfirmClear(false);
                }}
                className="rounded-md bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
              >
                Confirmar borrado
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Limpiar registro
            </button>
          )}
        </div>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 lg:grid-cols-12">
        <div className="lg:col-span-3 min-w-0">
          <label
            htmlFor="audit-search"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Buscar por plato, día, detalle o responsable
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="audit-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ej. Lentejas, Ecocomedores..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
            />
          </div>
        </div>

        <div className="lg:col-span-6 min-w-0">
          <span className="block text-xs font-medium text-slate-600 mb-1">
            Módulo auditado
          </span>
          <div
            role="tablist"
            aria-label="Filtrar registro por módulo"
            className="flex flex-wrap w-full items-center gap-1 rounded-md bg-slate-100 p-1"
          >
            {(
              [
                { id: 'Todos', label: 'Todos' },
                { id: 'planner', label: 'Planificador' },
                { id: 'employees', label: 'Empleados' },
                { id: 'recipes', label: 'Escandallos' },
                { id: 'ingredients', label: 'Precios' },
                { id: 'rules', label: 'Normativa' },
              ] as const
            ).map((tab) => {
              const active = scopeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setScopeFilter(tab.id)}
                  className={`flex-1 rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-3 min-w-0">
          <label
            htmlFor="audit-author-filter"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Responsable
          </label>
          <select
            id="audit-author-filter"
            value={authorFilter}
            onChange={(e) => setAuthorFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
          >
            <option value="Todos">Todos los responsables</option>
            {authors.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabla de histórico de auditoría */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 text-xs text-slate-500">
          <span>
            Mostrando{' '}
            <strong
              data-testid="audit-count"
              className="font-mono tabular-nums text-slate-900"
            >
              {filteredLogs.length}
            </strong>{' '}
            evento{filteredLogs.length === 1 ? '' : 's'} registrado
            {filteredLogs.length === 1 ? '' : 's'}
          </span>
          <span>Ordenado del más reciente al más antiguo</span>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              No hay registros de cambios que coincidan con el filtro actual.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Cualquier edición en el planificador de menús, fichas técnicas, precios o normativa quedará registrada automáticamente aquí.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-4 pr-3 whitespace-nowrap">Fecha y hora</th>
                  <th className="px-3 py-3 whitespace-nowrap">Colegio</th>
                  <th className="px-3 py-3 whitespace-nowrap">Responsable</th>
                  <th className="px-3 py-3 whitespace-nowrap">Módulo / Acción</th>
                  <th className="px-3 py-3">Elemento</th>
                  <th className="py-3 pl-3 pr-4">Detalle del cambio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {filteredLogs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="transition-colors hover:bg-slate-50/70"
                  >
                    <td className="py-3.5 pl-4 pr-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {formatAuditTimestamp(entry.timestamp)}
                    </td>
                    <td className="px-3 py-3.5 text-xs font-semibold text-emerald-900 whitespace-nowrap">
                      {entry.schoolName || schoolName}
                    </td>
                    <td className="px-3 py-3.5 text-xs font-medium text-slate-900 whitespace-nowrap">
                      {entry.author}
                    </td>
                    <td className="px-3 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          entry.scope === 'planner' || entry.scope === 'rules'
                            ? 'text-emerald-900'
                            : 'text-slate-900'
                        }`}
                      >
                        {SCOPE_LABELS[entry.scope]}
                      </span>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span>{ACTION_LABELS[entry.action]}</span>
                    </td>
                    <td className="px-3 py-3.5 text-xs font-semibold text-slate-900">
                      {entry.entityName}
                    </td>
                    <td className="py-3.5 pl-3 pr-4 text-xs text-slate-700">
                      <p className="font-medium text-slate-800">{entry.summary}</p>
                      {entry.details && entry.details.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-500">
                          {entry.details.map((line, i) => (
                            <li key={i} className="font-mono tabular-nums">
                              — {line}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
