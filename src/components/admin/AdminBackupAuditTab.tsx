import {
  CheckCircle2,
  Download,
  FileJson,
  Filter,
  Search,
  Upload,
} from 'lucide-react';
import { ChangeEvent, useMemo, useState } from 'react';
import {
  collectGlobalAuditEntries,
  exportGlobalConfigJson,
  filterGlobalAuditEntries,
  parseAndValidateGlobalConfigImport,
} from '../../services/globalConfigService';
import { GlobalAppConfig } from '../../types';

interface AdminBackupAuditTabProps {
  globalConfig: GlobalAppConfig;
  onImportGlobalConfig: (nextConfig: GlobalAppConfig) => void;
}

const SCOPE_LABELS: Record<string, string> = {
  planner: 'Planificador',
  recipes: 'Recetario',
  ingredients: 'Ingredientes',
  rules: 'Motor normativo',
  employees: 'Empleados',
  admin: 'Administración',
};

const ACTION_LABELS: Record<string, string> = {
  create: 'Alta',
  update: 'Edición',
  delete: 'Borrado',
  generate: 'Generación',
  clear: 'Vaciado',
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminBackupAuditTab({
  globalConfig,
  onImportGlobalConfig,
}: AdminBackupAuditTabProps) {
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    config: GlobalAppConfig;
    summary: {
      usersCount: number;
      ingredientsCount: number;
      recipesCount: number;
      rulesCount: number;
    };
  } | null>(null);

  // Filtros de Auditoría Global
  const [userFilter, setUserFilter] = useState<string>('all');
  const [schoolFilter, setSchoolFilter] = useState<string>('all');
  const [scopeFilter, setScopeFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [search, setSearch] = useState<string>('');

  const allAuditEntries = useMemo(
    () => collectGlobalAuditEntries(globalConfig),
    [globalConfig]
  );

  const uniqueUsers = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of allAuditEntries) {
      if (row.userEmail) {
        map.set(row.userEmail, row.userName || row.userEmail);
      }
    }
    return Array.from(map.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], 'es')
    );
  }, [allAuditEntries]);

  const uniqueSchools = useMemo(() => {
    const set = new Set<string>();
    for (const row of allAuditEntries) {
      if (row.schoolName) set.add(row.schoolName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [allAuditEntries]);

  const filteredEntries = useMemo(
    () =>
      filterGlobalAuditEntries(allAuditEntries, {
        userFilter,
        schoolFilter,
        scopeFilter,
        dateFrom,
        dateTo,
        search,
      }),
    [allAuditEntries, userFilter, schoolFilter, scopeFilter, dateFrom, dateTo, search]
  );

  const handleExportJson = () => {
    const json = exportGlobalConfigJson(globalConfig);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const today = new Date().toISOString().slice(0, 10);
    link.download = `ceplus-configuracion-global-${today}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSelectImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setImportSuccess(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const result = parseAndValidateGlobalConfigImport(text);
      if (!result.ok) {
        setImportError(result.error);
        setPendingImport(null);
        return;
      }
      setPendingImport({
        fileName: file.name,
        config: result.config,
        summary: result.summary,
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    onImportGlobalConfig(pendingImport.config);
    setImportSuccess(
      `Copia «${pendingImport.fileName}» restaurada (${pendingImport.summary.usersCount} usuarios, ${pendingImport.summary.ingredientsCount} ingredientes base, ${pendingImport.summary.recipesCount} recetas modelo).`
    );
    setPendingImport(null);
  };

  return (
    <div className="space-y-6">
      {/* Bloque 1: Exportación e Importación JSON */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <FileJson className="mt-0.5 h-4 w-4 text-emerald-800 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Copia de seguridad completa de configuración global (JSON)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Exporta o restaura el branding, interruptores de funciones, catálogo maestro, normativas base y directorio de cuentas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="admin-export-json-btn"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Exportar copia JSON
            </button>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Importar copia JSON
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleSelectImportFile}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div className="space-y-3 px-5 py-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
            <span>
              Última actualización:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatDateTime(globalConfig.updatedAt)}
              </strong>
            </span>
            <span>
              Usuarios:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {globalConfig.users.length}
              </strong>
            </span>
            <span>
              Ingredientes base:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {globalConfig.masterCatalog.ingredients.length}
              </strong>
            </span>
            <span>
              Recetas modelo:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {globalConfig.masterCatalog.recipes.length}
              </strong>
            </span>
            <span>
              Normativas base:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {globalConfig.masterCatalog.rules.length}
              </strong>
            </span>
          </div>

          {importError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {importError}
            </div>
          )}

          {importSuccess && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-950"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>{importSuccess}</span>
            </div>
          )}

          {pendingImport && (
            <div className="flex flex-col gap-3 rounded-md border border-amber-300 bg-amber-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-amber-950">
                <div className="font-semibold">
                  Archivo validado: {pendingImport.fileName}
                </div>
                <p className="mt-0.5 text-amber-900">
                  Contiene {pendingImport.summary.usersCount} usuarios,{' '}
                  {pendingImport.summary.ingredientsCount} ingredientes base,{' '}
                  {pendingImport.summary.recipesCount} recetas modelo y{' '}
                  {pendingImport.summary.rulesCount} normativas estándar. ¿Deseas aplicar esta copia ahora?
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="rounded-md bg-emerald-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Confirmar restauración
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Bloque 2: Visor de Auditoría Global con filtros por usuario, colegio y fecha */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Auditoría global de actividad
              </h2>
              <p className="text-xs text-slate-500">
                Historial consolidado de cambios de administración y actividad operativa de todos los centros (los registros de Empleados quedan excluidos por RGPD).
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {filteredEntries.length} de {allAuditEntries.length} registros
            </span>
          </div>

          {/* Filtros */}
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <div className="relative lg:col-span-2">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Buscar en auditoría global"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar entidad, acción o detalle..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-900"
              />
            </div>

            <select
              aria-label="Filtrar auditoría por usuario"
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="all">Usuario: Todos</option>
              {uniqueUsers.map(([email, name]) => (
                <option key={email} value={email}>
                  {name} ({email})
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar auditoría por colegio"
              value={schoolFilter}
              onChange={(e) => setSchoolFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="all">Colegio: Todos</option>
              {uniqueSchools.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Fecha desde"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
            />

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="Fecha hasta"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
              />
              {(userFilter !== 'all' ||
                schoolFilter !== 'all' ||
                scopeFilter !== 'all' ||
                dateFrom ||
                dateTo ||
                search) && (
                <button
                  type="button"
                  onClick={() => {
                    setUserFilter('all');
                    setSchoolFilter('all');
                    setScopeFilter('all');
                    setDateFrom('');
                    setDateTo('');
                    setSearch('');
                  }}
                  title="Limpiar filtros"
                  className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50 shrink-0"
                >
                  <Filter className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="max-h-[460px] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 pl-5 pr-3 font-semibold">Fecha y hora</th>
                <th className="px-3 py-2.5 font-semibold">Usuario / Autor</th>
                <th className="px-3 py-2.5 font-semibold">Centro</th>
                <th className="px-3 py-2.5 font-semibold">Módulo</th>
                <th className="py-2.5 pl-3 pr-5 font-semibold">Cambio registrado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-10 text-center text-sm text-slate-500"
                  >
                    No hay registros de auditoría para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((row) => (
                  <tr
                    key={`${row.userId}-${row.id}`}
                    className="hover:bg-slate-50/70 align-top"
                  >
                    <td className="py-3 pl-5 pr-3 font-mono text-[11px] tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(row.timestamp)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900">
                        {row.author}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {row.userEmail}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-700 whitespace-nowrap">
                      {row.schoolName}
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      <span>{SCOPE_LABELS[row.scope] ?? row.scope}</span>
                      <span className="text-slate-400">
                        {' '}
                        · {ACTION_LABELS[row.action] ?? row.action}
                      </span>
                    </td>
                    <td className="py-3 pl-3 pr-5">
                      <div className="font-semibold text-slate-900">
                        {row.entityName}
                      </div>
                      <p className="mt-0.5 text-slate-600">{row.summary}</p>
                      {row.details && row.details.length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-[11px] text-slate-500">
                          {row.details.slice(0, 3).map((d, idx) => (
                            <li key={idx}>· {d}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
