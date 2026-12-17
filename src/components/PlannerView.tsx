import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileUp,
  Leaf,
  MapPin,
  Maximize2,
  Printer,
  RefreshCw,
  Share2,
  Undo2,
  X,
} from 'lucide-react';
import { MouseEvent, useEffect, useMemo, useState } from 'react';
import {
  ALLERGENS,
  DAYS_OF_WEEK,
  DayMenu,
  DayOfWeek,
  DinersByAge,
  HolidayEntry,
  HolidayType,
  Ingredient,
  Recipe,
  RegulatoryRule,
  School,
} from '../types';
import {
  CalendarDayInfo,
  CalendarWeekInfo,
  buildWeekMenuFromDateMap,
  formatDateKey,
  formatMonthYearTitle,
  getMondayOfWeek,
  getMonthSchoolWeeks,
} from '../utils/calendarDates';
import {
  calculateDayMenuCost,
  formatEuro,
  formatNumber,
  getRecipeAllergens,
} from '../utils/calculations';
import {
  ECOCOMEDORES_CANARIAS_PROFILE,
  SEASONAL_WHEELS,
  getDefaultSeasonalWheelForDate,
  inferNormativeProfileIdFromRules,
} from '../data/ecocomedoresProfile';
import { validateWeekMenu } from '../utils/ruleEngine';
import { formatSecondWithSideDish } from '../utils/sideDishUtils';
import { getHolidayDisplayMeta } from '../utils/spanishSchoolCalendar';
import { SchoolInitialMenuImportPayload } from '../utils/schoolInitialMenuImport';
import { CePlusLogo } from './CePlusLogo';
import { PlannerMenuImportModal } from './PlannerMenuImportModal';
import { WeeklyMenuExportModal } from './WeeklyMenuExportModal';

interface PlannerViewProps {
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
  onChangeMonth: (year: number, month: number, nextMondayKey?: string) => void;
  onSelectMondayKey: (mondayKey: string) => void;
  onUpdateDateSlot: (
    dateKey: string,
    slot: keyof DayMenu,
    recipeId: string | null,
    dayFullLabel: string
  ) => void;
  onSetHoliday: (
    dateKey: string,
    entry: HolidayEntry,
    dayFullLabel: string
  ) => void;
  onRemoveHoliday: (dateKey: string, dayFullLabel: string) => void;
  onGenerateWeek: (weekInfo: CalendarWeekInfo) => void;
  onClearWeek: (weekInfo: CalendarWeekInfo) => void;
  onGoToSchoolsTemplate: () => void;
  onSaveSchoolRecipients: (emails: string[]) => void;
  onLogMenuExport: (params: {
    format: 'PDF' | 'JPG' | 'Correo electrónico';
    weekRangeLabel: string;
    details?: string[];
  }) => void;
  onImportMenuPayload: (payload: SchoolInitialMenuImportPayload) => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  dayInfo: CalendarDayInfo;
  hasDishes: boolean;
  existingHoliday?: HolidayEntry;
}

interface HolidayModalState {
  dayInfo: CalendarDayInfo;
  type: HolidayType;
  reason: string;
  hasDishes: boolean;
  existingHoliday?: HolidayEntry;
}

export function PlannerView({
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
  onChangeMonth,
  onSelectMondayKey,
  onUpdateDateSlot,
  onSetHoliday,
  onRemoveHoliday,
  onGenerateWeek,
  onClearWeek,
  onGoToSchoolsTemplate,
  onSaveSchoolRecipients,
  onLogMenuExport,
  onImportMenuPayload,
}: PlannerViewProps) {
  const [calendarMode, setCalendarMode] = useState<'mensual' | 'semanal'>('mensual');
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [holidayModal, setHolidayModal] = useState<HolidayModalState | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [isImportMenuModalOpen, setIsImportMenuModalOpen] = useState<boolean>(false);

  // Cerrar menú contextual al pulsar Escape, hacer clic fuera o desplazarse
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  const monthTitle = useMemo(
    () => formatMonthYearTitle(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthWeeks = useMemo(
    () => getMonthSchoolWeeks(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const weekMenus = useMemo(
    () =>
      monthWeeks.map((wInfo, idx) =>
        buildWeekMenuFromDateMap(wInfo, menusByDate, idx, holidaysByDate)
      ),
    [monthWeeks, menusByDate, holidaysByDate]
  );

  const activeWeekIdx = useMemo(() => {
    const found = monthWeeks.findIndex((w) => w.mondayKey === selectedMondayKey);
    if (found >= 0) return found;
    const todayWeek = monthWeeks.findIndex((w) => w.containsToday);
    return todayWeek >= 0 ? todayWeek : 0;
  }, [monthWeeks, selectedMondayKey]);

  const activeWeekInfo = monthWeeks[activeWeekIdx] ?? monthWeeks[0];
  const activeWeekMenu = weekMenus[activeWeekIdx] ?? weekMenus[0];

  const recipesMap = useMemo(
    () => new Map(recipes.map((r) => [r.id, r])),
    [recipes]
  );
  const ingredientsMap = useMemo(
    () => new Map(ingredients.map((i) => [i.id, i])),
    [ingredients]
  );
  const allergenShortMap = useMemo(
    () => new Map(ALLERGENS.map((a) => [a.id, a.label])),
    []
  );

  const primeros = useMemo(
    () =>
      recipes
        .filter((r) => r.course === 'Primero')
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [recipes]
  );
  const segundos = useMemo(
    () =>
      recipes
        .filter((r) => r.course === 'Segundo')
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [recipes]
  );
  const guarniciones = useMemo(
    () =>
      recipes
        .filter((r) => r.course === 'Guarnición')
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [recipes]
  );
  const postres = useMemo(
    () =>
      recipes
        .filter((r) => r.course === 'Postre')
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [recipes]
  );

  const weekValidations = useMemo(
    () =>
      weekMenus.map((w) =>
        validateWeekMenu(w, recipes, ingredients, rules, diners)
      ),
    [weekMenus, recipes, ingredients, rules, diners]
  );

  const activeValidation = weekValidations[activeWeekIdx] ?? weekValidations[0];

  const activeNormativeProfileId = useMemo(
    () => inferNormativeProfileIdFromRules(rules, school.normativeProfileId),
    [rules, school.normativeProfileId]
  );

  const activeSeasonalWheelCfg = useMemo(
    () =>
      SEASONAL_WHEELS[school.seasonalWheel ?? getDefaultSeasonalWheelForDate()],
    [school.seasonalWheel]
  );

  const sortedActiveEvaluations = useMemo(() => {
    const order = { fail: 0, pass: 1, disabled: 2 } as const;
    return [...activeValidation.evaluations].sort(
      (a, b) => order[a.status] - order[b.status]
    );
  }, [activeValidation.evaluations]);

  const failingDayReasonsByWeek = useMemo(() => {
    return weekValidations.map((val) => {
      const map = new Map<DayOfWeek, string[]>();
      for (const ev of val.evaluations) {
        if (ev.status !== 'fail') continue;
        for (const day of ev.failingDays) {
          const list = map.get(day) ?? [];
          list.push(ev.rule.name);
          map.set(day, list);
        }
      }
      return map;
    });
  }, [weekValidations]);

  const activeFailingDayReasons =
    failingDayReasonsByWeek[activeWeekIdx] ?? new Map<DayOfWeek, string[]>();

  const monthlyAverageCost = useMemo(() => {
    const planned = weekValidations.filter((v) => v.plannedDays > 0);
    if (planned.length === 0) return 0;
    return (
      planned.reduce((sum, v) => sum + v.dailyAverageCost, 0) / planned.length
    );
  }, [weekValidations]);

  const compliantWeeksCount = useMemo(
    () =>
      weekValidations.filter((v) => v.isFullyCompliant && v.plannedDays > 0)
        .length,
    [weekValidations]
  );

  const handlePrevMonth = () => {
    const prevDate = new Date(viewYear, viewMonth - 1, 1);
    onChangeMonth(prevDate.getFullYear(), prevDate.getMonth());
    setFeedbackBanner(null);
  };

  const handleNextMonth = () => {
    const nextDate = new Date(viewYear, viewMonth + 1, 1);
    onChangeMonth(nextDate.getFullYear(), nextDate.getMonth());
    setFeedbackBanner(null);
  };

  const handleJumpToday = () => {
    const now = new Date();
    const todayMondayKey = formatDateKey(getMondayOfWeek(now));
    onChangeMonth(now.getFullYear(), now.getMonth(), todayMondayKey);
    setFeedbackBanner(null);
  };

  const openWeekDetail = (weekInfo: CalendarWeekInfo) => {
    onSelectMondayKey(weekInfo.mondayKey);
    setCalendarMode('semanal');
    setFeedbackBanner(null);
  };

  const handleGenerateClick = (weekInfo: CalendarWeekInfo) => {
    onGenerateWeek(weekInfo);
    setFeedbackBanner(
      `Combinación viable generada automáticamente (${weekInfo.rangeLabel}) para ${school.name}.`
    );
  };

  const visibleWeekReferenceDate = useMemo(() => {
    const key = activeWeekInfo?.mondayKey;
    if (key && /^\d{4}-\d{2}-\d{2}$/.test(key)) {
      const [y, m, d] = key.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date(viewYear, viewMonth, 1);
  }, [activeWeekInfo, viewYear, viewMonth]);

  const handlePlannerMenuImportComplete = (
    payload: SchoolInitialMenuImportPayload
  ) => {
    onImportMenuPayload(payload);
    setIsImportMenuModalOpen(false);

    const importedDates = Object.keys(payload.menusByDate).sort();
    const firstDateKey = importedDates[0];
    if (firstDateKey && /^\d{4}-\d{2}-\d{2}$/.test(firstDateKey)) {
      const [y, m, d] = firstDateKey.split('-').map(Number);
      const firstDate = new Date(y, m - 1, d);
      const nextMondayKey = formatDateKey(getMondayOfWeek(firstDate));
      if (y !== viewYear || m - 1 !== viewMonth) {
        onChangeMonth(y, m - 1, nextMondayKey);
      } else {
        onSelectMondayKey(nextMondayKey);
      }
    }

    const summaryParts: string[] = [
      `${payload.plannedDaysCount} ${
        payload.plannedDaysCount === 1 ? 'día planificado' : 'días planificados'
      } (${payload.dateRangeLabel})`,
    ];
    if (payload.newRecipes.length > 0) {
      summaryParts.push(
        `${payload.newRecipes.length} ${
          payload.newRecipes.length === 1 ? 'plato nuevo' : 'platos nuevos'
        } en recetario`
      );
    } else if (payload.reusedRecipesCount > 0) {
      summaryParts.push(
        `${payload.reusedRecipesCount} ${
          payload.reusedRecipesCount === 1 ? 'plato vinculado' : 'platos vinculados'
        }`
      );
    }
    if (payload.newIngredients.length > 0) {
      summaryParts.push(
        `${payload.newIngredients.length} ${
          payload.newIngredients.length === 1
            ? 'ingrediente añadido'
            : 'ingredientes añadidos'
        }`
      );
    }
    setFeedbackBanner(
      `Menú importado correctamente: ${summaryParts.join(' · ')}.`
    );
  };

  const importMenuModalOverlay = isImportMenuModalOpen ? (
    <PlannerMenuImportModal
      schoolName={school.name}
      recipes={recipes}
      ingredients={ingredients}
      calendarConfig={school.calendarConfig}
      existingHolidaysByDate={holidaysByDate}
      visibleWeekReferenceDate={visibleWeekReferenceDate}
      visibleWeekLabel={activeWeekInfo?.rangeLabel}
      onClose={() => setIsImportMenuModalOpen(false)}
      onImportComplete={handlePlannerMenuImportComplete}
    />
  ) : null;

  // Menú contextual (clic derecho en celda o tarjeta de día)
  const handleDayContextMenu = (
    e: MouseEvent,
    dayInfo: CalendarDayInfo,
    hasDishes: boolean
  ) => {
    e.preventDefault();
    const menuWidth = 260;
    const menuHeight = 160;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 12);
    setContextMenu({
      x: Math.max(8, x),
      y: Math.max(8, y),
      dayInfo,
      hasDishes,
      existingHoliday: holidaysByDate[dayInfo.dateKey],
    });
  };

  // Solicitar marcado de festivo (pide confirmación breve si ya había platos asignados)
  const requestMarkHoliday = (
    dayInfo: CalendarDayInfo,
    type: HolidayType,
    hasDishes: boolean,
    openReasonModal = false
  ) => {
    const existing = holidaysByDate[dayInfo.dateKey];
    setContextMenu(null);
    const normalizedType: HolidayType =
      type === 'festivo' || type === 'no_lectivo' ? type : 'festivo';

    if (hasDishes || openReasonModal) {
      setHolidayModal({
        dayInfo,
        type: normalizedType,
        reason: existing?.reason ?? '',
        hasDishes,
        existingHoliday: existing,
      });
      return;
    }

    const entry: HolidayEntry = {
      type: normalizedType,
      reason: existing?.reason,
      source: 'manual',
    };
    const meta = getHolidayDisplayMeta(entry);
    onSetHoliday(dayInfo.dateKey, entry, dayInfo.fullDateLabel);
    setFeedbackBanner(
      `${dayInfo.fullDateLabel} marcado como ${meta.badgeLabel}.`
    );
  };

  const handleConfirmHolidayModal = () => {
    if (!holidayModal) return;
    const cleanReason = holidayModal.reason.trim();
    const entry: HolidayEntry = {
      type: holidayModal.type,
      reason: cleanReason || undefined,
      source: 'manual',
    };
    const meta = getHolidayDisplayMeta(entry);
    onSetHoliday(
      holidayModal.dayInfo.dateKey,
      entry,
      holidayModal.dayInfo.fullDateLabel
    );
    setFeedbackBanner(
      `${holidayModal.dayInfo.fullDateLabel} marcado como ${meta.badgeLabel}${
        cleanReason ? ` (${cleanReason})` : ''
      }.`
    );
    setHolidayModal(null);
  };

  const handleRemoveHolidayAction = (dayInfo: CalendarDayInfo) => {
    setContextMenu(null);
    setHolidayModal(null);
    onRemoveHoliday(dayInfo.dateKey, dayInfo.fullDateLabel);
    setFeedbackBanner(
      `${dayInfo.fullDateLabel} convertido en día lectivo para ${school.name}.`
    );
  };

  const handlePrintMenus = () => {
    window.print();
  };

  // Sub-componente reutilizable para menú contextual + modal de festivo
  const holidayOverlays = (
    <>
      {contextMenu && (() => {
        const existingMeta = contextMenu.existingHoliday
          ? getHolidayDisplayMeta(contextMenu.existingHoliday)
          : null;
        return (
          <div
            role="menu"
            data-testid="day-context-menu"
            style={{ top: contextMenu.y, left: contextMenu.x }}
            onClick={(e) => e.stopPropagation()}
            className="no-print fixed z-50 w-72 rounded-lg border border-slate-200 bg-white py-1.5 shadow-xl"
          >
            <div className="border-b border-slate-100 px-3 py-1.5">
              <div className="text-[11px] font-semibold text-slate-600">
                {contextMenu.dayInfo.fullDateLabel}
              </div>
              {existingMeta && contextMenu.existingHoliday && (
                <div className={`mt-0.5 text-[10.5px] font-bold uppercase ${existingMeta.uiTitleTextClass}`}>
                  {existingMeta.badgeLabel}
                  {contextMenu.existingHoliday.reason
                    ? ` · ${contextMenu.existingHoliday.reason}`
                    : ''}
                </div>
              )}
            </div>
            {contextMenu.existingHoliday && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="convert-to-working-day-btn"
                  onClick={() => handleRemoveHolidayAction(contextMenu.dayInfo)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                >
                  <Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Convertir en día lectivo
                </button>
                <div className="my-1 border-t border-slate-100" />
              </>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                requestMarkHoliday(
                  contextMenu.dayInfo,
                  'festivo',
                  contextMenu.hasDishes
                )
              }
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-amber-900 hover:bg-amber-50"
            >
              <CalendarOff className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
              Marcar como FESTIVO LOCAL
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                requestMarkHoliday(
                  contextMenu.dayInfo,
                  'no_lectivo',
                  contextMenu.hasDishes
                )
              }
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100"
            >
              <CalendarOff className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              Marcar como LIBRE DISPOSICIÓN
            </button>
            {contextMenu.existingHoliday && (
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  requestMarkHoliday(
                    contextMenu.dayInfo,
                    contextMenu.existingHoliday!.type,
                    false,
                    true
                  )
                }
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                Personalizar tipo o motivo
              </button>
            )}
          </div>
        );
      })()}

      {holidayModal && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="holiday-modal-title"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="holiday-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Configurar día no lectivo — {holidayModal.dayInfo.fullDateLabel}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Este cambio se guarda únicamente para {school.name}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHolidayModal(null)}
                aria-label="Cerrar diálogo"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {holidayModal.hasDishes && (
              <div
                role="alert"
                className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
              >
                <strong>Atención:</strong> Este día ya tiene platos asignados. Al marcarlo como festivo o no lectivo se eliminará automáticamente el menú de esta fecha.
              </div>
            )}

            {holidayModal.existingHoliday?.source === 'national_calendar' && (
              <div className="mt-4 rounded-md border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
                Fecha precargada automáticamente del <strong>Calendario Escolar Nacional de España</strong>. Puedes personalizar su etiqueta local o convertirla en día lectivo.
              </div>
            )}

            <div className="mt-4 space-y-3">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tipo de jornada manual
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setHolidayModal({ ...holidayModal, type: 'festivo' })
                    }
                    className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                      holidayModal.type === 'festivo'
                        ? 'border-amber-600 bg-amber-50 text-amber-950'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    FESTIVO LOCAL
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHolidayModal({ ...holidayModal, type: 'no_lectivo' })
                    }
                    className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                      holidayModal.type === 'no_lectivo'
                        ? 'border-slate-700 bg-slate-100 text-slate-950'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    LIBRE DISPOSICIÓN
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="holiday-reason-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Motivo (opcional)
                </label>
                <input
                  id="holiday-reason-input"
                  type="text"
                  value={holidayModal.reason}
                  onChange={(e) =>
                    setHolidayModal({ ...holidayModal, reason: e.target.value })
                  }
                  placeholder="Ej. Festivo local, Libre disposición, Puente..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
              {holidayModal.existingHoliday ? (
                <button
                  type="button"
                  onClick={() => handleRemoveHolidayAction(holidayModal.dayInfo)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Convertir en día lectivo
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHolidayModal(null)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmHolidayModal}
                  className="rounded-md bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                >
                  {holidayModal.hasDishes
                    ? 'Confirmar y eliminar menú'
                    : 'Guardar festivo'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // Cabecera de impresión para menús (conviven limpiamente logotipo CEPlus + logotipo del colegio)
  const printHeader = (subtitle: string) => (
    <div className="hidden print-only border-b border-slate-300 pb-4 mb-5">
      <div className="flex items-center justify-between gap-4">
        <CePlusLogo />
        <div className="flex items-center gap-3 text-right">
          <div>
            <div className="font-display text-base font-bold text-slate-900">
              {school.name}
            </div>
            <div className="text-xs text-slate-600">
              Cód. {school.code} · {school.city} · {subtitle}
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
    </div>
  );

  if (calendarMode === 'mensual') {
    return (
      <div className="space-y-5">
        {printHeader(`Menú mensual — ${monthTitle}`)}

        {/* Encabezado del Calendario Mensual con logotipo del centro + navegación por meses */}
        <div className="no-print flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex items-start gap-3">
            {school.logoDataUrl && (
              <img
                src={school.logoDataUrl}
                alt={`Logotipo de ${school.name}`}
                data-testid="planner-school-logo"
                className="h-12 w-12 shrink-0 rounded-md border border-slate-200 bg-white object-contain p-1 mt-0.5"
              />
            )}
            <div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span className="font-semibold text-emerald-900">{school.name}</span>
                <span aria-hidden="true">·</span>
                <span>Calendario mensual lectivo (Lunes a Viernes)</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-700">
                  {compliantWeeksCount}/{monthWeeks.length} semanas conformes
                </span>
                {monthlyAverageCost > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-700">
                      Media {formatEuro(monthlyAverageCost)}/día
                    </span>
                  </>
                )}
              </div>
              <h1
                data-testid="calendar-month-title"
                className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900"
              >
                {monthTitle}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Mes anterior
            </button>
            <button
              type="button"
              onClick={handleJumpToday}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/70 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap"
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Hoy
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap"
            >
              Mes siguiente
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="planner-import-menu-btn"
              onClick={() => setIsImportMenuModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              Importar menú
            </button>
            <button
              type="button"
              onClick={handlePrintMenus}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Imprimir menú
            </button>
          </div>
        </div>

        {/* Leyenda discreta de estados + pista clic derecho festivos */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
              Cumple normativa
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-red-600" aria-hidden="true" />
              Alerta normativa
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-600" aria-hidden="true" />
              Festivo nacional
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-500" aria-hidden="true" />
              Vacaciones
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              Festivo local / Libre disp.
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden="true" />
              Sin planificar
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Clic derecho en cualquier día para marcar festivo local o convertirlo en día lectivo.
          </span>
        </div>

        {feedbackBanner && (
          <div
            data-testid="planner-feedback-banner"
            className="no-print flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900"
          >
            <span>{feedbackBanner}</span>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="text-emerald-800 hover:underline"
            >
              Ocultar
            </button>
          </div>
        )}

        {/* Cuadrícula Mensual Compacta */}
        <div data-testid="monthly-calendar-grid" className="space-y-3">
          {monthWeeks.map((weekInfo, idx) => {
            const weekMenu = weekMenus[idx];
            const val = weekValidations[idx];
            const dayReasons = failingDayReasonsByWeek[idx];

            return (
              <section
                key={weekInfo.mondayKey}
                data-testid={`month-week-row-${weekInfo.mondayKey}`}
                className={`overflow-hidden rounded-lg border bg-white print-break-inside-avoid ${
                  weekInfo.containsToday
                    ? 'border-emerald-300'
                    : 'border-slate-200'
                }`}
              >
                {/* Cabecera de fila de semana */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 ${
                    weekInfo.containsToday
                      ? 'border-emerald-200/80 bg-emerald-50/40'
                      : 'border-slate-200 bg-slate-50/90'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openWeekDetail(weekInfo)}
                    className="group flex flex-wrap items-center gap-x-2.5 gap-y-1 text-left focus-visible:outline-2 focus-visible:outline-emerald-800 rounded"
                  >
                    <span className="font-display text-sm font-bold text-slate-900 group-hover:text-emerald-900">
                      {weekInfo.rangeLabel}
                    </span>
                    {weekInfo.containsToday && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-xs font-semibold text-emerald-800">
                          Semana actual
                        </span>
                      </>
                    )}
                    {val.holidayCount > 0 && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-xs font-medium text-amber-800">
                          {val.schoolDaysCount} día
                          {val.schoolDaysCount === 1 ? '' : 's'} lectivo
                          {val.schoolDaysCount === 1 ? '' : 's'}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="font-mono text-xs tabular-nums text-slate-600">
                      {val.schoolDaysCount === 0
                        ? 'Semana sin servicio'
                        : val.plannedDays > 0
                          ? `Media ${formatEuro(val.dailyAverageCost)}/día`
                          : 'Sin menús asignados'}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    {val.schoolDaysCount === 0 ? (
                      <span className="text-xs font-semibold text-sky-800">
                        No lectiva
                      </span>
                    ) : val.plannedDays === 0 ? (
                      <span className="text-xs text-slate-500">Pendiente</span>
                    ) : val.isFullyCompliant ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Cumple normativa
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        {val.failedCount > 0 && val.incompleteDays.length > 0
                          ? `${val.failedCount} alerta${val.failedCount === 1 ? '' : 's'} · ${val.incompleteDays.length} día${val.incompleteDays.length === 1 ? '' : 's'} pendiente${val.incompleteDays.length === 1 ? '' : 's'}`
                          : val.incompleteDays.length > 0
                            ? `${val.incompleteDays.length} día${val.incompleteDays.length === 1 ? '' : 's'} con plato pendiente`
                            : `${val.failedCount} alerta${val.failedCount === 1 ? '' : 's'}`}
                      </span>
                    )}
                  </button>

                  <div className="no-print flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleGenerateClick(weekInfo)}
                      disabled={val.schoolDaysCount === 0}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Autocompletar
                    </button>
                    <button
                      type="button"
                      onClick={() => openWeekDetail(weekInfo)}
                      aria-label={`Ampliar ${weekInfo.rangeLabel}`}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <Maximize2 className="h-3 w-3" aria-hidden="true" />
                      Ampliar semana
                    </button>
                  </div>
                </div>

                {/* 5 celdas compactas (Lunes a Viernes) */}
                <div className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-5 md:divide-x md:divide-y-0">
                  {weekInfo.days.map((dayInfo) => {
                    const holiday = holidaysByDate[dayInfo.dateKey];
                    const holidayMeta = holiday
                      ? getHolidayDisplayMeta(holiday)
                      : null;
                    const dayMenu = weekMenu.days[dayInfo.dayOfWeek];
                    const p = dayMenu.primeroId
                      ? recipesMap.get(dayMenu.primeroId)
                      : null;
                    const s = dayMenu.segundoId
                      ? recipesMap.get(dayMenu.segundoId)
                      : null;
                    const g = dayMenu.guarnicionId
                      ? recipesMap.get(dayMenu.guarnicionId)
                      : null;
                    const secondWithSideLabel = formatSecondWithSideDish(
                      s?.name,
                      g?.name
                    );
                    const d = dayMenu.postreId
                      ? recipesMap.get(dayMenu.postreId)
                      : null;

                    const dayCost = calculateDayMenuCost(
                      dayMenu,
                      recipesMap,
                      ingredientsMap,
                      diners
                    );
                    const issues = dayReasons.get(dayInfo.dayOfWeek) ?? [];
                    const incompleteInfo = val.incompleteDays.find(
                      (item) => item.day === dayInfo.dayOfWeek
                    );
                    const hasCompleteDay = Boolean(p && s && d);

                    const dotColor = holidayMeta
                      ? holidayMeta.uiDotClass
                      : !dayCost.hasAnyDish && !incompleteInfo
                        ? 'bg-slate-300'
                        : issues.length > 0
                          ? 'bg-red-600'
                          : incompleteInfo || (!val.isFullyCompliant && !hasCompleteDay)
                            ? 'bg-amber-500'
                            : 'bg-emerald-600';

                    const statusText = holidayMeta
                      ? holiday?.reason
                        ? `${holidayMeta.shortLabel}: ${holiday.reason}`
                        : holidayMeta.shortLabel
                      : incompleteInfo
                        ? `Plato pendiente: falta ${incompleteInfo.missingCourses.join(', ')}`
                        : !dayCost.hasAnyDish
                          ? 'Sin planificar'
                          : issues.length > 0
                            ? `Alerta: ${issues.join(', ')}`
                            : 'Cumple normativa';

                    const isOutsideMonth = !dayInfo.inTargetMonth;

                    return (
                      <div
                        key={dayInfo.dateKey}
                        data-date={dayInfo.dateKey}
                        data-today={dayInfo.isToday ? 'true' : undefined}
                        data-holiday={holiday ? holiday.type : undefined}
                        data-holiday-source={holiday?.source}
                        data-outside-month={isOutsideMonth ? 'true' : undefined}
                        aria-disabled={isOutsideMonth ? true : undefined}
                        onContextMenu={(e) => {
                          if (isOutsideMonth) return;
                          handleDayContextMenu(e, dayInfo, dayCost.hasAnyDish);
                        }}
                        className={`flex flex-col justify-between p-3 text-xs transition-colors ${
                          isOutsideMonth
                            ? 'bg-slate-100/75 text-slate-400 opacity-55 select-none'
                            : holidayMeta
                              ? holidayMeta.uiCellClass
                              : dayInfo.isToday
                                ? 'bg-emerald-50/50 ring-2 ring-inset ring-emerald-600'
                                : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-2">
                            <div className="flex items-center gap-1 min-w-0">
                              <span
                                className={`text-[11.5px] font-semibold truncate ${
                                  isOutsideMonth
                                    ? 'text-slate-400'
                                    : holidayMeta
                                      ? holidayMeta.uiHeaderTextClass
                                      : dayInfo.isToday
                                        ? 'text-emerald-950'
                                        : 'text-slate-800'
                                }`}
                              >
                                {dayInfo.shortDateLabel}
                              </span>
                              {dayInfo.isToday && (
                                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                                  Hoy
                                </span>
                              )}
                            </div>

                            {!isOutsideMonth && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                {!holiday && dayCost.hasAnyDish && (
                                  <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-700">
                                    {formatEuro(dayCost.average)}
                                  </span>
                                )}
                                <span
                                  title={statusText}
                                  className={`inline-block h-2 w-2 rounded-full ${dotColor}`}
                                >
                                  <span className="sr-only">{statusText}</span>
                                </span>
                              </div>
                            )}
                          </div>

                          {isOutsideMonth ? (
                            <p className="py-2 text-[11px] text-slate-400">
                              {holidayMeta
                                ? holidayMeta.badgeLabel
                                : dayCost.hasAnyDish
                                  ? `${p?.name ?? '—'} · ${secondWithSideLabel || '—'}`
                                  : 'Fuera del mes'}
                            </p>
                          ) : holiday && holidayMeta ? (
                            <div className="py-2">
                              <div
                                className={`font-display text-[11.5px] font-extrabold uppercase tracking-wider leading-tight ${holidayMeta.uiTitleTextClass}`}
                              >
                                {holidayMeta.badgeLabel}
                              </div>
                              {holiday.reason && (
                                <p className="mt-1 text-[11px] leading-snug text-slate-700 line-clamp-2">
                                  {holiday.reason}
                                </p>
                              )}
                            </div>
                          ) : !dayCost.hasAnyDish ? (
                            <p className="py-2 text-[11px] text-slate-400">
                              Sin platos asignados
                            </p>
                          ) : (
                            <div className="space-y-1 text-[11.5px] leading-snug">
                              <div className="flex gap-1.5 text-slate-800">
                                <span className="font-mono text-[10px] font-semibold text-slate-400 shrink-0 pt-0.5">
                                  1.º
                                </span>
                                <span
                                  className={`truncate ${
                                    !p && incompleteInfo
                                      ? 'font-semibold text-amber-800'
                                      : ''
                                  }`}
                                  title={p?.name ?? 'Plato pendiente'}
                                >
                                  {p?.name ?? (incompleteInfo ? 'Pendiente' : '—')}
                                </span>
                              </div>
                              <div className="flex gap-1.5 text-slate-800">
                                <span className="font-mono text-[10px] font-semibold text-slate-400 shrink-0 pt-0.5">
                                  2.º
                                </span>
                                <span
                                  className={`truncate ${
                                    !s && incompleteInfo
                                      ? 'font-semibold text-amber-800'
                                      : ''
                                  }`}
                                  title={secondWithSideLabel || 'Plato pendiente'}
                                >
                                  {secondWithSideLabel || (incompleteInfo ? 'Pendiente' : '—')}
                                </span>
                              </div>
                              <div className="flex gap-1.5 text-slate-600">
                                <span className="font-mono text-[10px] font-semibold text-slate-400 shrink-0 pt-0.5">
                                  P.
                                </span>
                                <span
                                  className={`truncate ${
                                    !d && incompleteInfo
                                      ? 'font-semibold text-amber-800'
                                      : ''
                                  }`}
                                  title={d?.name ?? 'Plato pendiente'}
                                >
                                  {d?.name ?? (incompleteInfo ? 'Pendiente' : '—')}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

                        {!isOutsideMonth && !holiday && incompleteInfo && (
                          <div
                            data-testid={`month-day-incomplete-${dayInfo.dateKey}`}
                            className="mt-2 truncate rounded bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-900"
                            title={`Plato pendiente: falta ${incompleteInfo.missingCourses.join(', ')}`}
                          >
                            Falta {incompleteInfo.missingCourses.join(', ')}
                          </div>
                        )}

                        {!isOutsideMonth &&
                          !holiday &&
                          val.plannedDays > 0 &&
                          dayCost.hasAnyDish &&
                          issues.length > 0 && (
                            <div
                              className="mt-1.5 truncate text-[10.5px] font-medium text-red-700"
                              title={issues.join(' · ')}
                            >
                              {issues[0]}
                            </div>
                          )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {holidayOverlays}
        {importMenuModalOverlay}
      </div>
    );
  }

  // Vista Detallada: Planificador Semanal ampliado con gestión de festivos y validación en tiempo real
  return (
    <div className="space-y-6">
      {printHeader(`Menú semanal — ${activeWeekInfo.rangeLabel}`)}

      {/* Encabezado y botón de retorno a vista mensual */}
      <div className="no-print flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="max-w-2xl">
          <button
            type="button"
            onClick={() => {
              setCalendarMode('mensual');
              setFeedbackBanner(null);
            }}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-emerald-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Volver a vista mensual ({monthTitle})
          </button>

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
                Planificador semanal — {activeWeekInfo.rangeLabel}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {school.name} ·{' '}
                {activeValidation.holidayCount > 0
                  ? `Semana con ${activeValidation.schoolDaysCount} día${activeValidation.schoolDaysCount === 1 ? '' : 's'} lectivo${activeValidation.schoolDaysCount === 1 ? '' : 's'} (${activeValidation.holidayCount} festivo${activeValidation.holidayCount === 1 ? '' : 's'}).`
                  : 'Edición detallada de platos con validación normativa y control de costes en tiempo real.'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="open-weekly-export-modal-btn"
            onClick={() => setIsExportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#163a5c] whitespace-nowrap shrink-0"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            Exportar / Enviar Menú
          </button>
          <button
            type="button"
            data-testid="planner-weekly-import-menu-btn"
            onClick={() => setIsImportMenuModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-50 whitespace-nowrap shrink-0"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            Importar menú
          </button>
          <button
            type="button"
            onClick={handlePrintMenus}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Imprimir menú
          </button>
          <button
            type="button"
            onClick={() => handleGenerateClick(activeWeekInfo)}
            disabled={activeValidation.schoolDaysCount === 0}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Generar combinación viable automática
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div
          data-testid="planner-feedback-banner"
          className="no-print flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900"
        >
          <span>{feedbackBanner}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-emerald-800 hover:underline"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Selector rápido entre semanas reales del mes + vaciar */}
      <div className="no-print flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Seleccionar semana del mes"
        >
          {monthWeeks.map((weekInfo, idx) => {
            const val = weekValidations[idx];
            const active = weekInfo.mondayKey === activeWeekInfo.mondayKey;
            const statusLabel =
              val.schoolDaysCount === 0
                ? 'Festivo'
                : val.plannedDays === 0
                  ? 'Vacía'
                  : val.isFullyCompliant
                    ? 'Cumple'
                    : val.failedCount > 0 && val.incompleteDays.length > 0
                      ? `${val.failedCount + val.incompleteDays.length} avisos`
                      : val.incompleteDays.length > 0
                        ? `${val.incompleteDays.length} pendiente${val.incompleteDays.length === 1 ? '' : 's'}`
                        : `${val.failedCount} aviso${val.failedCount === 1 ? '' : 's'}`;

            return (
              <button
                key={weekInfo.mondayKey}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onSelectMondayKey(weekInfo.mondayKey);
                  setFeedbackBanner(null);
                }}
                className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-emerald-800 bg-emerald-950/6 text-emerald-950 font-semibold'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span>{weekInfo.rangeLabel}</span>
                <span
                  className={`text-[11px] ${
                    val.schoolDaysCount === 0
                      ? 'text-amber-700'
                      : val.plannedDays === 0
                        ? 'text-slate-400'
                        : val.isFullyCompliant
                          ? 'text-emerald-700'
                          : 'text-red-700'
                  }`}
                >
                  {statusLabel}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            onClearWeek(activeWeekInfo);
            setFeedbackBanner(null);
          }}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
        >
          <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
          Vaciar semana
        </button>
      </div>

      {/* Calendario Semanal (izquierda) + Panel Validador en Tiempo Real (derecha) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <div className="xl:col-span-8 space-y-3">
          {activeWeekInfo.days.map((dayInfo) => {
            const holiday = holidaysByDate[dayInfo.dateKey];
            const holidayMeta = holiday ? getHolidayDisplayMeta(holiday) : null;
            const dayMenu = activeWeekMenu.days[dayInfo.dayOfWeek];
            const dayCost = calculateDayMenuCost(
              dayMenu,
              recipesMap,
              ingredientsMap,
              diners
            );

            const primero = dayMenu.primeroId
              ? recipesMap.get(dayMenu.primeroId)
              : undefined;
            const segundo = dayMenu.segundoId
              ? recipesMap.get(dayMenu.segundoId)
              : undefined;
            const guarnicion = dayMenu.guarnicionId
              ? recipesMap.get(dayMenu.guarnicionId)
              : undefined;
            const postre = dayMenu.postreId
              ? recipesMap.get(dayMenu.postreId)
              : undefined;

            const dayAllergens = Array.from(
              new Set([
                ...(primero ? getRecipeAllergens(primero, ingredientsMap) : []),
                ...(segundo ? getRecipeAllergens(segundo, ingredientsMap) : []),
                ...(guarnicion
                  ? getRecipeAllergens(guarnicion, ingredientsMap)
                  : []),
                ...(postre ? getRecipeAllergens(postre, ingredientsMap) : []),
              ])
            );

            const dayIssues = dayCost.hasAnyDish
              ? (activeFailingDayReasons.get(dayInfo.dayOfWeek) ?? [])
              : [];
            const dayIncomplete = activeValidation.incompleteDays.find(
              (item) => item.day === dayInfo.dayOfWeek
            );
            const visibleDayIssues = dayIssues.slice(0, 2);
            const extraDayIssuesCount = Math.max(0, dayIssues.length - 2);

            return (
              <section
                key={dayInfo.dateKey}
                data-date={dayInfo.dateKey}
                data-holiday={holiday ? holiday.type : undefined}
                data-holiday-source={holiday?.source}
                aria-label={`Menú del ${dayInfo.fullDateLabel}`}
                onContextMenu={(e) =>
                  handleDayContextMenu(e, dayInfo, dayCost.hasAnyDish)
                }
                className={`rounded-lg border p-4 transition-colors print-break-inside-avoid ${
                  holidayMeta
                    ? holidayMeta.uiCardClass
                    : dayIssues.length > 0
                      ? 'border-red-300 bg-white'
                      : dayIncomplete
                        ? 'border-amber-400 bg-amber-50/15'
                        : dayInfo.isToday
                          ? 'border-emerald-600 bg-white ring-1 ring-emerald-600/20'
                          : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3 mb-3">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      {dayInfo.fullDateLabel}
                    </h2>
                    {dayInfo.isToday && (
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                        · Hoy
                      </span>
                    )}
                    {!dayInfo.inTargetMonth && (
                      <span className="text-[11px] text-slate-400">
                        · Mes adyacente
                      </span>
                    )}
                    {!holiday && dayIncomplete && (
                      <span
                        data-testid={`day-incomplete-alert-${dayInfo.dateKey}`}
                        className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900"
                      >
                        <AlertCircle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                        Plato pendiente: falta {dayIncomplete.missingCourses.join(', ')}
                      </span>
                    )}
                    {!holiday && dayIssues.length > 0 && (
                      <span
                        title={dayIssues.join(' · ')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-700"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Revisar: {visibleDayIssues.join(' · ')}
                          {extraDayIssuesCount > 0 ? ` (+${extraDayIssuesCount} más)` : ''}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    {!holiday && (
                      <span className="text-slate-500">
                        {dayCost.hasAnyDish ? (
                          <span className="font-mono font-semibold tabular-nums text-slate-900">
                            {formatEuro(dayCost.average)} / menú medio
                          </span>
                        ) : (
                          'Sin platos asignados'
                        )}
                      </span>
                    )}

                    {holiday ? (
                      <button
                        type="button"
                        data-testid={`convert-working-day-${dayInfo.dateKey}`}
                        onClick={() => handleRemoveHolidayAction(dayInfo)}
                        className="no-print inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-50 whitespace-nowrap"
                      >
                        <Undo2 className="h-3 w-3" aria-hidden="true" />
                        Convertir en día lectivo
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          requestMarkHoliday(
                            dayInfo,
                            'festivo',
                            dayCost.hasAnyDish,
                            true
                          )
                        }
                        className="no-print inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900 whitespace-nowrap"
                      >
                        <CalendarOff className="h-3 w-3" aria-hidden="true" />
                        Marcar día como Festivo / No lectivo
                      </button>
                    )}
                  </div>
                </div>

                {holiday && holidayMeta ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div
                        className={`font-display text-sm font-extrabold uppercase tracking-wider ${holidayMeta.uiTitleTextClass}`}
                      >
                        {holidayMeta.badgeLabel}
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-slate-700">
                        {holiday.reason
                          ? holiday.reason
                          : 'Día sin servicio de comedor. Excluido automáticamente de pedidos y del cómputo de días lectivos.'}
                      </p>
                      {holidayMeta.isAutomatic && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Calendario Escolar Nacional de España · Excluido de pedidos y valoración normativa.
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        requestMarkHoliday(dayInfo, holiday.type, false, true)
                      }
                      className="no-print self-start sm:self-auto rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Editar tipo o motivo
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <label
                          htmlFor={`${dayInfo.dateKey}-primero`}
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Primer plato
                        </label>
                        <select
                          id={`${dayInfo.dateKey}-primero`}
                          value={dayMenu.primeroId ?? ''}
                          onChange={(e) =>
                            onUpdateDateSlot(
                              dayInfo.dateKey,
                              'primeroId',
                              e.target.value || null,
                              dayInfo.fullDateLabel
                            )
                          }
                          className={`w-full rounded-md border px-2.5 py-2 text-xs focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15 ${
                            dayIncomplete && !dayMenu.primeroId
                              ? 'border-amber-400 bg-amber-50/50 text-amber-950 font-medium'
                              : 'border-slate-300 bg-white text-slate-900'
                          }`}
                        >
                          <option value="">— Seleccionar primero —</option>
                          {primeros.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        {primero && (
                          <p className="mt-1 text-[11px] text-slate-500 truncate">
                            {primero.mainGroup} · {primero.technique}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`${dayInfo.dateKey}-segundo`}
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Segundo plato
                        </label>
                        <select
                          id={`${dayInfo.dateKey}-segundo`}
                          value={dayMenu.segundoId ?? ''}
                          onChange={(e) =>
                            onUpdateDateSlot(
                              dayInfo.dateKey,
                              'segundoId',
                              e.target.value || null,
                              dayInfo.fullDateLabel
                            )
                          }
                          className={`w-full rounded-md border px-2.5 py-2 text-xs focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15 ${
                            dayIncomplete && !dayMenu.segundoId
                              ? 'border-amber-400 bg-amber-50/50 text-amber-950 font-medium'
                              : 'border-slate-300 bg-white text-slate-900'
                          }`}
                        >
                          <option value="">— Seleccionar segundo —</option>
                          {segundos.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        {segundo && (
                          <p className="mt-1 text-[11px] text-slate-500 truncate">
                            {segundo.mainGroup} · {segundo.technique}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`${dayInfo.dateKey}-guarnicion`}
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Guarnición
                        </label>
                        <select
                          id={`${dayInfo.dateKey}-guarnicion`}
                          data-testid={`slot-guarnicion-${dayInfo.dateKey}`}
                          value={dayMenu.guarnicionId ?? ''}
                          onChange={(e) =>
                            onUpdateDateSlot(
                              dayInfo.dateKey,
                              'guarnicionId',
                              e.target.value || null,
                              dayInfo.fullDateLabel
                            )
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                        >
                          <option value="">Sin guarnición</option>
                          {guarniciones.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        {guarnicion && (
                          <p className="mt-1 text-[11px] text-teal-800 truncate">
                            {guarnicion.mainGroup} · {guarnicion.technique}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`${dayInfo.dateKey}-postre`}
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Postre
                        </label>
                        <select
                          id={`${dayInfo.dateKey}-postre`}
                          value={dayMenu.postreId ?? ''}
                          onChange={(e) =>
                            onUpdateDateSlot(
                              dayInfo.dateKey,
                              'postreId',
                              e.target.value || null,
                              dayInfo.fullDateLabel
                            )
                          }
                          className={`w-full rounded-md border px-2.5 py-2 text-xs focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15 ${
                            dayIncomplete && !dayMenu.postreId
                              ? 'border-amber-400 bg-amber-50/50 text-amber-950 font-medium'
                              : 'border-slate-300 bg-white text-slate-900'
                          }`}
                        >
                          <option value="">— Seleccionar postre —</option>
                          {postres.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        {postre && (
                          <p className="mt-1 text-[11px] text-slate-500 truncate">
                            {postre.mainGroup} · {postre.technique}
                          </p>
                        )}
                      </div>
                    </div>

                    {dayCost.hasAnyDish && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                        <div>
                          Alérgenos:{' '}
                          {dayAllergens.length === 0 ? (
                            <span className="text-slate-600">
                              Sin alérgenos declarables
                            </span>
                          ) : (
                            <span className="font-medium text-amber-900">
                              {dayAllergens
                                .map((a) => allergenShortMap.get(a) ?? a)
                                .join(', ')}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </section>
            );
          })}
        </div>

        {/* Panel lateral derecho: Validador en Tiempo Real */}
        <aside
          aria-label="Panel de validación normativa en tiempo real"
          className="no-print xl:col-span-4 rounded-lg border border-slate-200 bg-white overflow-hidden xl:sticky xl:top-6"
        >
          <div className="border-b border-slate-200 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-slate-900 whitespace-nowrap">
                Validación en tiempo real
              </h2>
              <span
                data-testid="week-compliance-status"
                className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
                  activeValidation.isFullyCompliant
                    ? 'text-emerald-700'
                    : 'text-red-700'
                }`}
              >
                {activeValidation.isFullyCompliant ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Cumple normativa
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {activeValidation.failedCount > 0 &&
                    activeValidation.incompleteDays.length > 0
                      ? `${activeValidation.failedCount} incumpl. · ${activeValidation.incompleteDays.length} pendiente${activeValidation.incompleteDays.length === 1 ? '' : 's'}`
                      : activeValidation.incompleteDays.length > 0
                        ? `${activeValidation.incompleteDays.length} día${activeValidation.incompleteDays.length === 1 ? '' : 's'} con plato pendiente`
                        : `${activeValidation.failedCount} incumplimiento${activeValidation.failedCount === 1 ? '' : 's'}`}
                  </>
                )}
              </span>
            </div>

            {activeNormativeProfileId === 'ecocomedores_canarias' && (
              <div
                data-testid="planner-active-profile-meta"
                className="mt-2 text-[11px] font-medium text-emerald-900"
              >
                {ECOCOMEDORES_CANARIAS_PROFILE.shortName} ·{' '}
                {activeSeasonalWheelCfg.label} ({activeSeasonalWheelCfg.cycleWeeks}{' '}
                sem)
              </div>
            )}

            {activeValidation.incompleteDays.length > 0 && (
              <div
                data-testid="validator-incomplete-days-alert"
                role="alert"
                className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950"
              >
                <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                  Menú incompleto — plato pendiente
                </div>
                <ul className="mt-1 space-y-0.5 text-[11.5px] text-amber-900">
                  {activeValidation.incompleteDays.map((item) => {
                    const dayObj = DAYS_OF_WEEK.find((d) => d.id === item.day);
                    return (
                      <li key={item.day}>
                        <strong>{dayObj?.label ?? item.day}:</strong> falta{' '}
                        {item.missingCourses.join(', ')}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {activeValidation.holidayCount > 0 && (
              <div
                data-testid="validator-school-days-banner"
                className="mt-3 rounded-md border border-sky-200 bg-sky-50/80 px-3 py-2 text-xs text-sky-950"
              >
                Semana con{' '}
                <strong>
                  {activeValidation.schoolDaysCount} día
                  {activeValidation.schoolDaysCount === 1 ? '' : 's'} lectivo
                  {activeValidation.schoolDaysCount === 1 ? '' : 's'}
                </strong>{' '}
                ({activeValidation.holidayCount} no lectivo
                {activeValidation.holidayCount === 1 ? '' : 's'} excluido
                {activeValidation.holidayCount === 1 ? '' : 's'}).
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
              <div>
                <div className="text-[11px] text-slate-500">
                  Coste medio diario
                </div>
                <div
                  data-testid="week-average-cost"
                  className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900"
                >
                  {formatEuro(activeValidation.dailyAverageCost)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">
                  Reglas cumplidas
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900">
                  {activeValidation.passedCount} /{' '}
                  {activeValidation.passedCount + activeValidation.failedCount}
                </div>
              </div>
            </div>

            {/* Resumen visual de producto Local (Km 0) y Ecológico en la semana */}
            {(() => {
              const localTargetRule = rules.find(
                (r) =>
                  r.enabled &&
                  r.kind === 'sourcing_percentage' &&
                  (r.sourcingMetric ?? 'local') === 'local'
              );
              const organicTargetRule = rules.find(
                (r) =>
                  r.enabled &&
                  r.kind === 'sourcing_percentage' &&
                  r.sourcingMetric === 'organic'
              );
              const localPct = activeValidation.sourcingStats.localPercent;
              const organicPct = activeValidation.sourcingStats.organicPercent;
              const localTarget = localTargetRule?.minPercent;
              const organicTarget = organicTargetRule?.minPercent;

              return (
                <div
                  data-testid="validator-sourcing-summary"
                  className="mt-4 space-y-2.5 border-t border-slate-100 pt-4"
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Origen y sostenibilidad (semana)
                  </div>

                  {/* Barra Local / Km 0 */}
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        <MapPin className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                        Local / Km 0
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900">
                        {formatNumber(localPct, 1)}%
                        {localTarget !== undefined && (
                          <span className="font-normal text-slate-400">
                            {' '}
                            / obj. {localTarget}%
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="relative mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${
                          localTarget !== undefined &&
                          activeValidation.plannedDays > 0 &&
                          localPct + 0.05 < localTarget
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, localPct))}%` }}
                      />
                      {localTarget !== undefined && (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70"
                          style={{ left: `${Math.min(100, Math.max(0, localTarget))}%` }}
                          title={`Objetivo mínimo: ${localTarget}%`}
                        />
                      )}
                    </div>
                  </div>

                  {/* Barra Producto Ecológico */}
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        <Leaf className="h-3 w-3 text-teal-700" aria-hidden="true" />
                        Ecológico
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900">
                        {formatNumber(organicPct, 1)}%
                        {organicTarget !== undefined && (
                          <span className="font-normal text-slate-400">
                            {' '}
                            / obj. {organicTarget}%
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="relative mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${
                          organicTarget !== undefined &&
                          activeValidation.plannedDays > 0 &&
                          organicPct + 0.05 < organicTarget
                            ? 'bg-amber-500'
                            : 'bg-teal-600'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, organicPct))}%` }}
                      />
                      {organicTarget !== undefined && (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70"
                          style={{ left: `${Math.min(100, Math.max(0, organicTarget))}%` }}
                          title={`Objetivo mínimo: ${organicTarget}%`}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          <ul className="divide-y divide-slate-100">
            {sortedActiveEvaluations.map((ev) => {
              const isPass = ev.status === 'pass';
              const isDisabled = ev.status === 'disabled';

              return (
                <li
                  key={ev.rule.id}
                  data-testid={`rule-eval-${ev.rule.id}`}
                  data-status={ev.status}
                  className="p-4"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        {ev.rule.name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                        <span className="whitespace-nowrap">
                          Actual: {ev.actualLabel}
                        </span>
                        <span className="whitespace-nowrap text-slate-400">
                          Objetivo: {ev.targetLabel}
                        </span>
                      </div>
                    </div>

                    {!isDisabled ? (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${
                          isPass ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {isPass ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Cumple
                          </>
                        ) : (
                          <>
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Incumple
                          </>
                        )}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Inactiva</span>
                    )}
                  </div>

                  {!isDisabled &&
                    ev.progressPercent !== undefined &&
                    ev.targetPercent !== undefined && (
                      <div className="mt-2">
                        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              isPass ? 'bg-emerald-600' : 'bg-red-500'
                            }`}
                            style={{
                              width: `${Math.min(100, Math.max(0, ev.progressPercent))}%`,
                            }}
                          />
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-slate-900/75"
                            style={{
                              left: `${Math.min(100, Math.max(0, ev.targetPercent))}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                  {!isDisabled && (
                    <p
                      className={`mt-1.5 text-xs leading-relaxed ${
                        isPass ? 'text-slate-500' : 'text-red-800 font-medium'
                      }`}
                    >
                      {ev.message}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </aside>
      </div>

      {holidayOverlays}
      {importMenuModalOverlay}

      {isExportModalOpen && activeWeekInfo && activeWeekMenu && (
        <WeeklyMenuExportModal
          school={school}
          weekInfo={activeWeekInfo}
          weekMenu={activeWeekMenu}
          holidaysByDate={holidaysByDate}
          recipesMap={recipesMap}
          ingredientsMap={ingredientsMap}
          onClose={() => setIsExportModalOpen(false)}
          onGoToSchoolsTemplate={() => {
            setIsExportModalOpen(false);
            onGoToSchoolsTemplate();
          }}
          onSaveSchoolRecipients={onSaveSchoolRecipients}
          onLogMenuExport={onLogMenuExport}
        />
      )}
    </div>
  );
}
