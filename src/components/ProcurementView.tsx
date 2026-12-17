import {
  AlertCircle,
  Archive,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileScan,
  FileText,
  Info,
  Leaf,
  Loader2,
  MapPin,
  Printer,
  ShoppingCart,
} from 'lucide-react';
import { KeyboardEvent, MouseEvent, useEffect, useMemo, useState } from 'react';
import {
  ArchivedDeliveryNote,
  DayMenu,
  DeliveryNoteData,
  DeliveryNoteSyncOverride,
  DeliveryNoteSyncResult,
  DinersByAge,
  GlobalBrandingConfig,
  HolidayEntry,
  Ingredient,
  Recipe,
  RegulatoryRule,
  School,
  SupplierOrderGroup,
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
import { formatSecondWithSideDish } from '../utils/sideDishUtils';
import { getHolidayDisplayMeta } from '../utils/spanishSchoolCalendar';
import { downloadSupplierOrderDocx } from '../utils/supplierOrderDocx';
import { CePlusLogo } from './CePlusLogo';
import { DeliveryNoteDigitizer } from './DeliveryNoteDigitizer';
import { DeliveryNotesHistoryModal } from './DeliveryNotesHistoryModal';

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
  onUpdateDiners?: (diners: DinersByAge) => void;
  archivedDeliveryNotes: ArchivedDeliveryNote[];
  onSaveDeliveryNote: (params: {
    note: DeliveryNoteData;
    imageDataUrl?: string | null;
    fileName?: string;
    overrides?: DeliveryNoteSyncOverride[];
  }) => DeliveryNoteSyncResult | null;
  onDeleteArchivedDeliveryNote: (noteId: string) => void;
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
  archivedDeliveryNotes,
  onSaveDeliveryNote,
  onDeleteArchivedDeliveryNote,
}: ProcurementViewProps) {
  const [subTab, setSubTab] = useState<'pedidos' | 'albaran'>('pedidos');
  const [sourcingScope, setSourcingScope] = useState<'week' | 'month'>('week');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyInitialNoteId, setHistoryInitialNoteId] = useState<string | null>(
    null
  );
  const [expandedSuppliers, setExpandedSuppliers] = useState<Set<string>>(
    () => new Set()
  );
  const [exportingSupplier, setExportingSupplier] = useState<string | null>(null);
  const [pinnedDetailKey, setPinnedDetailKey] = useState<string | null>(null);
  const [hoveredDetailKey, setHoveredDetailKey] = useState<string | null>(null);

  const effectiveSubTab: 'pedidos' | 'albaran' = allowDeliveryNoteAI
    ? subTab
    : 'pedidos';

  useEffect(() => {
    if (!pinnedDetailKey) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinnedDetailKey(null);
      }
    };
    const handleOutsideClick = () => {
      setPinnedDetailKey(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('click', handleOutsideClick);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('click', handleOutsideClick);
    };
  }, [pinnedDetailKey]);

  const handleOpenHistory = (selectedNoteId?: string) => {
    setHistoryInitialNoteId(selectedNoteId ?? null);
    setIsHistoryOpen(true);
  };

  const toggleSupplierAccordion = (supplierName: string) => {
    setExpandedSuppliers((prev) => {
      const next = new Set(prev);
      if (next.has(supplierName)) {
        next.delete(supplierName);
      } else {
        next.add(supplierName);
      }
      return next;
    });
  };

  const handleAccordionKeyDown = (
    e: KeyboardEvent<HTMLDivElement>,
    supplierName: string
  ) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleSupplierAccordion(supplierName);
    }
  };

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

  const handleExportSupplierWord = async (
    e: MouseEvent<HTMLButtonElement>,
    group: SupplierOrderGroup
  ) => {
    e.stopPropagation();
    if (exportingSupplier === group.supplier) return;
    setExportingSupplier(group.supplier);
    try {
      await downloadSupplierOrderDocx({
        school,
        group,
        weekRangeLabel: activeWeekInfo.rangeLabel,
        monthTitle,
        mondayKey: activeWeekInfo.mondayKey,
        schoolDaysCount,
        totalDiners,
      });
    } finally {
      setExportingSupplier((curr) => (curr === group.supplier ? null : curr));
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* Cabecera superior del módulo con sub-pestañas e Histórico de albaranes */}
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
                ? 'Listado semanal de pedidos agrupado por proveedor según los comensales configurados en el centro.'
                : 'Digitaliza albaranes de entrega, revisa cantidades y precios, archívalos en el histórico y sincroniza ingredientes y costes.'}
            </p>
          </div>
        </div>

        {/* Sub-pestañas y acceso al Histórico de albaranes */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
          {allowDeliveryNoteAI && (
            <div
              role="tablist"
              aria-label="Secciones de pedidos y producción"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-1"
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

          <button
            type="button"
            data-testid="procurement-albaran-history-btn"
            onClick={() => handleOpenHistory()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:border-emerald-700 hover:bg-emerald-50/50 hover:text-emerald-950 whitespace-nowrap"
          >
            <Archive className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
            Histórico de albaranes
            <span
              data-testid="procurement-albaran-history-count"
              className="ml-0.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700"
            >
              {archivedDeliveryNotes.length}
            </span>
          </button>
        </div>
      </div>

      {effectiveSubTab === 'albaran' ? (
        <DeliveryNoteDigitizer
          school={school}
          ingredients={ingredients}
          onSaveDeliveryNote={onSaveDeliveryNote}
          onOpenHistory={handleOpenHistory}
        />
      ) : (
        <>
          {/* Cabecera visible solo al imprimir */}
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
              {schoolDaysCount === 1 ? '' : 's'} · {totalDiners} comensales/día
            </p>
          </div>

          {/* 1. Cabecera simplificada: únicamente selector de semana destacado + acciones rápidas */}
          <section
            data-testid="procurement-week-header"
            className="no-print flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-end sm:justify-between sm:px-5"
          >
            <div className="w-full sm:max-w-md">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="proc-week-select"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700"
                >
                  <Calendar className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                  Semana de pedido ({monthTitle})
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    aria-label="Mes anterior"
                    className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    aria-label="Mes siguiente"
                    className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <select
                id="proc-week-select"
                data-testid="proc-week-select"
                value={activeWeekInfo.mondayKey}
                onChange={(e) => onSelectMondayKey(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              >
                {monthWeeks.map((w) => (
                  <option key={w.mondayKey} value={w.mondayKey}>
                    {w.rangeLabel}
                    {w.containsToday ? ' (Semana actual)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
              <div className="text-xs text-slate-500 sm:text-right">
                <div>
                  {holidayCount > 0 ? (
                    <span className="font-medium text-amber-900">
                      {schoolDaysCount} día{schoolDaysCount === 1 ? '' : 's'} lectivo
                      {schoolDaysCount === 1 ? '' : 's'} ({holidayCount} festivo
                      {holidayCount === 1 ? '' : 's'})
                    </span>
                  ) : (
                    <span>5 días lectivos</span>
                  )}
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span data-testid="proc-total-diners" className="font-mono font-semibold text-slate-700">
                    {totalDiners}
                  </span>{' '}
                  comensales
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={explosion.groups.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Exportar CSV
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  Imprimir
                </button>
              </div>
            </div>
          </section>

          {/* 2. Resumen del menú semanal inmediatamente debajo del selector */}
          <section
            data-testid="procurement-menu-summary"
            className="rounded-lg border border-slate-200 bg-white overflow-hidden print-break-inside-avoid"
          >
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
                          {formatSecondWithSideDish(
                            d.segundoId ? recipesMap.get(d.segundoId)?.name : null,
                            d.guarnicionId
                              ? recipesMap.get(d.guarnicionId)?.name
                              : null
                          ) || '—'}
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

          {/* 3. Listado compacto de proveedores en formato acordeón (desplegable inline) */}
          <section
            data-testid="procurement-suppliers-section"
            className="rounded-lg border border-slate-200 bg-white overflow-visible"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b border-slate-200 bg-slate-50/90 px-5 py-3">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Pedidos por proveedor
                </h2>
                <p className="text-xs text-slate-500">
                  {explosion.groups.length === 0
                    ? 'Sin proveedores requeridos para esta semana.'
                    : `${explosion.groups.length} proveedor${explosion.groups.length === 1 ? '' : 'es'} · Pulsa un proveedor para desplegar sus artículos.`}
                </p>
              </div>
              {explosion.groups.length > 0 && (
                <div className="flex items-baseline gap-2 text-right">
                  <span className="text-xs text-slate-500">Total semana</span>
                  <span
                    data-testid="proc-total-cost"
                    className="font-mono text-base font-bold tabular-nums text-emerald-950"
                  >
                    {formatEuro(explosion.totalCost)}
                  </span>
                </div>
              )}
            </div>

            {explosion.groups.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-900">
                  No hay necesidades de compra calculadas para {activeWeekInfo.rangeLabel}.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Asegúrate de haber asignado platos a los días lectivos de esa semana y de tener comensales configurados en el centro.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {explosion.groups.map((group) => {
                  const isExpanded = expandedSuppliers.has(group.supplier);
                  const isExporting = exportingSupplier === group.supplier;

                  return (
                    <div
                      key={group.supplier}
                      data-testid="supplier-accordion-item"
                      className="print-break-inside-avoid"
                    >
                      {/* Fila compacta del proveedor (desplegable inline al pulsar) */}
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        data-testid="supplier-accordion-header"
                        onClick={() => toggleSupplierAccordion(group.supplier)}
                        onKeyDown={(e) => handleAccordionKeyDown(e, group.supplier)}
                        className={`flex cursor-pointer items-center justify-between gap-3 px-5 py-3.5 transition-colors select-none ${
                          isExpanded
                            ? 'bg-emerald-50/45 hover:bg-emerald-50/70'
                            : 'bg-white hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-slate-200 bg-white text-slate-500">
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="font-display text-sm font-bold text-slate-900 truncate">
                              {group.supplier}
                            </div>
                            <div className="text-xs text-slate-500">
                              {group.items.length} artículo
                              {group.items.length === 1 ? '' : 's'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500">
                              Subtotal
                            </div>
                            <div className="font-mono text-sm font-bold tabular-nums text-emerald-900">
                              {formatEuro(group.subtotalCost)}
                            </div>
                          </div>

                          <button
                            type="button"
                            title="Exportar pedido a Word"
                            aria-label={`Exportar pedido a Word para ${group.supplier}`}
                            data-testid="supplier-export-word-btn"
                            disabled={isExporting}
                            onClick={(e) => void handleExportSupplierWord(e, group)}
                            className="no-print inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 transition-colors hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900 disabled:opacity-50"
                          >
                            {isExporting ? (
                              <Loader2 className="h-4 w-4 animate-spin text-emerald-800" aria-hidden="true" />
                            ) : (
                              <FileText className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Contenido desplegable inline (sin ventanas modales) */}
                      {isExpanded && (
                        <div
                          data-testid="supplier-accordion-body"
                          className="border-t border-slate-200/80 bg-slate-50/40 px-2 py-2 sm:px-5 sm:py-3"
                        >
                          <table
                            data-testid="supplier-items-table"
                            className="w-full border-collapse text-left text-xs"
                          >
                            <thead>
                              <tr className="border-b border-slate-200 text-slate-500">
                                <th className="py-2 pl-2 pr-3 font-semibold">
                                  Ingrediente
                                </th>
                                <th className="px-3 py-2 font-semibold hidden sm:table-cell">
                                  Grupo
                                </th>
                                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                                  Peso necesario
                                </th>
                                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                                  Coste estimado
                                </th>
                                <th className="no-print py-2 pl-2 pr-2 text-right font-semibold w-12">
                                  <span className="sr-only">Detalles</span>
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/60">
                              {group.items.map((item, idx) => {
                                const detailKey = `${group.supplier}::${item.ingredient.id}`;
                                const isDetailOpen =
                                  pinnedDetailKey === detailKey ||
                                  hoveredDetailKey === detailKey;
                                const openUpward =
                                  group.items.length >= 2 &&
                                  idx === group.items.length - 1;

                                return (
                                  <tr
                                    key={item.ingredient.id}
                                    className="bg-white/80 hover:bg-white transition-colors"
                                  >
                                    <td className="py-2.5 pl-2 pr-3 font-medium text-slate-900">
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
                                    <td className="px-3 py-2.5 text-slate-600 hidden sm:table-cell">
                                      {item.ingredient.nutritionalGroup}
                                    </td>
                                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                                      {formatNumber(item.totalGrossUnits, 2)}{' '}
                                      {item.ingredient.unit}
                                    </td>
                                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-900 whitespace-nowrap">
                                      {formatEuro(item.estimatedCost)}
                                    </td>
                                    <td className="no-print py-2.5 pl-2 pr-2 text-right">
                                      <div
                                        className="relative inline-flex justify-end"
                                        onMouseEnter={() => setHoveredDetailKey(detailKey)}
                                        onMouseLeave={() =>
                                          setHoveredDetailKey((curr) =>
                                            curr === detailKey ? null : curr
                                          )
                                        }
                                      >
                                        <button
                                          type="button"
                                          data-testid="ingredient-details-btn"
                                          aria-label={`Detalles técnicos de ${item.ingredient.name}`}
                                          aria-expanded={isDetailOpen}
                                          title="Ver detalles técnicos"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setPinnedDetailKey((curr) =>
                                              curr === detailKey ? null : detailKey
                                            );
                                          }}
                                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                                            isDetailOpen
                                              ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                                              : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-700'
                                          }`}
                                        >
                                          <Info className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>

                                        {isDetailOpen && (
                                          <div
                                            role="tooltip"
                                            data-testid="ingredient-details-popover"
                                            onClick={(e) => e.stopPropagation()}
                                            className={`absolute right-0 z-30 w-56 rounded-lg border border-slate-200 bg-white p-3 text-left shadow-lg ${
                                              openUpward
                                                ? 'bottom-full mb-1.5'
                                                : 'top-full mt-1.5'
                                            }`}
                                          >
                                            <div className="border-b border-slate-100 pb-1.5 text-[11px] font-bold text-slate-800">
                                              Detalles técnicos
                                            </div>
                                            <dl className="mt-2 space-y-1.5 text-[11px]">
                                              <div className="flex items-center justify-between gap-2">
                                                <dt className="text-slate-500">Peso neto</dt>
                                                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                                                  {formatNumber(item.totalNetGrams / 1000, 2)}{' '}
                                                  {item.ingredient.unit}
                                                </dd>
                                              </div>
                                              <div className="flex items-center justify-between gap-2">
                                                <dt className="text-slate-500">Merma</dt>
                                                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                                                  {formatNumber(item.ingredient.wastePercent, 0)} %
                                                </dd>
                                              </div>
                                              <div className="flex items-center justify-between gap-2">
                                                <dt className="text-slate-500">Precio bruto</dt>
                                                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                                                  {formatEuro(item.ingredient.pricePerUnit)}/
                                                  {item.ingredient.unit}
                                                </dd>
                                              </div>
                                            </dl>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Indicadores de Sostenibilidad compactos al pie (sin recargar la vista principal) */}
          <section
            data-testid="procurement-sourcing-panel"
            className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 print-break-inside-avoid"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Sostenibilidad y origen de compra (Km 0 y Ecológico)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Porcentaje real del gasto en ingredientes de proximidad y ecológicos frente a los objetivos de {school.name}.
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

            <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2">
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
                    className="rounded-md border border-slate-200 bg-slate-50/50 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                          <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                          Producto Local / Proximidad (Km 0)
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {formatEuro(activeSourcingStats.localCost)} de{' '}
                          {formatEuro(activeSourcingStats.totalCost)} ({formatNumber(activeSourcingStats.localWeightPercent, 1)}% en peso necesario)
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

                    <div className="relative mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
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
                    className="rounded-md border border-slate-200 bg-slate-50/50 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                          <Leaf className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                          Producto Ecológico
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {formatEuro(activeSourcingStats.organicCost)} de{' '}
                          {formatEuro(activeSourcingStats.totalCost)} ({formatNumber(activeSourcingStats.organicWeightPercent, 1)}% en peso necesario)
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

                    <div className="relative mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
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
        </>
      )}

      <DeliveryNotesHistoryModal
        isOpen={isHistoryOpen}
        schoolName={school.name}
        notes={archivedDeliveryNotes}
        initialSelectedNoteId={historyInitialNoteId}
        onClose={() => {
          setIsHistoryOpen(false);
          setHistoryInitialNoteId(null);
        }}
        onDeleteNote={onDeleteArchivedDeliveryNote}
        onGoToDigitizer={allowDeliveryNoteAI ? () => setSubTab('albaran') : undefined}
      />
    </div>
  );
}
