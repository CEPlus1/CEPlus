import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileScan,
  Leaf,
  MapPin,
  Printer,
  ShoppingCart,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  DayMenu,
  DinersByAge,
  GlobalBrandingConfig,
  HolidayEntry,
  Ingredient,
  IngredientPriceUpdate,
  Recipe,
  RegulatoryRule,
  School,
} from '../types';
import {
  buildWeekMenuFromDateMap,
  formatMonthYearTitle,
  getMonthSchoolWeeks,
} from '../utils/calendarDates';
import {
  buildProcurementCsv,
  calculateMonthSourcingStats,
  calculateProcurementExplosion,
  calculateWeekSourcingStats,
  formatEuro,
  formatNumber,
} from '../utils/calculations';
import { getHolidayDisplayMeta } from '../utils/spanishSchoolCalendar';
import { CePlusLogo } from './CePlusLogo';
import { DeliveryNoteDigitizer } from './DeliveryNoteDigitizer';

interface ProcurementViewProps {
  school: School;
  menusByDate: Record<string, DayMenu>;
  holidaysByDate: Record<string, HolidayEntry>;
  recipes: Recipe[];
  ingredients: Ingredient[];
  rules: RegulatoryRule[];
  diners: DinersByAge;
  viewYear: number;
  viewMonth: number;
  selectedMondayKey: string;
  allowDeliveryNoteAI?: boolean;
  branding?: GlobalBrandingConfig;
  onChangeMonth: (year: number, month: number) => void;
  onSelectMondayKey: (mondayKey: string) => void;
  onUpdateDiners: (diners: DinersByAge) => void;
  onApplyDeliveryNotePriceUpdates: (params: {
    supplierName: string;
    documentNumber: string;
    documentDate: string;
    updates: IngredientPriceUpdate[];
  }) => void;
}

export function ProcurementView({
  school,
  menusByDate,
  holidaysByDate,
  recipes,
  ingredients,
  rules,
  diners,
  viewYear,
  viewMonth,
  selectedMondayKey,
  allowDeliveryNoteAI = true,
  branding,
  onChangeMonth,
  onSelectMondayKey,
  onUpdateDiners,
  onApplyDeliveryNotePriceUpdates,
}: ProcurementViewProps) {
  const [subTab, setSubTab] = useState<'pedidos' | 'albaran'>('pedidos');
  const [sourcingScope, setSourcingScope] = useState<'week' | 'month'>('week');
  const effectiveSubTab: 'pedidos' | 'albaran' = allowDeliveryNoteAI
    ? subTab
    : 'pedidos';

  const monthTitle = useMemo(
    () => formatMonthYearTitle(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthWeeks = useMemo(
    () => getMonthSchoolWeeks(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthWeekMenus = useMemo(
    () =>
      monthWeeks.map((w, idx) =>
        buildWeekMenuFromDateMap(w, menusByDate, idx, holidaysByDate)
      ),
    [monthWeeks, menusByDate, holidaysByDate]
  );

  const activeWeekInfo = useMemo(() => {
    const found = monthWeeks.find((w) => w.mondayKey === selectedMondayKey);
    if (found) return found;
    return monthWeeks.find((w) => w.containsToday) ?? monthWeeks[0];
  }, [monthWeeks, selectedMondayKey]);

  const activeWeekMenu = useMemo(
    () =>
      buildWeekMenuFromDateMap(activeWeekInfo, menusByDate, 0, holidaysByDate),
    [activeWeekInfo, menusByDate, holidaysByDate]
  );

  const holidayCount = useMemo(
    () => Object.keys(activeWeekMenu.holidayDays ?? {}).length,
    [activeWeekMenu]
  );
  const schoolDaysCount = 5 - holidayCount;

  const recipesMap = useMemo(
    () => new Map(recipes.map((r) => [r.id, r])),
    [recipes]
  );

  const totalDiners = diners.infantil + diners.primaria1 + diners.primaria2;

  const explosion = useMemo(
    () =>
      calculateProcurementExplosion(activeWeekMenu, recipes, ingredients, diners),
    [activeWeekMenu, recipes, ingredients, diners]
  );

  const weekSourcingStats = useMemo(
    () =>
      calculateWeekSourcingStats(activeWeekMenu, recipes, ingredients, diners),
    [activeWeekMenu, recipes, ingredients, diners]
  );

  const monthSourcingStats = useMemo(
    () =>
      calculateMonthSourcingStats(monthWeekMenus, recipes, ingredients, diners),
    [monthWeekMenus, recipes, ingredients, diners]
  );

  const activeSourcingStats =
    sourcingScope === 'month' ? monthSourcingStats : weekSourcingStats;

  const localTargetRule = useMemo(
    () =>
      rules.find(
        (r) =>
          r.enabled &&
          r.kind === 'sourcing_percentage' &&
          (r.sourcingMetric ?? 'local') === 'local'
      ),
    [rules]
  );

  const organicTargetRule = useMemo(
    () =>
      rules.find(
        (r) =>
          r.enabled &&
          r.kind === 'sourcing_percentage' &&
          r.sourcingMetric === 'organic'
      ),
    [rules]
  );

  const handlePrevMonth = () => {
    const d = new Date(viewYear, viewMonth - 1, 1);
    onChangeMonth(d.getFullYear(), d.getMonth());
  };

  const handleNextMonth = () => {
    const d = new Date(viewYear, viewMonth + 1, 1);
    onChangeMonth(d.getFullYear(), d.getMonth());
  };

  const handleExportCsv = () => {
    const csv = buildProcurementCsv(
      school.name,
      `${activeWeekInfo.rangeLabel} (${monthTitle})`,
      diners,
      explosion.groups,
      explosion.totalCost
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeSchool = school.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `ceplus-pedido-${safeSchool}-${activeWeekInfo.mondayKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-start gap-3">
          {school.logoDataUrl && (
            <img
              src={school.logoDataUrl}
              alt={`Logotipo de ${school.name}`}
              className="h-11 w-11 shrink-0 rounded-md border border-slate-200 bg-white object-contain p-1 mt-0.5"
            />
          )}
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Pedidos y producción — {school.name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {effectiveSubTab === 'pedidos'
                ? 'Explosión automática de ingredientes en peso bruto (aplicando mermas), excluyendo festivos y agrupada por proveedor.'
                : 'Digitaliza albaranes de entrega con IA, revisa cantidades y precios y actualiza costes de ingredientes y fichas técnicas.'}
            </p>
          </div>
        </div>

        {/* Sub-pestañas: Pedidos a proveedores / Digitalizar Albarán */}
        {allowDeliveryNoteAI && (
          <div
            role="tablist"
            aria-label="Secciones de pedidos y producción"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-1 shrink-0 self-start lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveSubTab === 'pedidos'}
              onClick={() => setSubTab('pedidos')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                effectiveSubTab === 'pedidos'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
              Pedidos a proveedores
            </button>
            <button
              type="button"
              role="tab"
              data-testid="procurement-albaran-tab"
              aria-selected={effectiveSubTab === 'albaran'}
              onClick={() => setSubTab('albaran')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                effectiveSubTab === 'albaran'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileScan className="h-3.5 w-3.5" aria-hidden="true" />
              Digitalizar Albarán
            </button>
          </div>
        )}
      </div>

      {effectiveSubTab === 'albaran' ? (
        <DeliveryNoteDigitizer
          school={school}
          ingredients={ingredients}
          onApplyPriceUpdates={onApplyDeliveryNotePriceUpdates}
        />
      ) : (
        <>
          {/* Barra de acciones de exportación e impresión */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              {holidayCount > 0 ? (
                <span>
                  Semana con{' '}
                  <strong className="font-semibold text-amber-900">
                    {schoolDaysCount} día{schoolDaysCount === 1 ? '' : 's'} lectivo
                    {schoolDaysCount === 1 ? '' : 's'}
                  </strong>{' '}
                  ({holidayCount} festivo{holidayCount === 1 ? '' : 's'} excluido
                  {holidayCount === 1 ? '' : 's'} del pedido).
                </span>
              ) : (
                <span>Semana completa (5 días lectivos de lunes a viernes).</span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={explosion.groups.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Imprimir menú y pedido
              </button>
            </div>
          </div>

          {/* Cabecera visible al imprimir con logotipo SVG CEPlus + logotipo del colegio */}
          <div className="hidden print-only border-b border-slate-300 pb-4 mb-4">
            <div className="flex items-center justify-between gap-4">
              <CePlusLogo branding={branding} />
              <div className="flex items-center gap-3 text-right">
                <div>
                  <div className="font-display text-base font-bold text-slate-900">
                    {school.name}
                  </div>
                  <div className="text-xs text-slate-600">
                    Cód. {school.code} · {school.city} · {activeWeekInfo.rangeLabel} ({monthTitle})
                  </div>
                </div>
                {school.logoDataUrl && (
                  <img
                    src={school.logoDataUrl}
                    alt={`Logotipo de ${school.name}`}
                    className="h-12 w-12 rounded border border-slate-200 bg-white object-contain p-0.5"
                  />
                )}
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-600">
              Hoja de Menú y Pedido a Proveedores · {schoolDaysCount} día
              {schoolDaysCount === 1 ? '' : 's'} lectivo
              {schoolDaysCount === 1 ? '' : 's'} · Comensales: Infantil {diners.infantil} · Primaria 1: {diners.primaria1} · Primaria 2: {diners.primaria2} (Total: {totalDiners} comensales/día)
            </p>
          </div>

          {/* Parámetros: Mes + Selección de semana real + Comensales por tramo */}
          <div className="no-print grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-5 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="proc-week-select"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Semana real ({monthTitle})
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    aria-label="Mes anterior"
                    className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    aria-label="Mes siguiente"
                    className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <select
                id="proc-week-select"
                value={activeWeekInfo.mondayKey}
                onChange={(e) => onSelectMondayKey(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              >
                {monthWeeks.map((w) => (
                  <option key={w.mondayKey} value={w.mondayKey}>
                    {w.rangeLabel}
                    {w.containsToday ? ' (Semana actual)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="diners-infantil"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Infantil (3–5)
              </label>
              <input
                id="diners-infantil"
                type="number"
                min="0"
                step="1"
                value={diners.infantil}
                onChange={(e) =>
                  onUpdateDiners({
                    ...diners,
                    infantil: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="diners-p1"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Primaria 1 (6–9)
              </label>
              <input
                id="diners-p1"
                type="number"
                min="0"
                step="1"
                value={diners.primaria1}
                onChange={(e) =>
                  onUpdateDiners({
                    ...diners,
                    primaria1: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>

            <div className="lg:col-span-3">
              <label
                htmlFor="diners-p2"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Primaria 2 (10–12 años)
              </label>
              <input
                id="diners-p2"
                type="number"
                min="0"
                step="1"
                value={diners.primaria2}
                onChange={(e) =>
                  onUpdateDiners({
                    ...diners,
                    primaria2: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>
          </div>

          {/* KPIs resumen de pedido */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Total comensales / día</div>
              <div
                data-testid="proc-total-diners"
                className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900"
              >
                {totalDiners}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Proveedores implicados</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                {explosion.groups.length}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Volumen bruto estimado</div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                {formatNumber(explosion.totalGrossKg, 1)} kg/L
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="text-xs font-medium text-emerald-900">
                Coste total estimado del pedido
              </div>
              <div
                data-testid="proc-total-cost"
                className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-950"
              >
                {formatEuro(explosion.totalCost)}
              </div>
            </div>
          </div>

          {/* Indicadores de Sostenibilidad: Producto Local (Km 0) y Ecológico */}
          <section
            data-testid="procurement-sourcing-panel"
            className="rounded-lg border border-slate-200 bg-white p-5 print-break-inside-avoid"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Sostenibilidad y origen de compra (Km 0 y Ecológico)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Porcentaje real del gasto en ingredientes de proximidad y ecológicos frente a los objetivos del motor normativo de {school.name}.
                </p>
              </div>
              <div
                role="tablist"
                aria-label="Periodo de métricas de proximidad y ecológico"
                className="no-print inline-flex items-center gap-1 rounded-md bg-slate-100 p-1 self-start sm:self-auto"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={sourcingScope === 'week'}
                  onClick={() => setSourcingScope('week')}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    sourcingScope === 'week'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semana seleccionada
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sourcingScope === 'month'}
                  onClick={() => setSourcingScope('month')}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    sourcingScope === 'month'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mes ({monthTitle})
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Tarjeta Local / Km 0 */}
              {(() => {
                const pct = activeSourcingStats.localPercent;
                const target = localTargetRule?.minPercent;
                const meetsTarget =
                  target === undefined
                    ? true
                    : activeSourcingStats.plannedDays === 0
                      ? true
                      : pct + 0.05 >= target;
                return (
                  <div
                    data-testid="proc-sourcing-local"
                    className="rounded-md border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                          <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                          Producto Local / Proximidad (Km 0)
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {formatEuro(activeSourcingStats.localCost)} de{' '}
                          {formatEuro(activeSourcingStats.totalCost)} ({formatNumber(activeSourcingStats.localWeightPercent, 1)}% en peso bruto)
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-lg font-bold tabular-nums text-emerald-950">
                          {formatNumber(pct, 1)}%
                        </div>
                        {target !== undefined ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                              meetsTarget ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {meetsTarget ? (
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="h-3 w-3" aria-hidden="true" />
                            )}
                            Objetivo &gt;= {target}%
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Sin objetivo normativo
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className={`h-full rounded-full transition-all ${
                          meetsTarget ? 'bg-emerald-600' : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                      {target !== undefined && (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-900/80"
                          style={{ left: `${Math.min(100, Math.max(0, target))}%` }}
                          title={`Objetivo mínimo: ${target}%`}
                        />
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Tarjeta Producto Ecológico */}
              {(() => {
                const pct = activeSourcingStats.organicPercent;
                const target = organicTargetRule?.minPercent;
                const meetsTarget =
                  target === undefined
                    ? true
                    : activeSourcingStats.plannedDays === 0
                      ? true
                      : pct + 0.05 >= target;
                return (
                  <div
                    data-testid="proc-sourcing-organic"
                    className="rounded-md border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                          <Leaf className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                          Producto Ecológico
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {formatEuro(activeSourcingStats.organicCost)} de{' '}
                          {formatEuro(activeSourcingStats.totalCost)} ({formatNumber(activeSourcingStats.organicWeightPercent, 1)}% en peso bruto)
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-lg font-bold tabular-nums text-teal-950">
                          {formatNumber(pct, 1)}%
                        </div>
                        {target !== undefined ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                              meetsTarget ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {meetsTarget ? (
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="h-3 w-3" aria-hidden="true" />
                            )}
                            Objetivo &gt;= {target}%
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Sin objetivo normativo
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className={`h-full rounded-full transition-all ${
                          meetsTarget ? 'bg-teal-600' : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                      {target !== undefined && (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-900/80"
                          style={{ left: `${Math.min(100, Math.max(0, target))}%` }}
                          title={`Objetivo mínimo: ${target}%`}
                        />
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </section>

          {/* Resumen del menú semanal seleccionado con fechas exactas y festivos */}
          <section className="rounded-lg border border-slate-200 bg-white overflow-hidden print-break-inside-avoid">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Resumen del menú — {activeWeekInfo.rangeLabel}
              </h2>
            </div>
            <div className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-5 md:divide-x md:divide-y-0">
              {activeWeekInfo.days.map((dayInfo) => {
                const holiday = activeWeekMenu.holidayDays?.[dayInfo.dayOfWeek];
                const holidayMeta = holiday ? getHolidayDisplayMeta(holiday) : null;
                const d = activeWeekMenu.days[dayInfo.dayOfWeek];
                return (
                  <div
                    key={dayInfo.dateKey}
                    className={`p-3.5 text-xs space-y-1.5 ${
                      holidayMeta
                        ? holidayMeta.uiCellClass
                        : dayInfo.isToday
                          ? 'bg-emerald-50/40'
                          : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-slate-900">
                        {dayInfo.shortDateLabel}
                      </span>
                      {dayInfo.isToday && (
                        <span className="text-[10px] font-bold uppercase text-emerald-700">
                          Hoy
                        </span>
                      )}
                    </div>
                    {holiday && holidayMeta ? (
                      <div className="pt-1">
                        <div
                          className={`font-display text-xs font-extrabold uppercase tracking-wider ${holidayMeta.uiTitleTextClass}`}
                        >
                          {holidayMeta.badgeLabel}
                        </div>
                        {holiday.reason && (
                          <p className="mt-0.5 text-[11px] text-slate-700">
                            {holiday.reason}
                          </p>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="text-slate-700">
                          <span className="text-slate-400">1.º </span>
                          {d.primeroId ? recipesMap.get(d.primeroId)?.name : '—'}
                        </div>
                        <div className="text-slate-700">
                          <span className="text-slate-400">2.º </span>
                          {d.segundoId ? recipesMap.get(d.segundoId)?.name : '—'}
                        </div>
                        <div className="text-slate-600">
                          <span className="text-slate-400">P. </span>
                          {d.postreId ? recipesMap.get(d.postreId)?.name : '—'}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Lista de la compra agrupada por proveedor */}
          {explosion.groups.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-900">
                No hay necesidades de compra calculadas para {activeWeekInfo.rangeLabel}.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Asegúrate de haber asignado platos a los días lectivos de esa semana y de indicar al menos 1 comensal.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {explosion.groups.map((group) => (
                <section
                  key={group.supplier}
                  className="overflow-hidden rounded-lg border border-slate-200 bg-white print-break-inside-avoid"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/90 px-5 py-3">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        {group.supplier}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {group.items.length} referencia
                        {group.items.length === 1 ? '' : 's'} a pedir
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-slate-500">
                        Subtotal proveedor
                      </div>
                      <div className="font-mono text-sm font-bold tabular-nums text-emerald-900">
                        {formatEuro(group.subtotalCost)}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 pl-5 pr-3 font-semibold">
                            Ingrediente
                          </th>
                          <th className="px-3 py-2.5 font-semibold">Grupo</th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Peso neto
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Merma
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Peso bruto a pedir
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Precio bruto
                          </th>
                          <th className="py-2.5 pl-3 pr-5 text-right font-semibold">
                            Coste estimado
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {group.items.map((item) => (
                          <tr
                            key={item.ingredient.id}
                            className="hover:bg-slate-50/60"
                          >
                            <td className="py-2.5 pl-5 pr-3 font-medium text-slate-900">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>{item.ingredient.name}</span>
                                {item.ingredient.isLocal && (
                                  <span className="rounded border border-emerald-200 bg-emerald-50 px-1 py-0.5 text-[10px] font-semibold text-emerald-900">
                                    Km 0
                                  </span>
                                )}
                                {item.ingredient.isOrganic && (
                                  <span className="rounded border border-teal-200 bg-teal-50 px-1 py-0.5 text-[10px] font-semibold text-teal-900">
                                    Eco
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">
                              {item.ingredient.nutritionalGroup}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {formatNumber(item.totalNetGrams / 1000, 2)}{' '}
                              {item.ingredient.unit}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">
                              {formatNumber(item.ingredient.wastePercent, 0)} %
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatNumber(item.totalGrossUnits, 2)}{' '}
                              {item.ingredient.unit}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {formatEuro(item.ingredient.pricePerUnit)}/
                              {item.ingredient.unit}
                            </td>
                            <td className="py-2.5 pl-3 pr-5 text-right font-mono font-semibold tabular-nums text-emerald-900">
                              {formatEuro(item.estimatedCost)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
