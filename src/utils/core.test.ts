import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';
import { createGeminiHandler } from '../../api/gemini.js';
import { createSendEmailHandler } from '../../api/send-email.js';
import {
  GEMINI_PROXY_ENDPOINT,
  analyzeDeliveryNoteImage,
  analyzeMenuBaseTemplate,
  analyzeNormativeDocument,
  analyzeTemplateDocument,
  extractDocxStructureTextFromBase64,
  extractSchoolMenuFromDocument,
  generateRecipeSheet,
  generateSeasonalMenuIllustration,
  setGeminiServiceTestOverrides,
} from '../services/geminiService';
import {
  buildMailtoUrl,
  parseEmailRecipients,
  sendWeeklyMenuEmail,
  setEmailServiceTestOverrides,
} from '../services/emailService';
import {
  deleteNovedad,
  loadLocalNovedades,
  loadNovedades,
  publishNovedad,
  setSupabaseNovedadesClientForTests,
} from '../services/novedadesService';
import {
  NOVEDAD_BANNER_DURATION_MS,
  dismissNovedadId,
  formatNovedadBannerStatus,
  getActiveBannerNovedad,
  isNovedadWithinBannerWindow,
  loadDismissedNovedadIds,
  sortNovedadesDesc,
} from './novedadesUtils';
import {
  DEFAULT_MENU_TEMPLATE_HTML,
  MENU_FORMAT_OPTIONS,
  buildWeeklyMenuPlainTextSummary,
  formatSpanishWeekDateRange,
  renderWeeklyMenuHtml,
  sanitizeMenuTemplateHtml,
} from './menuTemplate';
import {
  ALLERGEN_ICON_LIST,
  ALLERGEN_ICON_MAP,
  renderAllergenIconSvg,
  renderDishAllergenIconsHtml,
  renderHeaderAllergenLegendHtml,
} from './allergenIcons';
import {
  buildMiniCalendarHtml,
  buildSeasonalFoodBannerSvg,
  detectSeasonFromMonth,
  formatShortSpanishWeekDateRange,
  getPrimaryMonthOfWeek,
  sanitizeAiFoodBannerSvg,
} from './menuVisuals';
import {
  DEFAULT_SCHOOL_ID,
  DEFAULT_SCHOOL_NAME,
  INITIAL_INGREDIENTS,
  INITIAL_RECIPES,
  INITIAL_RULES,
  INITIAL_WEEKS,
  createInitialState,
} from '../data/seedData';
import { appendAuditLog, buildRecipeAuditPayload, createAuditEntry } from './audit';
import {
  buildArchivedDeliveryNote,
  computeDeliveryNoteTotals,
  filterDeliveryNotesBySchool,
  loadDeliveryNotesArchive,
  persistDeliveryNotesArchive,
  sortDeliveryNotes,
  syncDeliveryNoteItemsToIngredients,
} from './deliveryNotesArchive';
import {
  buildSupplierOrderDocxBytes,
  buildSupplierOrderDocxFilename,
} from './supplierOrderDocx';
import {
  DISH_DATABASE_PACKS,
  ECOCOMEDORES_LINKS,
  OFFICIAL_NORMATIVE_LINKS,
} from '../data/resourcesData';
import {
  getPackImportStatus,
  importDishPackIntoCatalog,
} from './recipePackImport';
import {
  cleanBase64Payload,
  formatGeminiTechnicalError,
  parseGeminiJsonResponse,
} from './geminiJsonUtils';
import {
  buildWeekMenuFromDateMap,
  formatDateKey,
  formatMonthYearTitle,
  getMondayOfWeek,
  getMonthSchoolWeeks,
} from './calendarDates';
import {
  computeEasterSunday,
  createDefaultSchoolCalendarConfig,
  generateSpanishSchoolCalendarForYear,
  getHolidayDisplayMeta,
  resolveSchoolHolidayForDate,
  resolveSchoolHolidaysForYears,
} from './spanishSchoolCalendar';
import {
  calculateDayMenuCost,
  calculateGrossGrams,
  calculateMonthSourcingStats,
  calculateNetRealPrice,
  calculateProcurementExplosion,
  calculateRecipeCostByAge,
  calculateUnifiedPortionGrams,
  calculateUnifiedRecipeBreakdown,
  calculateWeekSourcingStats,
  getRecipeAllergens,
} from './calculations';
import {
  buildDeliveryNoteCsv,
  suggestIngredientMatch,
} from './deliveryNoteUtils';
import {
  matchDraftRulesWithExisting,
  mergeApprovedNormativeRules,
} from './normativeAnalysis';
import {
  buildRecipeImportCommit,
  computeDraftUnifiedStats,
  computeUnifiedPortionGrams,
  inferProductType,
  matchGeneratedIngredient,
  parseDishNamesInput,
  splitImportedDishEntries,
} from './recipeImportUtils';
import {
  classifySideDishKind,
  formatSecondWithSideDish,
  isSideDishName,
  isVegetableOrSaladSideDish,
  splitMainAndSideDish,
} from './sideDishUtils';
import {
  deleteRecipeFromAppState,
  removeRecipeFromMenusByDate,
} from './recipeDeletion';
import {
  ECOCOMEDORES_CANARIAS_PROFILE,
  SEASONAL_WHEELS,
  createEcocomedoresCanariasRules,
  getSeasonalWheelCycleWeeks,
  inferNormativeProfileIdFromRules,
} from '../data/ecocomedoresProfile';
import {
  analyzeRecentMenuHistory,
  classifyRecipeCarbBase,
  classifyRecipeProteinFamily,
  generateViableWeekMenu,
  isProcessedMeatRecipe,
  recipeHasNonStarchyVegetables,
  validateWeekMenu,
} from './ruleEngine';
import {
  createEmptyUserState,
  getUserDatabaseKey,
  isWorkspaceEmpty,
  loadUserAppState,
  migrateLegacyState,
  saveUserAppState,
} from './storage';
import {
  LOCAL_SEED_ADMIN_EMAIL,
  LOCAL_SEED_TINCER_EMAIL,
  SupabaseAuthLike,
  authService,
  formatUserAuditLabel,
  isUserAccountDeactivated,
  resolveLoginIdentifierToEmail,
  resolveUserRole,
  setAdminEmailForTests,
  setLocalAuthStorageForTests,
  setSupabaseAuthClientForTests,
  translateSupabaseAuthError,
} from '../services/authService';
import {
  calculateEmployeeAttendance,
  countIncidentWorkingDays,
  formatLongSpanishDate,
  getElapsedSchoolYearWorkingDays,
  isSafeAttachmentDataUrl,
  normalizeEmployeesList,
} from './employeeUtils';
import {
  SupabaseUserDataClientLike,
  buildUserDataUpsertPayload,
  createDebouncedCloudSaver,
  extractCloudRowEmail,
  extractCloudRowSchoolMeta,
  extractCloudRowSchoolNames,
  fetchAllCloudUserDataRows,
  isCloudDataPopulated,
  isOwnCloudDirectoryRow,
  loadCloudUserAppState,
  resolveUserDataEmail,
  resolveUserDataSchoolNames,
  saveCloudUserAppState,
  setSupabaseDbClientForTests,
} from '../services/cloudStorageService';
import {
  isSupabaseConfigured,
  resolveSupabaseEnvConfig,
  setSupabaseEnvOverrideForTests,
} from '../services/supabaseClient';
import {
  SupabaseAppConfigClientLike,
  collectGlobalAuditEntries,
  createDefaultGlobalConfig,
  exportGlobalConfigJson,
  filterGlobalAuditEntries,
  loadGlobalConfig,
  loadTargetUserWorkspaceLocal,
  mergeStateWithStoredOwnerEmployees,
  normalizeGlobalConfig,
  parseAndValidateGlobalConfigImport,
  sanitizeHexColor,
  saveGlobalConfig,
  saveTargetUserWorkspace,
  setSupabaseAppConfigClientForTests,
  syncUserIntoGlobalConfig,
} from '../services/globalConfigService';
import { createAdminAuthController } from '../server/adminAuth';
import {
  EMPLEADOS_SELECT_COLUMNS,
  EMPLEADOS_TABLE,
  SupabaseEmpleadoRow,
  SupabaseEmpleadosClientLike,
  deleteEmployeeRecord,
  deleteSchoolEmployeesRecords,
  generateEmployeeId,
  getLocalEmployeesBackupKey,
  loadEmployeesBySchool,
  loadLocalEmployeesBackup,
  mapEmployeeToSupabaseRow,
  mapSupabaseRowToEmployee,
  setSupabaseEmployeesClientForTests,
  upsertEmployeeRecord,
} from '../services/employeesService';
import {
  RGPD_EMPLOYEES_BLOCKED_MESSAGE,
  canAccessModule,
  isForeignSupportSession,
  mergeProtectedOwnerEmployees,
  sanitizeGlobalConfigForExport,
  stripEmployeesForRemoteSupport,
  stripEmployeesFromPersistedAppState,
} from './rgpdPrivacy';
import {
  DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML,
  buildWordDocumentHtml,
  formatKitchenWeight,
  getSchoolTotalDiners,
  isLegacyStandardTechnicalSheetHtml,
  renderTechnicalSheetHtml,
  resolveEffectiveTechnicalSheetHtml,
  sanitizeTemplateHtml,
} from './technicalSheetTemplate';
import {
  buildTechnicalSheetDocxBytes,
  rasterizeLogoToPngBytes,
} from './technicalSheetDocx';
import {
  A4_PORTRAIT_MARGIN_MM,
  A4_PORTRAIT_PRINT_HEIGHT_MM,
  A4_PORTRAIT_PRINT_WIDTH_MM,
  buildA4PortraitPdfFromImageData,
  computeA4PortraitLayout,
} from './technicalSheetPdf';
import {
  ExtractedInitialMenuDocument,
  buildSchoolInitialMenuImportCommit,
  collectUniqueDishesToGenerate,
  getPreviousSchoolWeekDateKeys,
  resolveExtractedMenuDayDates,
} from './schoolInitialMenuImport';
import {
  AuthUser,
  DAYS_OF_WEEK,
  DayMenu,
  Recipe,
  RegulatoryRule,
  WeekMenu,
} from '../types';

const FIXED_DATE = new Date(2026, 10, 25); // Miércoles 25 de noviembre de 2026
const INITIAL_STATE = createInitialState(FIXED_DATE);
const DEFAULT_SCHOOL = INITIAL_STATE.schools[0];

test('calculateNetRealPrice applies waste percentage accurately', () => {
  assert.equal(Number(calculateNetRealPrice(2.4, 20).toFixed(2)), 3.0);
  assert.equal(calculateNetRealPrice(6.9, 0), 6.9);
});

test('calculateGrossGrams expands net weight by waste factor', () => {
  assert.equal(Number(calculateGrossGrams(800, 20).toFixed(2)), 1000);
});

test('recipe cost scales across age groups and aggregates allergens', () => {
  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const croquetas = INITIAL_RECIPES.find((r) => r.id === 'rec-croquetas-merluza');
  assert.ok(croquetas, 'Croquetas recipe exists in seed data');

  const costs = calculateRecipeCostByAge(croquetas, ingMap);
  assert.ok(costs.infantil > 0);
  assert.ok(costs.primaria1 > costs.infantil);
  assert.ok(costs.primaria2 > costs.primaria1);

  const allergens = getRecipeAllergens(croquetas, ingMap);
  assert.ok(allergens.includes('pescado'));
  assert.ok(allergens.includes('lacteos'));
  assert.ok(allergens.includes('gluten'));
  assert.ok(allergens.includes('huevos'));
});

test('calendarDates calculates Mon-Fri weeks, mid-week month starts, and Spanish labels', () => {
  assert.equal(formatMonthYearTitle(2026, 10), 'Noviembre 2026');
  assert.equal(formatMonthYearTitle(2026, 9), 'Octubre 2026');

  const novWeeks = getMonthSchoolWeeks(2026, 10, FIXED_DATE);
  assert.equal(novWeeks.length, 5);
  assert.equal(novWeeks[0].rangeLabel, 'Del 2 al 6 de noviembre');
  assert.equal(novWeeks[3].rangeLabel, 'Del 23 al 27 de noviembre');
  assert.equal(novWeeks[3].containsToday, true);
  assert.equal(novWeeks[3].days[2].dateKey, '2026-11-25');
  assert.equal(novWeeks[3].days[2].isToday, true);

  const octWeeks = getMonthSchoolWeeks(2026, 9, FIXED_DATE);
  assert.equal(octWeeks[0].rangeLabel, 'Del 28 de septiembre al 2 de octubre');
  assert.equal(octWeeks[0].days[0].inTargetMonth, false);
  assert.equal(octWeeks[0].days[3].inTargetMonth, true);
  assert.equal(octWeeks[0].days[3].shortDateLabel, 'Jueves 1 oct');
});

test('preloaded current-week menus in YYYY-MM-DD comply with all default regulatory rules', () => {
  const novWeeks = getMonthSchoolWeeks(2026, 10, FIXED_DATE);
  const currentWeekInfo = novWeeks.find((w) => w.containsToday)!;

  const weekMenu = buildWeekMenuFromDateMap(
    currentWeekInfo,
    DEFAULT_SCHOOL.menusByDate
  );

  const res = validateWeekMenu(
    weekMenu,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    INITIAL_RULES,
    DEFAULT_SCHOOL.diners
  );

  assert.equal(res.failedCount, 0);
  assert.equal(res.isFullyCompliant, true);
  assert.equal(res.schoolDaysCount, 5);
  assert.equal(res.holidayCount, 0);
  assert.ok(res.dailyAverageCost <= 2.5);
});

test('holidays are excluded from validator empty-day checks, average cost, and procurement explosion', () => {
  const novWeeks = getMonthSchoolWeeks(2026, 10, FIXED_DATE);
  const currentWeekInfo = novWeeks.find((w) => w.containsToday)!;

  // Marcar Miércoles 2026-11-25 como FESTIVO
  const holidaysByDate = {
    '2026-11-25': { type: 'festivo' as const, reason: 'Festivo local' },
  };

  const fullWeekMenu = buildWeekMenuFromDateMap(
    currentWeekInfo,
    DEFAULT_SCHOOL.menusByDate,
    0,
    {}
  );
  const holidayWeekMenu = buildWeekMenuFromDateMap(
    currentWeekInfo,
    DEFAULT_SCHOOL.menusByDate,
    0,
    holidaysByDate
  );

  const val = validateWeekMenu(
    holidayWeekMenu,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    INITIAL_RULES,
    DEFAULT_SCHOOL.diners
  );

  assert.equal(val.schoolDaysCount, 4);
  assert.equal(val.holidayCount, 1);
  assert.equal(val.plannedDays, 4);
  assert.equal(val.isFullyCompliant, true);
  assert.equal(val.failedCount, 0);

  // El pedido de la semana con 1 festivo debe ser estrictamente inferior al de 5 días
  const fullOrder = calculateProcurementExplosion(
    fullWeekMenu,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    DEFAULT_SCHOOL.diners
  );
  const holidayOrder = calculateProcurementExplosion(
    holidayWeekMenu,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    DEFAULT_SCHOOL.diners
  );

  assert.ok(holidayOrder.totalCost < fullOrder.totalCost);
  assert.ok(holidayOrder.totalGrossKg < fullOrder.totalGrossKg);
});

test('validator detects consecutive main nutritional group and frying excess', () => {
  const brokenWeek = structuredClone(INITIAL_WEEKS[0]);
  brokenWeek.days.martes.primeroId = 'rec-garbanzos';
  brokenWeek.days.lunes.segundoId = 'rec-croquetas-merluza';
  brokenWeek.days.miercoles.segundoId = 'rec-croquetas-merluza';

  const res = validateWeekMenu(
    brokenWeek,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    INITIAL_RULES,
    DEFAULT_SCHOOL.diners
  );

  const consec = res.evaluations.find((e) => e.rule.kind === 'no_consecutive_group');
  const frit = res.evaluations.find((e) => e.rule.kind === 'technique_frequency');

  assert.equal(consec?.status, 'fail');
  assert.ok(consec?.failingDays.includes('martes'));
  assert.equal(frit?.status, 'fail');
  assert.ok(frit?.failingDays.includes('lunes'));
  assert.ok(frit?.failingDays.includes('miercoles'));
});

test('generateViableWeekMenu respects holiday days and produces compliant menus', () => {
  const holidays = {
    miercoles: { type: 'festivo' as const, reason: 'Fiesta patronal' },
  };
  const generated = generateViableWeekMenu(
    0,
    'Del 9 al 13 de noviembre',
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    INITIAL_RULES,
    DEFAULT_SCHOOL.diners,
    2,
    holidays
  );
  assert.equal(generated.compliant, true);
  assert.equal(generated.week.days.miercoles.primeroId, null);
  assert.equal(generated.week.days.miercoles.segundoId, null);
  assert.equal(generated.week.days.miercoles.postreId, null);
  assert.ok(generated.week.days.lunes.primeroId);
});

test('deliveryNoteUtils matches supplier product names to database ingredients and builds CSV', () => {
  const chickenMatch = suggestIngredientMatch(
    'Pechuga pollo fresca caja 10kg',
    INITIAL_INGREDIENTS
  );
  assert.equal(chickenMatch.ingredientId, 'ing-pollo');
  assert.ok(chickenMatch.confidence >= 0.4);

  const oilMatch = suggestIngredientMatch(
    'Aceite oliva virgen extra garrafa',
    INITIAL_INGREDIENTS
  );
  assert.equal(oilMatch.ingredientId, 'ing-aove');

  const csv = buildDeliveryNoteCsv(DEFAULT_SCHOOL_NAME, {
    supplierName: 'Cárnicas Sierra Alta',
    documentDate: '2026-11-25',
    documentNumber: 'ALB-2026-009',
    items: [
      {
        id: '1',
        productName: 'Pechuga de pollo',
        quantity: 20,
        unit: 'kg',
        unitPrice: 6.85,
        totalAmount: 137.0,
      },
    ],
  });
  assert.ok(csv.includes('ALB-2026-009'));
  assert.ok(csv.includes('Pechuga de pollo'));
  assert.ok(csv.includes('137,00'));
});

test('audit log builds accurate recipe escandallo diffs with school attribution', () => {
  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const baseRecipe = INITIAL_RECIPES[0];
  const modified = structuredClone(baseRecipe);
  modified.ingredients[0].grams.primaria1 = 80;
  modified.technique = 'Horno';

  const payload = buildRecipeAuditPayload(baseRecipe, modified, ingMap);
  assert.equal(payload.action, 'update');
  assert.ok(payload.details.some((d) => d.includes('Técnica culinaria')));
  assert.ok(payload.details.some((d) => d.includes('Gramaje')));

  const entry = createAuditEntry({
    author: 'Carlos Ruiz (Jefe de Cocina)',
    schoolId: DEFAULT_SCHOOL_ID,
    schoolName: DEFAULT_SCHOOL_NAME,
    scope: 'recipes',
    action: payload.action,
    entityName: modified.name,
    summary: payload.summary,
    details: payload.details,
  });

  const updatedLogs = appendAuditLog(DEFAULT_SCHOOL.auditLogs, entry);
  assert.equal(updatedLogs[0].author, 'Carlos Ruiz (Jefe de Cocina)');
  assert.equal(updatedLogs[0].schoolName, DEFAULT_SCHOOL_NAME);
});

test('migrateLegacyState preserves holidaysByDate and logoDataUrl and upgrades v1/v2 states', () => {
  const mondayKey = formatDateKey(getMondayOfWeek(FIXED_DATE));
  const legacyV2 = {
    version: 2,
    activeSchoolId: 'school-custom',
    currentUser: 'Ana López',
    sharedIngredients: INITIAL_INGREDIENTS,
    sharedRecipes: INITIAL_RECIPES,
    schools: [
      {
        id: 'school-custom',
        name: 'CEIP Cervantes',
        code: '28009999',
        city: 'Alcalá',
        logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        diners: { infantil: 40, primaria1: 60, primaria2: 50 },
        maxDailyBudget: 2.6,
        usesCustomCatalog: false,
        weeks: INITIAL_WEEKS,
        holidaysByDate: { '2026-11-25': { type: 'festivo', reason: 'Local' } },
        rules: INITIAL_RULES,
        auditLogs: [],
      },
    ],
  };

  const migrated = migrateLegacyState(legacyV2, FIXED_DATE);
  assert.equal(migrated.version, 3);
  assert.equal(migrated.schools[0].logoDataUrl, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(migrated.schools[0].holidaysByDate['2026-11-25']?.reason, 'Local');
  assert.equal(
    migrated.schools[0].menusByDate[mondayKey]?.primeroId,
    'rec-lentejas'
  );
  assert.ok(Array.isArray(migrated.schools[0].normativeDocuments));
});

test('calculateWeekSourcingStats & calculateMonthSourcingStats compute Km 0 and organic percentages and exclude holidays', () => {
  const fullStats = calculateWeekSourcingStats(
    INITIAL_WEEKS[0],
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    DEFAULT_SCHOOL.diners
  );

  assert.equal(fullStats.plannedDays, 5);
  assert.ok(fullStats.totalCost > 0);
  assert.ok(fullStats.localPercent > 0 && fullStats.localPercent <= 100);
  assert.ok(fullStats.organicPercent > 0 && fullStats.organicPercent <= 100);
  assert.ok(fullStats.localWeightPercent > 0);

  const holidayWeek = structuredClone(INITIAL_WEEKS[0]);
  holidayWeek.holidayDays = {
    viernes: { type: 'festivo', reason: 'Festivo autonómico' },
  };
  const holidayStats = calculateWeekSourcingStats(
    holidayWeek,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    DEFAULT_SCHOOL.diners
  );
  assert.equal(holidayStats.plannedDays, 4);
  assert.ok(holidayStats.totalCost < fullStats.totalCost);

  const monthStats = calculateMonthSourcingStats(
    [INITIAL_WEEKS[0], holidayWeek],
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    DEFAULT_SCHOOL.diners
  );
  assert.equal(monthStats.plannedDays, 9);
  assert.equal(
    Number(monthStats.totalCost.toFixed(2)),
    Number((fullStats.totalCost + holidayStats.totalCost).toFixed(2))
  );
});

test('validateWeekMenu evaluates sourcing_percentage and hygiene_guideline rules accurately', () => {
  const rulesWithEco = [
    ...INITIAL_RULES,
    {
      id: 'rule-doc-local',
      name: 'Compra local Ecocomedores (mín. 20%)',
      description: 'Al menos un 20% de compra local',
      enabled: true,
      period: 'semanal' as const,
      kind: 'sourcing_percentage' as const,
      sourcingMetric: 'local' as const,
      minPercent: 20,
    },
    {
      id: 'rule-doc-organic-strict',
      name: 'Compra ecológica estricta (mín. 95%)',
      description: 'Al menos un 95% de compra ecológica',
      enabled: true,
      period: 'semanal' as const,
      kind: 'sourcing_percentage' as const,
      sourcingMetric: 'organic' as const,
      minPercent: 95,
    },
    {
      id: 'rule-doc-appcc',
      name: 'Control de sal yodada',
      description: 'Limitar sal añadida',
      enabled: true,
      period: 'semanal' as const,
      kind: 'hygiene_guideline' as const,
      guidelineNotes: 'Usar exclusivamente sal yodada y mantener platos a >= 65 °C.',
    },
  ];

  const val = validateWeekMenu(
    INITIAL_WEEKS[0],
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    rulesWithEco,
    DEFAULT_SCHOOL.diners
  );

  const localEval = val.evaluations.find((e) => e.rule.id === 'rule-doc-local');
  const organicEval = val.evaluations.find(
    (e) => e.rule.id === 'rule-doc-organic-strict'
  );
  const hygieneEval = val.evaluations.find((e) => e.rule.id === 'rule-doc-appcc');

  assert.equal(localEval?.status, 'pass');
  assert.equal(localEval?.targetPercent, 20);
  assert.ok((localEval?.progressPercent ?? 0) >= 20);

  assert.equal(organicEval?.status, 'fail');
  assert.equal(organicEval?.targetPercent, 95);

  assert.equal(hygieneEval?.status, 'pass');
  assert.ok(hygieneEval?.message.includes('65 °C'));
});

test('matchDraftRulesWithExisting & mergeApprovedNormativeRules distinguish new vs updated rules cleanly', () => {
  const drafts = [
    {
      tempId: 'd-1',
      name: 'Legumbres reforzadas (Ecocomedores)',
      description: 'Aumentar legumbres a 2-3 veces por semana',
      period: 'semanal' as const,
      kind: 'group_frequency' as const,
      targetGroups: ['Legumbre' as const],
      min: 2,
      max: 3,
    },
    {
      tempId: 'd-2',
      name: 'Producto local / Km 0 mínimo 45%',
      description: 'Exigencia de proximidad Ecocomedores',
      period: 'mensual' as const,
      kind: 'sourcing_percentage' as const,
      sourcingMetric: 'local' as const,
      minPercent: 45,
    },
    {
      tempId: 'd-3',
      name: 'Regla descartada por usuario',
      description: 'No debería aplicarse si selected=false',
      period: 'semanal' as const,
      kind: 'sourcing_percentage' as const,
      sourcingMetric: 'organic' as const,
      minPercent: 30,
    },
  ];

  const reviewed = matchDraftRulesWithExisting(drafts, INITIAL_RULES);
  assert.equal(reviewed[0].matchType, 'update');
  assert.equal(reviewed[0].matchedRuleId, 'rule-legumbres');
  assert.equal(reviewed[1].matchType, 'new');
  assert.equal(reviewed[2].matchType, 'new');

  reviewed[2].selected = false;

  const merged = mergeApprovedNormativeRules(
    INITIAL_RULES,
    reviewed,
    'Programa Ecocomedores 2026'
  );

  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.nextRules.length, INITIAL_RULES.length + 1);

  const updatedLegume = merged.nextRules.find((r) => r.id === 'rule-legumbres');
  assert.equal(updatedLegume?.max, 3);
  assert.equal(updatedLegume?.sourceDocument, 'Programa Ecocomedores 2026');

  const addedLocal = merged.nextRules.find((r) => r.kind === 'sourcing_percentage');
  assert.ok(addedLocal);
  assert.equal(addedLocal?.minPercent, 45);
  assert.equal(addedLocal?.sourceDocument, 'Programa Ecocomedores 2026');
});

test('cleanBase64Payload strips data URL prefixes and whitespace for PDFs and images', () => {
  const pdfClean = cleanBase64Payload('data:application/pdf;base64,JVBERi0xLjQ=\n  Cg==');
  assert.equal(pdfClean.base64, 'JVBERi0xLjQ=Cg==');
  assert.equal(pdfClean.detectedMimeType, 'application/pdf');

  const pngClean = cleanBase64Payload('data:image/png;base64,iVBORw0KGgo=');
  assert.equal(pngClean.base64, 'iVBORw0KGgo=');
  assert.equal(pngClean.detectedMimeType, 'image/png');

  const rawClean = cleanBase64Payload('  YWJjZGVm  ');
  assert.equal(rawClean.base64, 'YWJjZGVm');
  assert.equal(rawClean.detectedMimeType, undefined);
});

test('parseGeminiJsonResponse handles raw JSON, markdown fences, and surrounding text', () => {
  const fenced = '```json\n{"programName":"Ecocomedores","rules":[]}\n```';
  const parsed1 = parseGeminiJsonResponse<{ programName: string }>(fenced);
  assert.equal(parsed1.programName, 'Ecocomedores');

  const wrapped = 'Aquí tienes el resultado:\n{"supplierName":"Frutas Sur","items":[]}\nGracias.';
  const parsed2 = parseGeminiJsonResponse<{ supplierName: string }>(wrapped);
  assert.equal(parsed2.supplierName, 'Frutas Sur');

  assert.throws(
    () => parseGeminiJsonResponse('no es json en absoluto'),
    /JSON_PARSE_ERROR/
  );
});

test('formatGeminiTechnicalError extracts HTTP status and API message for UI display', () => {
  const apiErr = new Error(
    '{"error":{"code":400,"message":"The document has no pages.","status":"INVALID_ARGUMENT"}}'
  );
  const formatted400 = formatGeminiTechnicalError(apiErr, {
    contextLabel: 'el análisis del documento normativo',
    model: 'gemini-4-hydrogen',
  });
  assert.equal(formatted400.httpStatus, 400);
  assert.ok(formatted400.technicalDetail.includes('HTTP 400'));
  assert.ok(formatted400.technicalDetail.includes('The document has no pages.'));
  assert.ok(formatted400.technicalDetail.includes('gemini-4-hydrogen'));

  const jsonErr = new Error('JSON_PARSE_ERROR: Unexpected token `');
  const formatted502 = formatGeminiTechnicalError(jsonErr, {
    contextLabel: 'el análisis del documento normativo',
  });
  assert.equal(formatted502.httpStatus, 502);
  assert.ok(formatted502.technicalDetail.includes('JSON_PARSE_ERROR'));
});

test('parseDishNamesInput cleans numbered lists, bullets, CSV rows, and duplicates', () => {
  const input = [
    'Nombre del plato',
    '1. Lentejas estofadas con verduras',
    '- Merluza al horno con patata panadera',
    'Arroz a la cubana;Primero;Cereal/Patata',
    'lentejas estofadas con verduras',
    'Pollo, patatas y zanahoria al horno',
  ].join('\n');

  const dishes = parseDishNamesInput(input);
  assert.deepEqual(dishes, [
    'Lentejas estofadas con verduras',
    'Merluza al horno con patata panadera',
    'Arroz a la cubana',
    'Pollo, patatas y zanahoria al horno',
  ]);
});

test('matchGeneratedIngredient & buildRecipeImportCommit reuse DB ingredients and deduplicate estimated new ones', () => {
  const matchedPollo = matchGeneratedIngredient(
    { name: 'Pechuga de pollo fresca' },
    INITIAL_INGREDIENTS
  );
  assert.equal(matchedPollo?.id, 'ing-pollo');

  const commit = buildRecipeImportCommit(
    [
      {
        tempId: 'd1',
        sourceDishName: 'Arroz a la cubana',
        name: 'Arroz a la cubana',
        course: 'Primero',
        mainGroup: 'Cereal/Patata',
        technique: 'Guiso',
        steps: '1. Cocer el arroz.\n2. Servir con tomate y plátano.',
        appccNotes: 'Cocción >= 75 °C.',
        selected: true,
        ingredients: [
          {
            name: 'Arroz redondo',
            grams: { infantil: 45, primaria1: 60, primaria2: 75 },
            estimatedPricePerUnit: 1.9,
            unit: 'kg',
            wastePercent: 0,
            nutritionalGroup: 'Cereal/Patata',
            season: 'Todo el año',
            allergens: [],
          },
          {
            name: 'Quinoa tricolor ecológica',
            grams: { infantil: 40, primaria1: 55, primaria2: 70 },
            estimatedPricePerUnit: 4.85,
            unit: 'kg',
            wastePercent: 0,
            nutritionalGroup: 'Cereal/Patata',
            season: 'Todo el año',
            allergens: [],
          },
        ],
      },
      {
        tempId: 'd2',
        sourceDishName: 'Ensalada templada de quinoa',
        name: 'Ensalada templada de quinoa',
        course: 'Primero',
        mainGroup: 'Cereal/Patata',
        technique: 'Crudo',
        steps: '1. Enjuagar y cocer la quinoa.\n2. Mezclar con hortalizas frescas.',
        appccNotes: 'Refrigeración <= 4 °C.',
        selected: true,
        ingredients: [
          {
            name: 'Quinoa tricolor ecológica',
            grams: { infantil: 35, primaria1: 50, primaria2: 65 },
            estimatedPricePerUnit: 4.9,
            unit: 'kg',
            wastePercent: 0,
            nutritionalGroup: 'Cereal/Patata',
            season: 'Todo el año',
            allergens: [],
          },
        ],
      },
    ],
    INITIAL_INGREDIENTS,
    1700000000000
  );

  assert.equal(commit.newRecipes.length, 2);
  // Quinoa tricolor ecológica debe crearse UNA sola vez y reutilizarse en la segunda receta
  assert.equal(commit.newIngredients.length, 1);
  assert.equal(commit.newIngredients[0].name, 'Quinoa tricolor ecológica');
  assert.equal(commit.newIngredients[0].isEstimatedPrice, true);
  assert.ok(commit.matchedIngredientCount >= 2);
  assert.equal(
    commit.newRecipes[0].ingredients[1].ingredientId,
    commit.newRecipes[1].ingredients[0].ingredientId
  );
});

test('sanitizeTemplateHtml strips dangerous scripts/handlers while preserving valid styling and placeholders', () => {
  const dirty = `<!DOCTYPE html><html><head><style>@import url("http://evil.test/x.css"); body { color: #0f172a; }</style><script>alert(1)</script></head><body onload="hack()"><h1 onclick="steal()">{{nombre_plato}}</h1><iframe src="https://evil.test"></iframe><a href="javascript:alert(2)">link</a><div>{{tabla_ingredientes}}</div></body></html>`;
  const clean = sanitizeTemplateHtml(dirty);

  assert.ok(!clean.toLowerCase().includes('<script'));
  assert.ok(!clean.toLowerCase().includes('<iframe'));
  assert.ok(!clean.toLowerCase().includes('onload='));
  assert.ok(!clean.toLowerCase().includes('onclick='));
  assert.ok(!clean.toLowerCase().includes('javascript:'));
  assert.ok(!clean.toLowerCase().includes('@import'));
  assert.ok(clean.includes('{{nombre_plato}}'));
  assert.ok(clean.includes('{{tabla_ingredientes}}'));
});

test('renderTechnicalSheetHtml interpolates all placeholders safely and buildWordDocumentHtml wraps for Word', () => {
  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const recipe = INITIAL_RECIPES[0];
  const customTemplate = `<!DOCTYPE html><html><head><style>h1{color:#064e3b;}</style></head><body><div class="logo">{{logo_colegio}}</div><h1>{{nombre_plato}}</h1><p>{{nombre_colegio}} · {{codigo_colegio}} · {{fecha_emision}}</p><p>{{tipo_plato}} · {{grupo_nutricional}} · {{tecnica_culinaria}}</p>{{tabla_ingredientes}}<p>{{gramajes}}</p>{{coste_racion}}<p>{{alergenos}}</p><p>{{elaboracion}}</p><p>{{appcc}}</p></body></html>`;

  const rendered = renderTechnicalSheetHtml({
    templateHtml: customTemplate,
    recipe,
    ingredientsMap: ingMap,
    school: DEFAULT_SCHOOL,
    referenceDate: FIXED_DATE,
  });

  assert.ok(rendered.includes(recipe.name));
  assert.ok(rendered.includes(DEFAULT_SCHOOL.name));
  assert.ok(rendered.includes('ceplus-ing-table'));
  // Los costes nunca se muestran en la ficha técnica de cocina (ni aunque la plantilla tenga {{coste_racion}})
  assert.ok(!rendered.includes('ceplus-cost-table'));
  assert.ok(!rendered.includes('{{coste_racion}}'));
  assert.ok(!rendered.includes('{{nombre_plato}}'));
  assert.ok(!rendered.includes('{{tabla_ingredientes}}'));

  const wordDoc = buildWordDocumentHtml(rendered, recipe.name);
  assert.ok(wordDoc.includes('urn:schemas-microsoft-com:office:word'));
  assert.ok(wordDoc.includes(recipe.name));
});

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

test('authService delegates signUp, verifyOtp(signup), signInWithPassword, password recovery, and signOut to Supabase Auth', async () => {
  const calls: Array<{ method: string; args: unknown }> = [];

  const mockSbUser = {
    id: 'uuid-user-001',
    email: 'maria@colegio.es',
    email_confirmed_at: '2026-12-01T12:00:00Z',
    created_at: '2026-12-01T11:55:00Z',
    user_metadata: {
      full_name: 'María Gómez',
      initial_school_name: 'CEIP Costa Verde',
    },
    identities: [{ id: 'id-1' }],
  } as unknown as import('@supabase/supabase-js').User;

  const mockAuth: SupabaseAuthLike = {
    async getSession() {
      return { data: { session: null }, error: null };
    },
    onAuthStateChange() {
      return { data: { subscription: { unsubscribe() {} } } };
    },
    async signUp(creds) {
      calls.push({ method: 'signUp', args: creds });
      return { data: { user: mockSbUser, session: null }, error: null };
    },
    async verifyOtp(params) {
      calls.push({ method: 'verifyOtp', args: params });
      if (params.token !== '654321') {
        return {
          data: { user: null, session: null },
          error: { message: 'Token has expired or is invalid' },
        };
      }
      return {
        data: { user: mockSbUser, session: null },
        error: null,
      };
    },
    async resend(params) {
      calls.push({ method: 'resend', args: params });
      return { error: null };
    },
    async signInWithPassword(creds) {
      calls.push({ method: 'signInWithPassword', args: creds });
      if (creds.password !== 'ClaveSegura2026!') {
        return {
          data: { user: null, session: null },
          error: { message: 'Invalid login credentials' },
        };
      }
      return {
        data: { user: mockSbUser, session: null },
        error: null,
      };
    },
    async resetPasswordForEmail(email) {
      calls.push({ method: 'resetPasswordForEmail', args: email });
      return { error: null };
    },
    async updateUser(attrs) {
      calls.push({ method: 'updateUser', args: attrs });
      return { data: { user: mockSbUser }, error: null };
    },
    async signOut() {
      calls.push({ method: 'signOut', args: null });
      return { error: null };
    },
  };

  setSupabaseAuthClientForTests(mockAuth);
  try {
    // 1. Registro (signUp)
    const reg = await authService.register({
      fullName: 'María Gómez',
      email: 'Maria@Colegio.es',
      password: 'ClaveSegura2026!',
      confirmPassword: 'ClaveSegura2026!',
      initialSchoolName: 'CEIP Costa Verde',
    });
    assert.equal(reg.ok, true);
    if (reg.ok) {
      assert.equal(reg.email, 'maria@colegio.es');
      assert.equal(reg.requiresVerification, true);
    }

    // 2. Verificación OTP (type: 'signup') - código erróneo y luego correcto
    const badOtp = await authService.verifyRegistrationCode('maria@colegio.es', '111111');
    assert.equal(badOtp.ok, false);

    const okOtp = await authService.verifyRegistrationCode('maria@colegio.es', '654321');
    assert.equal(okOtp.ok, true);
    if (okOtp.ok) {
      assert.equal(okOtp.user.id, 'uuid-user-001');
      assert.equal(okOtp.user.fullName, 'María Gómez');
      assert.equal(okOtp.user.initialSchoolName, 'CEIP Costa Verde');
      assert.equal(
        formatUserAuditLabel(okOtp.user),
        'María Gómez (maria@colegio.es)'
      );
    }

    // Verificar parámetros exactos de verifyOtp
    const otpCall = calls.find(
      (c) =>
        c.method === 'verifyOtp' &&
        (c.args as { token: string }).token === '654321'
    );
    assert.deepEqual(otpCall?.args, {
      email: 'maria@colegio.es',
      token: '654321',
      type: 'signup',
    });

    // 3. Inicio de sesión (signInWithPassword) y cierre (signOut)
    const badLogin = await authService.login({
      email: 'maria@colegio.es',
      password: 'wrong',
    });
    assert.equal(badLogin.ok, false);

    const goodLogin = await authService.login({
      email: 'maria@colegio.es',
      password: 'ClaveSegura2026!',
    });
    assert.equal(goodLogin.ok, true);

    await authService.logout();
    assert.ok(calls.some((c) => c.method === 'signOut'));

    // 4. Traducción de errores de API Key
    const apiErr = translateSupabaseAuthError('Invalid API key');
    assert.ok(apiErr.includes('VITE_SUPABASE_ANON_KEY'));
  } finally {
    setSupabaseAuthClientForTests(null);
  }
});

test('cloudStorageService loads user_data from Supabase, initializes blank DB when missing, caches locally, and debounces upserts', async () => {
  const mem = createMemoryStorage();
  const cloudRows = new Map<string, unknown>();
  let upsertCount = 0;

  const mockDb: SupabaseUserDataClientLike = {
    from(table) {
      assert.equal(table, 'user_data');
      return {
        select(cols) {
          assert.equal(cols, 'data');
          return {
            eq(col, val) {
              assert.equal(col, 'user_id');
              return {
                async single() {
                  if (!cloudRows.has(val)) {
                    return {
                      data: null,
                      error: { code: 'PGRST116', message: '0 rows' },
                    };
                  }
                  return {
                    data: { user_id: val, data: cloudRows.get(val) },
                    error: null,
                  };
                },
              };
            },
          };
        },
        async upsert(values) {
          upsertCount += 1;
          cloudRows.set(values.user_id, values.data);
          return { error: null };
        },
      };
    },
  };

  setSupabaseDbClientForTests(mockDb);
  try {
    const userA = {
      id: 'uuid-alpha',
      fullName: 'Carlos Ruiz',
      email: 'carlos@colegio.es',
      role: 'user' as const,
      verified: true,
      createdAt: new Date().toISOString(),
      initialSchoolName: 'CEIP Sol Naciente',
    };

    const userB = {
      id: 'uuid-beta',
      fullName: 'Ana Torres',
      email: 'ana@colegio.es',
      role: 'user' as const,
      verified: true,
      createdAt: new Date().toISOString(),
    };

    // 1. Usuario nuevo sin fila en user_data -> inicializa espacio vacío con su colegio inicial
    const loadedA = await loadCloudUserAppState(userA, mem);
    assert.equal(loadedA.source, 'initialized');
    assert.equal(loadedA.state.schools.length, 1);
    assert.equal(loadedA.state.schools[0].name, 'CEIP Sol Naciente');
    assert.equal(loadedA.state.sharedRecipes.length, 0);
    assert.equal(loadedA.state.sharedIngredients.length, 0);
    assert.equal(isWorkspaceEmpty(loadedA.state), true);

    // 2. Debouncer agrupa múltiples cambios rápidos en un único upsert en la nube
    const initialUpserts = upsertCount;
    const debouncer = createDebouncedCloudSaver(
      40,
      (uid, st) => saveCloudUserAppState(uid, st, mem),
      mem
    );

    const state1 = { ...loadedA.state, sharedIngredients: [INITIAL_INGREDIENTS[0]] };
    const state2 = {
      ...loadedA.state,
      sharedIngredients: [INITIAL_INGREDIENTS[0], INITIAL_INGREDIENTS[1]],
    };
    debouncer.schedule(userA.id, state1);
    debouncer.schedule(userA.id, state2);

    // Caché local se actualiza al instante con el último estado
    const immediateCache = loadUserAppState(userA, mem);
    assert.equal(immediateCache.sharedIngredients.length, 2);

    // Esperar al debounce -> debe ejecutarse exactamente 1 upsert con state2
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(upsertCount - initialUpserts, 1);

    // 3. Al volver a iniciar sesión, carga el JSON actualizado directamente desde Supabase
    const reloadedFromCloud = await loadCloudUserAppState(userA, mem);
    assert.equal(reloadedFromCloud.source, 'cloud');
    assert.equal(reloadedFromCloud.state.sharedIngredients.length, 2);
    assert.ok(mem.getItem(getUserDatabaseKey(userA.id)) !== null);

    // 4. Usuario B permanece completamente aislado y vacío
    const loadedB = await loadCloudUserAppState(userB, mem);
    assert.equal(loadedB.state.schools.length, 0);
    assert.equal(loadedB.state.sharedIngredients.length, 0);
    assert.equal(createEmptyUserState(userB).currentUser, 'Ana Torres (ana@colegio.es)');
    saveUserAppState(userB.id, loadedB.state, mem);
  } finally {
    setSupabaseDbClientForTests(null);
  }
});

// ============================================================================
// Pruebas del endpoint serverless /api/gemini.js (Vercel) y geminiService.ts
// ============================================================================

function createMockServerRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = String(v);
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
    getResult() {
      return { statusCode, headers, body };
    },
  };
  return res;
}

test('/api/gemini.js enforces POST, same-origin, API key presence, model allowlist, payload size, and fallback', async () => {
  const sdkCalls: Array<Record<string, unknown>> = [];
  let shouldFailHydrogenQuota = false;

  const handler = createGeminiHandler({
    getApiKey: () => 'test-secret-server-key',
    delayFn: async () => {},
    maxBodyBytes: 1024,
    createClient: () => ({
      models: {
        async generateContent(params: Record<string, unknown>) {
          sdkCalls.push(params);
          if (shouldFailHydrogenQuota && params.model === 'gemini-4-hydrogen') {
            throw new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded"}}');
          }
          return {
            text: '{"ok":true}',
            candidates: [{ finishReason: 'STOP' }],
            usageMetadata: { totalTokenCount: 42 },
          };
        },
      },
    }),
  });

  // 1. Rechaza GET con 405 y Allow: POST
  const resGet = createMockServerRes();
  await handler({ method: 'GET', headers: {} }, resGet);
  assert.equal(resGet.getResult().statusCode, 405);
  assert.equal(resGet.getResult().headers['allow'], 'POST');

  // 2. Bloquea origen externo (cross-origin)
  const resCrossOrigin = createMockServerRes();
  await handler(
    {
      method: 'POST',
      headers: { origin: 'https://evil.example.com', host: 'ceplus.vercel.app' },
      body: { contents: 'hola' },
    },
    resCrossOrigin
  );
  assert.equal(resCrossOrigin.getResult().statusCode, 403);

  // 3. Rechaza modelos deprecados o no autorizados
  const resBadModel = createMockServerRes();
  await handler(
    {
      method: 'POST',
      headers: { origin: 'https://ceplus.vercel.app', host: 'ceplus.vercel.app' },
      body: { model: 'gemini-1.5-flash', contents: 'hola' },
    },
    resBadModel
  );
  assert.equal(resBadModel.getResult().statusCode, 400);

  // 4. Rechaza payload vacío
  const resEmpty = createMockServerRes();
  await handler(
    { method: 'POST', headers: {}, body: { model: 'gemini-4-hydrogen', contents: '   ' } },
    resEmpty
  );
  assert.equal(resEmpty.getResult().statusCode, 400);

  // 5. Rechaza payload demasiado grande (HTTP 413)
  const resTooLarge = createMockServerRes();
  await handler(
    {
      method: 'POST',
      headers: {},
      body: { contents: 'x'.repeat(2000) },
    },
    resTooLarge
  );
  assert.equal(resTooLarge.getResult().statusCode, 413);

  // 6. Acepta generationConfig y elimina parámetros deprecados para Gemini 4
  const resValid = createMockServerRes();
  await handler(
    {
      method: 'POST',
      headers: { origin: 'https://ceplus.vercel.app', host: 'ceplus.vercel.app' },
      body: {
        model: 'gemini-4-hydrogen',
        contents: { parts: [{ text: 'Analiza este menú' }] },
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.7,
          topP: 0.9,
          thinkingConfig: { thinkingLevel: 'LOW' },
        },
      },
    },
    resValid
  );
  assert.equal(resValid.getResult().statusCode, 200);
  const validBody = resValid.getResult().body as { text: string; model: string };
  assert.equal(validBody.text, '{"ok":true}');
  assert.equal(validBody.model, 'gemini-4-hydrogen');
  const lastSdkCall = sdkCalls[sdkCalls.length - 1] as { config?: Record<string, unknown> };
  assert.equal(lastSdkCall.config?.responseMimeType, 'application/json');
  assert.equal('temperature' in (lastSdkCall.config ?? {}), false);
  assert.equal('topP' in (lastSdkCall.config ?? {}), false);

  // 7. Fallback automático a gemini-3.1-flash-lite cuando gemini-4-hydrogen devuelve 429
  shouldFailHydrogenQuota = true;
  const resFallback = createMockServerRes();
  await handler(
    {
      method: 'POST',
      headers: {},
      body: { model: 'gemini-4-hydrogen', contents: 'Test fallback' },
    },
    resFallback
  );
  assert.equal(resFallback.getResult().statusCode, 200);
  assert.equal(
    (resFallback.getResult().body as { model: string }).model,
    'gemini-3.1-flash-lite'
  );

  // 8. Devuelve 503 si falta GEMINI_API_KEY
  const noKeyHandler = createGeminiHandler({ getApiKey: () => '' });
  const resNoKey = createMockServerRes();
  await noKeyHandler({ method: 'POST', headers: {}, body: { contents: 'hola' } }, resNoKey);
  assert.equal(resNoKey.getResult().statusCode, 503);
});

function buildMinimalDeflatedDocxBase64(xmlContent: string): string {
  const fileNameBuf = Buffer.from('word/document.xml', 'utf8');
  const uncompressedBuf = Buffer.from(xmlContent, 'utf8');
  const compressedBuf = zlib.deflateRawSync(uncompressedBuf);

  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(8, 8); // deflate
  localHeader.writeUInt32LE(compressedBuf.length, 18);
  localHeader.writeUInt32LE(uncompressedBuf.length, 22);
  localHeader.writeUInt16LE(fileNameBuf.length, 26);

  const localPart = Buffer.concat([localHeader, fileNameBuf, compressedBuf]);

  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(8, 10);
  centralHeader.writeUInt32LE(compressedBuf.length, 20);
  centralHeader.writeUInt32LE(uncompressedBuf.length, 24);
  centralHeader.writeUInt16LE(fileNameBuf.length, 28);
  centralHeader.writeUInt32LE(0, 42);

  const centralPart = Buffer.concat([centralHeader, fileNameBuf]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralPart.length, 12);
  eocd.writeUInt32LE(localPart.length, 16);

  return Buffer.concat([localPart, centralPart, eocd]).toString('base64');
}

test('geminiService routes all 4 AI features via POST /api/gemini in production and supports AI Studio preview fallback', async () => {
  const fetchCalls: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];

  try {
    // 1. Modo producción (Vercel): todas las operaciones llaman a POST /api/gemini
    setGeminiServiceTestOverrides({
      isPreview: false,
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        fetchCalls.push({ url, method: init?.method ?? 'GET', body });

        const partsText = JSON.stringify(body.contents);
        if (partsText.includes('albaranes de compra')) {
          return new Response(
            JSON.stringify({
              text: JSON.stringify({
                supplierName: 'Huerta Norte',
                documentDate: '2026-11-18',
                documentNumber: 'ALB-99',
                notes: 'Entrega conforme',
                items: [
                  {
                    productName: 'Patata nueva',
                    quantity: 20,
                    unit: 'kg',
                    unitPrice: 1.2,
                    totalAmount: 0,
                  },
                ],
              }),
            }),
            { status: 200 }
          );
        }

        if (partsText.includes('Motor Normativo de CEPlus')) {
          return new Response(
            JSON.stringify({
              text: JSON.stringify({
                programName: 'Programa Ecocomedores 2026',
                summary: 'Mínimo 45% producto local.',
                rules: [
                  {
                    name: 'Compra local Km 0',
                    description: 'Al menos 45% local',
                    period: 'semanal',
                    kind: 'sourcing_percentage',
                    sourcingMetric: 'local',
                    minPercent: 45,
                  },
                ],
                hygieneGuidelines: [
                  { title: 'Temperatura', category: 'APPCC', detail: '>= 75 °C en centro' },
                ],
              }),
            }),
            { status: 200 }
          );
        }

        if (partsText.includes('ficha técnica profesional completa')) {
          return new Response(
            JSON.stringify({
              text: JSON.stringify({
                name: 'Lentejas estofadas con verduras',
                course: 'Primero',
                mainGroup: 'Legumbre',
                technique: 'Guiso',
                steps: '1. Cocer las lentejas con verduras.',
                appccNotes: 'Centro >= 75 °C.',
                ingredients: [
                  {
                    name: 'Lenteja pardina',
                    matchedIngredientId: '',
                    gramsInfantil: 45,
                    gramsPrimaria1: 60,
                    gramsPrimaria2: 75,
                    estimatedPricePerUnit: 2.1,
                    unit: 'kg',
                    wastePercent: 0,
                    nutritionalGroup: 'Legumbre',
                    season: 'Todo el año',
                    allergens: [],
                  },
                ],
              }),
            }),
            { status: 200 }
          );
        }

        return new Response(
          JSON.stringify({
            text: JSON.stringify({
              templateName: 'Plantilla Junta Escolar',
              layoutSummary: 'Cabecera azul y tabla de escandallo',
              detectedSections: ['Cabecera', 'Ingredientes', 'APPCC'],
              html: '<!DOCTYPE html><html><body><h1>{{nombre_plato}}</h1>{{tabla_ingredientes}}<script>alert(1)</script></body></html>',
            }),
          }),
          { status: 200 }
        );
      }) as typeof fetch,
    });

    const note = await analyzeDeliveryNoteImage({
      imageBase64: 'data:image/jpeg;base64,' + 'A'.repeat(60),
      mimeType: 'image/jpeg',
    });
    assert.equal(note.supplierName, 'Huerta Norte');
    assert.equal(note.items[0].totalAmount, 24);

    const norm = await analyzeNormativeDocument({
      fileName: 'ecocomedores.txt',
      schoolName: 'CEIP Prueba',
      textContent: 'Normativa escolar: mínimo 45% de producto local Km 0 semanal.',
    });
    assert.equal(norm.programName, 'Programa Ecocomedores 2026');
    assert.equal(norm.rules[0].kind, 'sourcing_percentage');

    const sheet = await generateRecipeSheet({
      dishName: 'Lentejas estofadas con verduras',
      existingIngredients: [],
    });
    assert.equal(sheet.course, 'Primero');
    assert.equal(sheet.ingredients[0].grams.primaria1, 60);

    // Probar extracción directa de .docx en cliente/runtime y sanitización de <script>
    const docxBase64 = buildMinimalDeflatedDocxBase64(
      '<w:document><w:body><w:tbl><w:tr><w:tc><w:p>Ficha Oficial</w:p></w:tc></w:tr></w:tbl></w:body></w:document>'
    );
    const extractedText = await extractDocxStructureTextFromBase64(docxBase64);
    assert.ok(extractedText.includes('Ficha Oficial'));

    const template = await analyzeTemplateDocument({
      fileName: 'modelo.docx',
      schoolName: 'CEIP Prueba',
      fileBase64: docxBase64,
    });
    assert.equal(template.templateName, 'Plantilla Junta Escolar');
    assert.equal(template.html.includes('<script'), false);

    assert.equal(fetchCalls.length, 4);
    assert.ok(fetchCalls.every((c) => c.url === GEMINI_PROXY_ENDPOINT && c.method === 'POST'));

    // 2. En producción, un 404 de /api/gemini NO activa fallback legacy
    const prodFallbackCalls: string[] = [];
    setGeminiServiceTestOverrides({
      isPreview: false,
      fetchImpl: (async (input: RequestInfo | URL) => {
        prodFallbackCalls.push(String(input));
        return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
      }) as typeof fetch,
    });
    await assert.rejects(
      () =>
        generateRecipeSheet({
          dishName: 'Arroz blanco',
          existingIngredients: [],
        }),
      /Not found/
    );
    assert.deepEqual(prodFallbackCalls, ['/api/gemini']);

    // 3. En vista previa local de AI Studio, un 404 de /api/gemini activa el respaldo automático
    const previewCalls: string[] = [];
    setGeminiServiceTestOverrides({
      isPreview: true,
      fetchImpl: (async (input: RequestInfo | URL) => {
        const url = String(input);
        previewCalls.push(url);
        if (url === '/api/gemini') {
          return new Response(JSON.stringify({ error: 'No route' }), { status: 404 });
        }
        return new Response(
          JSON.stringify({
            name: 'Arroz blanco',
            course: 'Primero',
            mainGroup: 'Cereal/Patata',
            technique: 'Guiso',
            steps: '1. Cocer arroz.',
            appccNotes: 'Centro >= 75 °C.',
            ingredients: [
              {
                name: 'Arroz redondo',
                grams: { infantil: 45, primaria1: 60, primaria2: 75 },
                estimatedPricePerUnit: 1.5,
                unit: 'kg',
                wastePercent: 0,
                nutritionalGroup: 'Cereal/Patata',
                season: 'Todo el año',
                allergens: [],
                isLocal: true,
                isOrganic: false,
              },
            ],
          }),
          { status: 200 }
        );
      }) as typeof fetch,
    });
    const previewRes = await generateRecipeSheet({
      dishName: 'Arroz blanco',
      existingIngredients: [],
    });
    assert.equal(previewRes.name, 'Arroz blanco');
    assert.deepEqual(previewCalls, ['/api/gemini', '/api/recipes/generate-sheet']);
  } finally {
    setGeminiServiceTestOverrides(null);
  }
});

// ============================================================================
// Pruebas del Sistema de Roles, Superadmin Server Auth y GlobalConfigService
// ============================================================================

test('resolveUserRole & isUserAccountDeactivated enforce admin email, Supabase metadata, directory overrides, and account lockout', async () => {
  setAdminEmailForTests('super@ceplus.es');
  try {
    const config = createDefaultGlobalConfig('super@ceplus.es');
    config.users.push(
      {
        id: 'u-promoted',
        fullName: 'Promoted Admin',
        email: 'director@ceip.es',
        role: 'admin',
        active: true,
        createdAt: new Date().toISOString(),
        schools: [],
      },
      {
        id: 'u-disabled',
        fullName: 'Cuenta Bloqueada',
        email: 'bloqueado@ceip.es',
        role: 'user',
        active: false,
        createdAt: new Date().toISOString(),
        schools: [],
      }
    );

    assert.equal(
      resolveUserRole({ email: 'SUPER@CEPLUS.ES', globalConfig: config }),
      'admin'
    );
    assert.equal(
      resolveUserRole({
        email: 'otro@ceip.es',
        appMetadata: { role: 'admin' },
        globalConfig: config,
      }),
      'admin'
    );
    assert.equal(
      resolveUserRole({
        email: 'otro@ceip.es',
        userMetadata: { role: 'admin' },
        globalConfig: config,
      }),
      'admin'
    );
    assert.equal(
      resolveUserRole({ email: 'director@ceip.es', globalConfig: config }),
      'admin'
    );
    assert.equal(
      resolveUserRole({ email: 'estandar@ceip.es', globalConfig: config }),
      'user'
    );

    assert.equal(isUserAccountDeactivated('bloqueado@ceip.es', config), true);
    assert.equal(isUserAccountDeactivated('super@ceplus.es', config), false);
    assert.equal(isUserAccountDeactivated('director@ceip.es', config), false);

    // Registro cerrado cuando openRegistration = false
    config.featureFlags.openRegistration = false;
    const regBlocked = await authService.register(
      {
        fullName: 'Nuevo Usuario',
        email: 'nuevo@ceip.es',
        password: 'ClaveSegura2026!',
        confirmPassword: 'ClaveSegura2026!',
      },
      config
    );
    assert.equal(regBlocked.ok, false);
    if (!regBlocked.ok) {
      assert.ok(regBlocked.error.toLowerCase().includes('desactivado'));
    }
  } finally {
    setAdminEmailForTests(null);
  }
});

test('createAdminAuthController supports first-run password claim, scrypt verification, token validation, and logout', () => {
  // Caso 1: Sin ADMIN_INITIAL_PASSWORD -> requiere reclamación inicial única
  const ctrl = createAdminAuthController({
    adminEmail: 'admin@ceplus.es',
    initialPassword: '',
  });
  assert.equal(ctrl.needsInitialSetup(), true);

  const shortClaim = ctrl.claimInitialPassword('admin@ceplus.es', '1234');
  assert.equal(shortClaim.ok, false);

  const firstClaim = ctrl.claimInitialPassword('admin@ceplus.es', 'SuperClave2026!');
  assert.equal(firstClaim.ok, true);
  assert.equal(ctrl.needsInitialSetup(), false);

  // Un segundo intento de reclamación debe rechazarse
  const secondClaim = ctrl.claimInitialPassword('admin@ceplus.es', 'OtraClave2026!');
  assert.equal(secondClaim.ok, false);

  // Login con contraseña incorrecta falla; correcta emite token válido
  const badLogin = ctrl.login('admin@ceplus.es', 'Incorrecta2026!');
  assert.equal(badLogin.ok, false);

  const okLogin = ctrl.login('ADMIN@ceplus.es', 'SuperClave2026!');
  assert.equal(okLogin.ok, true);
  if (okLogin.ok) {
    assert.equal(okLogin.user.role, 'admin');
    assert.ok(ctrl.verifyToken(okLogin.token));
    ctrl.logout(okLogin.token);
    assert.equal(ctrl.verifyToken(okLogin.token), null);
  }
});

test('globalConfigService persists to localStorage + Supabase app_config, sanitizes backup imports, and filters global audit entries', async () => {
  const mem = createMemoryStorage();
  const cloudStore = new Map<string, unknown>();

  const mockAppConfigDb: SupabaseAppConfigClientLike = {
    from(table) {
      assert.equal(table, 'app_config');
      return {
        select(cols) {
          assert.equal(cols, 'data');
          return {
            eq(col, val) {
              assert.equal(col, 'id');
              return {
                async single() {
                  if (!cloudStore.has(val)) {
                    return { data: null, error: { code: 'PGRST116', message: '0 rows' } };
                  }
                  return { data: { id: val, data: cloudStore.get(val) }, error: null };
                },
              };
            },
          };
        },
        async upsert(values) {
          cloudStore.set(values.id, values.data);
          return { error: null };
        },
      };
    },
  };

  setSupabaseAppConfigClientForTests(mockAppConfigDb);
  try {
    assert.equal(sanitizeHexColor('#064e3b', '#000000'), '#064E3B');
    assert.equal(sanitizeHexColor('javascript:alert(1)', '#064E3B'), '#064E3B');

    let cfg = createDefaultGlobalConfig('admin@ceplus.es');
    cfg.branding.platformName = 'CEPlus Andalucía';
    cfg.branding.announcementEnabled = true;
    cfg.branding.announcementMessage = 'Mantenimiento programado sábado 08:00';
    cfg.featureFlags.bulkRecipeImport = false;
    cfg.adminAuditLogs = [
      createAuditEntry({
        author: 'Admin (admin@ceplus.es)',
        schoolId: 'global',
        schoolName: 'Plataforma Global',
        scope: 'admin',
        action: 'update',
        entityName: 'Branding',
        summary: 'Actualización de marca corporativa',
      }),
    ];

    cfg = syncUserIntoGlobalConfig(
      cfg,
      {
        id: 'usr-centro-1',
        fullName: 'Lucía Martín',
        email: 'lucia@ceipverde.es',
        role: 'user',
        verified: true,
        active: true,
        createdAt: '2026-11-10T09:00:00Z',
      },
      INITIAL_STATE,
      'admin@ceplus.es'
    );

    const saved = await saveGlobalConfig(cfg, mem, 'admin@ceplus.es');
    assert.equal(saved.ok, true);
    assert.equal(saved.cloudSynced, true);

    const reloaded = await loadGlobalConfig(mem, 'admin@ceplus.es');
    assert.equal(reloaded.source, 'cloud');
    assert.equal(reloaded.config.branding.platformName, 'CEPlus Andalucía');
    assert.equal(reloaded.config.featureFlags.bulkRecipeImport, false);
    assert.ok(reloaded.config.users.some((u) => u.email === 'lucia@ceipverde.es'));

    // Exportación + importación sanitizada
    const jsonText = exportGlobalConfigJson(reloaded.config);
    const malicious = jsonText.replace(
      'CEPlus Andalucía',
      'CEPlus Validado'
    );
    const imported = parseAndValidateGlobalConfigImport(malicious, 'admin@ceplus.es');
    assert.equal(imported.ok, true);
    if (imported.ok) {
      assert.equal(imported.config.branding.platformName, 'CEPlus Validado');
    }

    const badImport = parseAndValidateGlobalConfigImport('{invalid', 'admin@ceplus.es');
    assert.equal(badImport.ok, false);

    // Auditoría global agregada y filtrada
    const storageLike = {
      get length() {
        return mem.store.size;
      },
      key(index: number) {
        return Array.from(mem.store.keys())[index] ?? null;
      },
      getItem: (k: string) => mem.getItem(k),
      setItem: (k: string, v: string) => mem.setItem(k, v),
      removeItem: (k: string) => mem.removeItem(k),
      clear: () => mem.store.clear(),
    } as Storage;

    saveUserAppState('usr-centro-1', INITIAL_STATE, mem);
    const allAudit = collectGlobalAuditEntries(reloaded.config, storageLike);
    assert.ok(allAudit.length >= 2);

    const onlyGlobal = filterGlobalAuditEntries(allAudit, {
      schoolFilter: 'Plataforma Global',
    });
    assert.equal(onlyGlobal.length, 1);
    assert.equal(onlyGlobal[0].entityName, 'Branding');

    const bySearch = filterGlobalAuditEntries(allAudit, {
      search: 'corporativa',
    });
    assert.equal(bySearch.length, 1);
  } finally {
    setSupabaseAppConfigClientForTests(null);
  }
});

test('local preview auth pre-seeds verified superadmin pablorenzogil@gmail.com with password admin and links demo workspace', async () => {
  const mem = createMemoryStorage();
  setSupabaseAuthClientForTests(null);
  setSupabaseDbClientForTests(null);
  setLocalAuthStorageForTests(mem);

  try {
    // Login inmediato con contraseña corta "admin" sin bloqueo de 8 caracteres
    const loginRes = await authService.login({
      email: LOCAL_SEED_ADMIN_EMAIL,
      password: 'admin',
    });
    assert.equal(loginRes.ok, true);
    if (loginRes.ok) {
      assert.ok(loginRes.user);
      assert.equal(loginRes.user.email, 'pablorenzogil@gmail.com');
      assert.equal(loginRes.user.role, 'admin');
      assert.equal(loginRes.user.verified, true);

      // La sesión persiste en localStorage
      const current = await authService.getCurrentSessionUser();
      assert.equal(current?.email, 'pablorenzogil@gmail.com');
      assert.equal(current?.role, 'admin');

      // El espacio de trabajo del superadmin precargado arranca con los datos de prueba (colegio + recetas en JSON general, empleados aislados)
      const loaded = await loadCloudUserAppState(loginRes.user, mem);
      assert.equal(loaded.state.schools.length, 1);
      assert.equal(loaded.state.schools[0].name, DEFAULT_SCHOOL_NAME);
      assert.ok(loaded.state.sharedRecipes.length >= 10);
      // El JSON general `ceplus_db_*` nunca debe incluir fichas de empleados
      const rawGeneralJson = mem.getItem(getUserDatabaseKey(loginRes.user.id)) ?? '';
      assert.equal(rawGeneralJson.includes('"employees"'), false);
      // Los empleados de ejemplo se cargan desde su servicio dedicado / respaldo aislado
      const loadedEmps = await loadEmployeesBySchool(loginRes.user, {
        storageOverride: mem,
      });
      assert.ok((loadedEmps.employeesBySchool[loaded.state.schools[0].id]?.length ?? 0) >= 3);
    }

    // Contraseña incorrecta debe rechazarse
    const badLogin = await authService.login({
      email: LOCAL_SEED_ADMIN_EMAIL,
      password: 'incorrecta',
    });
    assert.equal(badLogin.ok, false);

    // Cerrar sesión limpia el estado local
    await authService.logout();
    const afterLogout = await authService.getCurrentSessionUser();
    assert.equal(afterLogout, null);
  } finally {
    setLocalAuthStorageForTests(null);
  }
});

test('employeeUtils calculates working days, attendance %, unjustified %, medical counts, and validates attachments safely', () => {
  // Lunes 2026-11-02 a Viernes 2026-11-06 con Miércoles festivo = 4 días lectivos
  const days = countIncidentWorkingDays('2026-11-02', '2026-11-06', {
    '2026-11-04': { type: 'festivo', reason: 'Festivo local' },
  });
  assert.equal(days, 4);

  // Fin de semana puntual cuenta mínimo 1 día para no perder la incidencia
  assert.equal(countIncidentWorkingDays('2026-11-07', '2026-11-07'), 1);

  const refDate = new Date(2026, 11, 2); // 2 diciembre 2026
  const elapsed = getElapsedSchoolYearWorkingDays(refDate, {});
  assert.ok(elapsed >= 60 && elapsed <= 75);

  const employee = normalizeEmployeesList([
    {
      id: 'emp-test-1',
      fullName: 'Elena Torres',
      dni: '12345678Z',
      phone: '600111222',
      hireDate: '2026-09-01',
      category: 'Auxiliar de comedor',
      attachments: [
        {
          id: 'att-safe',
          fileName: 'contrato.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 12000,
          dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
          uploadedAt: '2026-09-01T08:00:00Z',
        },
        {
          id: 'att-bad',
          fileName: 'xss.html',
          mimeType: 'text/html',
          sizeBytes: 200,
          dataUrl: 'data:text/html;base64,PHNjcmlwdD48L3NjcmlwdD4=',
          uploadedAt: '2026-09-01T08:00:00Z',
        },
      ],
      incidents: [
        {
          id: 'inc-1',
          startDate: '2026-11-02',
          endDate: '2026-11-03',
          type: 'Falta no justificada',
          notes: 'Sin aviso',
          attachments: [],
          createdAt: '2026-11-03T10:00:00Z',
        },
        {
          id: 'inc-2',
          startDate: '2026-11-10',
          type: 'Falta justificada',
          notes: 'Parte médico',
          attachments: [],
          createdAt: '2026-11-10T10:00:00Z',
        },
        {
          id: 'inc-3',
          startDate: '2026-11-18',
          type: 'Cita médica',
          notes: 'Traumatología',
          attachments: [],
          createdAt: '2026-11-18T10:00:00Z',
        },
      ],
    },
  ])[0];

  // El adjunto HTML inseguro fue descartado automáticamente
  assert.equal(employee.attachments.length, 1);
  assert.equal(isSafeAttachmentDataUrl('data:image/jpeg;base64,abc'), true);
  assert.equal(isSafeAttachmentDataUrl('data:image/svg+xml;base64,abc'), false);
  assert.equal(isSafeAttachmentDataUrl('javascript:alert(1)'), false);

  const summary = calculateEmployeeAttendance(employee, {
    configuredWorkingDays: 100,
    baseMode: 'configured',
    referenceDate: refDate,
  });

  assert.equal(summary.unjustifiedDays, 2);
  assert.equal(summary.justifiedDays, 1);
  assert.equal(summary.totalAbsenceDays, 3);
  assert.equal(summary.medicalAppointmentsCount, 1);
  assert.equal(summary.attendancePercent, 97.0);
  assert.equal(summary.unjustifiedPercent, 2.0);
  assert.equal(summary.totalAttachmentsCount, 1);
});

test('menuTemplate formats Spanish date ranges, sanitizes XSS, and renders A4 landscape 5 equal columns + holidays', () => {
  const novWeeks = getMonthSchoolWeeks(2026, 10, FIXED_DATE);
  // Buscar una semana íntegramente en noviembre (ej. Del 2 al 6 de noviembre de 2026)
  const novWeek =
    novWeeks.find((w) => w.days[0].dateKey.startsWith('2026-11-')) ?? novWeeks[0];
  const formattedRange = formatSpanishWeekDateRange(novWeek);
  assert.ok(formattedRange.includes('noviembre de 2026'));
  assert.ok(formattedRange.startsWith('Del '));

  // Sanitización estricta de plantillas HTML
  const dirty =
    '<div onclick="alert(1)"><script>evil()</script><a href="javascript:steal()">link</a><p>Menú limpio</p></div>';
  const cleaned = sanitizeMenuTemplateHtml(dirty);
  assert.ok(!cleaned.includes('<script'));
  assert.ok(!cleaned.includes('onclick='));
  assert.ok(!cleaned.includes('javascript:'));
  assert.ok(cleaned.includes('Menú limpio'));

  const recipesMap = new Map(INITIAL_RECIPES.map((r) => [r.id, r]));
  const ingredientsMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const holidaysByDate = {
    [novWeek.days[2].dateKey]: {
      type: 'festivo' as const,
      reason: 'Festivo local de prueba',
    },
  };
  const weekMenu = buildWeekMenuFromDateMap(
    novWeek,
    DEFAULT_SCHOOL.menusByDate,
    0,
    holidaysByDate
  );

  weekMenu.days.lunes = {
    primeroId: 'rec-lentejas',
    segundoId: 'rec-pollo-horno',
    postreId: 'rec-fruta-temporada',
  };

  const rendered = renderWeeklyMenuHtml({
    templateHtml: DEFAULT_MENU_TEMPLATE_HTML,
    school: {
      ...DEFAULT_SCHOOL,
      logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    },
    weekInfo: novWeek,
    weekMenu,
    holidaysByDate,
    recipesMap,
    ingredientsMap,
  });

  // Reglas estrictas A4 horizontal + 5 columnas iguales + datos inyectados + festivo
  assert.ok(rendered.includes('size: A4 landscape'));
  assert.ok(rendered.includes('table-layout: fixed'));
  assert.ok(rendered.includes(DEFAULT_SCHOOL_NAME));
  assert.ok(rendered.includes('data:image/png;base64,iVBORw0KGgo='));
  assert.ok(rendered.includes(formattedRange));
  assert.ok(rendered.includes('Lentejas estofadas'));
  assert.ok(rendered.includes('FESTIVO'));
  assert.ok(rendered.includes('Festivo local de prueba'));

  const summaryText = buildWeeklyMenuPlainTextSummary({
    school: DEFAULT_SCHOOL,
    weekInfo: novWeek,
    weekMenu,
    holidaysByDate,
    recipesMap,
  });
  assert.ok(summaryText.includes('Lunes'));
  assert.ok(summaryText.includes('FESTIVO (Festivo local de prueba)'));
});

test('emailService parses recipients, builds mailto URLs, and handles preview/prod/fallback modes', async () => {
  const parsed = parseEmailRecipients(
    'direccion@colegio.es; cocina@colegio.es, direccion@colegio.es, invalido'
  );
  assert.deepEqual(parsed.valid, [
    'direccion@colegio.es',
    'cocina@colegio.es',
  ]);
  assert.deepEqual(parsed.invalid, ['invalido']);

  const mailto = buildMailtoUrl({
    recipients: ['direccion@colegio.es'],
    subject: 'Menú semanal - CEIP Ejemplo 1',
    body: 'Resumen del menú',
  });
  assert.ok(mailto.startsWith('mailto:direccion@colegio.es?'));
  assert.ok(mailto.includes('subject='));
  assert.ok(mailto.includes('body='));

  try {
    // 1) Modo vista previa local -> devuelve mailto sin llamar a fetch
    setEmailServiceTestOverrides({ isPreview: true });
    const localRes = await sendWeeklyMenuEmail({
      recipients: ['direccion@colegio.es'],
      subject: 'Menú semanal',
      textBody: 'Adjunto menú',
      attachment: {
        fileName: 'menu.pdf',
        mimeType: 'application/pdf',
        base64: 'JVBERi0xLjQKMTIzNDU2Nzg5MA==',
      },
    });
    assert.equal(localRes.mode, 'mailto');
    assert.ok(localRes.mailtoUrl?.startsWith('mailto:'));

    // 2) Modo producción con respuesta 200 -> entrega vía API
    setEmailServiceTestOverrides({
      isPreview: false,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ ok: true, id: 'email_123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch,
    });
    const prodRes = await sendWeeklyMenuEmail({
      recipients: ['direccion@colegio.es'],
      subject: 'Menú semanal',
      textBody: 'Adjunto menú',
      attachment: {
        fileName: 'menu.pdf',
        mimeType: 'application/pdf',
        base64: 'JVBERi0xLjQKMTIzNDU2Nzg5MA==',
      },
    });
    assert.equal(prodRes.mode, 'api');
    assert.equal(prodRes.messageId, 'email_123');

    // 3) Modo producción sin RESEND_API_KEY (501) -> fallback seguro a mailto
    setEmailServiceTestOverrides({
      isPreview: false,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ configured: false }), {
          status: 501,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch,
    });
    const fallbackRes = await sendWeeklyMenuEmail({
      recipients: ['direccion@colegio.es'],
      subject: 'Menú semanal',
      textBody: 'Adjunto menú',
    });
    assert.equal(fallbackRes.mode, 'mailto');
    assert.ok(fallbackRes.mailtoUrl);
  } finally {
    setEmailServiceTestOverrides(null);
  }
});

test('api/send-email serverless handler enforces POST, same-origin, recipient validation, MIME allowlist, and Resend dispatch', async () => {
  const createMockRes = () => {
    const state = { statusCode: 200, headers: {} as Record<string, string>, body: null as unknown };
    return {
      state,
      setHeader(k: string, v: string) {
        state.headers[k] = v;
      },
      status(code: number) {
        state.statusCode = code;
        return this;
      },
      json(payload: unknown) {
        state.body = payload;
        return this;
      },
      end() {
        return this;
      },
    };
  };

  // Sin clave -> 501 configured: false
  const unconfiguredHandler = createSendEmailHandler({ getResendKey: () => '' });
  const r1 = createMockRes();
  await unconfiguredHandler(
    {
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
      body: {
        recipients: ['familia@colegio.es'],
        subject: 'Menú semanal',
        textBody: 'Resumen del menú semanal',
      },
    },
    r1
  );
  assert.equal(r1.state.statusCode, 501);
  assert.equal((r1.state.body as { configured?: boolean }).configured, false);

  // Rechaza origen externo
  let fetchCalled = false;
  let lastSentSubject = '';
  const configuredHandler = createSendEmailHandler({
    getResendKey: () => 're_test_123',
    getFromAddress: () => 'CEPlus <menus@ceplus.es>',
    fetchImpl: (async (_url: string, init?: RequestInit) => {
      fetchCalled = true;
      const parsedBody = init?.body
        ? (JSON.parse(String(init.body)) as { subject?: string })
        : {};
      lastSentSubject = parsedBody.subject ?? '';
      return new Response(JSON.stringify({ id: 're_msg_99' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });

  const rCross = createMockRes();
  await configuredHandler(
    {
      method: 'POST',
      headers: { host: 'ceplus.vercel.app', origin: 'https://evil.example' },
      body: { recipients: ['a@b.es'], subject: 'Test', textBody: 'Test' },
    },
    rCross
  );
  assert.equal(rCross.state.statusCode, 403);
  assert.equal(fetchCalled, false);

  // Rechaza destinatario con inyección CRLF
  const rCrlf = createMockRes();
  await configuredHandler(
    {
      method: 'POST',
      headers: { host: 'ceplus.vercel.app', origin: 'https://ceplus.vercel.app' },
      body: {
        recipients: ['a@b.es\r\nBcc: spy@evil.com'],
        subject: 'Menú',
        textBody: 'Ok',
      },
    },
    rCrlf
  );
  assert.equal(rCrlf.state.statusCode, 400);

  // Rechaza MIME de adjunto no permitido
  const rMime = createMockRes();
  await configuredHandler(
    {
      method: 'POST',
      headers: { host: 'ceplus.vercel.app', origin: 'https://ceplus.vercel.app' },
      body: {
        recipients: ['a@b.es'],
        subject: 'Menú',
        textBody: 'Ok',
        attachment: {
          fileName: 'evil.html',
          mimeType: 'text/html',
          base64: 'PGh0bWw+PC9odG1sPg==',
        },
      },
    },
    rMime
  );
  assert.equal(rMime.state.statusCode, 400);

  // Petición válida con adjunto PDF -> 200 y limpia saltos de línea en asunto
  const rOk = createMockRes();
  await configuredHandler(
    {
      method: 'POST',
      headers: { host: 'ceplus.vercel.app', origin: 'https://ceplus.vercel.app' },
      body: {
        recipients: ['direccion@colegio.es'],
        subject: 'Menú semanal\r\nCEIP Ejemplo 1',
        textBody: 'Adjuntamos el menú semanal.',
        attachment: {
          fileName: 'menu.pdf',
          mimeType: 'application/pdf',
          base64: 'JVBERi0xLjQKMTIzNDU2Nzg5MA==',
        },
      },
    },
    rOk
  );
  assert.equal(rOk.state.statusCode, 200);
  assert.equal(fetchCalled, true);
  assert.equal((rOk.state.body as { id?: string }).id, 're_msg_99');
  assert.equal(lastSentSubject, 'Menú semanal CEIP Ejemplo 1');
});

test('analyzeMenuBaseTemplate routes through proxy and sanitizes returned template HTML', async () => {
  try {
    let calledUrl = '';
    setGeminiServiceTestOverrides({
      isPreview: false,
      fetchImpl: (async (url: string) => {
        calledUrl = url;
        return new Response(
          JSON.stringify({
            text: JSON.stringify({
              templateName: 'Formato Oficial CEIP',
              layoutSummary: 'Encabezado azul con 5 columnas iguales',
              detectedFeatures: ['A4 horizontal', '5 columnas iguales'],
              html:
                '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>@page{size:A4 landscape;margin:0;}</style></head><body><script>alert(1)</script><header>{{logo_colegio}}<h1>{{nombre_colegio}}</h1><p>{{rango_fechas}}</p></header><table><tr><td>{{lunes_contenido}}</td><td>{{martes_contenido}}</td><td>{{miercoles_contenido}}</td><td>{{jueves_contenido}}</td><td>{{viernes_contenido}}</td></tr></table></body></html>',
            }),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch,
    });

    const result = await analyzeMenuBaseTemplate({
      fileBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      mimeType: 'image/png',
      fileName: 'menu-centro.png',
      schoolName: DEFAULT_SCHOOL_NAME,
    });

    assert.equal(calledUrl, GEMINI_PROXY_ENDPOINT);
    assert.equal(result.templateName, 'Formato Oficial CEIP');
    assert.ok(!result.html.includes('<script'));
    assert.ok(result.html.includes('{{nombre_colegio}}'));
  } finally {
    setGeminiServiceTestOverrides(null);
  }
});

test('menuVisuals formats short Spanish ranges, detects seasons, highlights mini-calendar week + holidays, and sanitizes SVG', () => {
  // Detección estacional por mes (0-indexado)
  assert.equal(detectSeasonFromMonth(3), 'primavera'); // Abril
  assert.equal(detectSeasonFromMonth(6), 'verano'); // Julio
  assert.equal(detectSeasonFromMonth(9), 'otono'); // Octubre
  assert.equal(detectSeasonFromMonth(11), 'invierno'); // Diciembre

  // Semana que cruza de noviembre a diciembre 2026: Lunes 30 nov -> Viernes 4 dic
  const crossMonthWeeks = getMonthSchoolWeeks(2026, 11);
  const crossWeek = crossMonthWeeks.find((w) => w.mondayKey === '2026-11-30');
  assert.ok(crossWeek, 'Debe existir la semana del 30 nov al 4 dic 2026');
  assert.equal(formatShortSpanishWeekDateRange(crossWeek), 'Del 30 nov al 4 dic');
  assert.deepEqual(getPrimaryMonthOfWeek(crossWeek), { year: 2026, month: 11 });

  // Mini-calendario con un día festivo dentro de la semana planificada
  const miniCalHtml = buildMiniCalendarHtml(crossWeek, {
    '2026-12-02': {
      type: 'festivo',
      reason: 'Festivo local',
    },
  });
  assert.ok(miniCalHtml.includes('data-testid="menu-mini-calendar"'));
  assert.ok(miniCalHtml.includes('DICIEMBRE 2026'));
  assert.ok(miniCalHtml.includes('Del 30 nov al 4 dic'));
  assert.ok(miniCalHtml.includes('mc-day-selected'));
  assert.ok(miniCalHtml.includes('mc-day-holiday'));
  assert.ok(miniCalHtml.includes('data-date="2026-11-30"'));
  assert.ok(miniCalHtml.includes('data-date="2026-12-04"'));

  // Ilustraciones vectoriales por defecto para todas las estaciones
  for (const season of ['primavera', 'verano', 'otono', 'invierno'] as const) {
    const svg = buildSeasonalFoodBannerSvg(season);
    assert.ok(svg.startsWith('<svg '));
    assert.ok(svg.endsWith('</svg>'));
    assert.ok(svg.includes('viewBox="0 0 330 84"'));
  }

  // Sanitizador SVG bloquea XSS, scripts, foreignObject y URLs externas
  const dirtySvg =
    'texto previo <svg viewBox="0 0 330 84" onload="alert(1)"><script>hack()</script><foreignObject><div>evil</div></foreignObject><circle cx="20" cy="20" r="10" fill="#10b981" onclick="steal()"/><image href="https://evil.test/x.png"/></svg>';
  const cleanSvg = sanitizeAiFoodBannerSvg(dirtySvg);
  assert.ok(cleanSvg, 'Debe devolver un SVG saneado');
  assert.ok(!cleanSvg.toLowerCase().includes('<script'));
  assert.ok(!cleanSvg.toLowerCase().includes('<foreignobject'));
  assert.ok(!cleanSvg.toLowerCase().includes('<image'));
  assert.ok(!cleanSvg.toLowerCase().includes('onload='));
  assert.ok(!cleanSvg.toLowerCase().includes('onclick='));
  assert.ok(cleanSvg.includes('viewBox="0 0 330 84"'));
  assert.ok(cleanSvg.includes('<circle'));
  assert.equal(sanitizeAiFoodBannerSvg('no hay svg aquí'), null);
});

test('renderWeeklyMenuHtml omits school code and city while embedding hero character SVG, cartoon course art, and mini-calendar', () => {
  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const recMap = new Map(INITIAL_RECIPES.map((r) => [r.id, r]));
  const schoolWithCodeAndCity = {
    ...DEFAULT_SCHOOL,
    code: '28009999',
    city: 'Alcobendas',
    logoDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  };
  const weekInfo = getMonthSchoolWeeks(2026, 11)[0];
  const customBanner =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 84" width="330" height="84"><circle cx="40" cy="40" r="20" fill="#f97316"/></svg>';

  const renderedDefault = renderWeeklyMenuHtml({
    school: schoolWithCodeAndCity,
    weekInfo,
    weekMenu: INITIAL_WEEKS[0],
    holidaysByDate: {},
    recipesMap: recMap,
    ingredientsMap: ingMap,
    seasonOverride: 'primavera',
  });

  // Nombre y logo presentes
  assert.ok(renderedDefault.includes(schoolWithCodeAndCity.name));
  assert.ok(renderedDefault.includes('data:image/png;base64,'));
  // Código y ciudad completamente eliminados
  assert.ok(!renderedDefault.includes('28009999'));
  assert.ok(!renderedDefault.includes('Alcobendas'));
  // Mini-calendario, leyenda visual de alérgenos en cabecera, personaje SuperThings e ilustraciones cartoon presentes
  assert.ok(renderedDefault.includes('data-testid="menu-mini-calendar"'));
  assert.ok(renderedDefault.includes('data-testid="header-allergen-legend"'));
  assert.ok(renderedDefault.includes('data-hero-character="turbobrocoli"'));
  assert.ok(renderedDefault.includes('data-course-art="primero"'));
  assert.ok(renderedDefault.includes('data-course-art="segundo"'));
  assert.ok(renderedDefault.includes('data-course-art="postre"'));
  // Tabla redondeada de 3 filas con columna izquierda (11.5%) y 5 días iguales (17.7%)
  assert.ok(renderedDefault.includes('border-radius: 12px'));
  assert.ok(renderedDefault.includes('width:17.7%'));
  assert.ok(renderedDefault.includes('course-col-primero'));
  assert.ok(renderedDefault.includes('course-col-segundo'));
  assert.ok(renderedDefault.includes('course-col-postre'));
  // Leyenda de texto plano eliminada del pie de página
  assert.ok(!renderedDefault.includes('GLU: Cereales con gluten'));

  // Incluso en una plantilla heredada con {{codigo_colegio}}, {{localidad_colegio}} y {{ilustracion_alimentos}}, no se emiten código ni ciudad
  const legacyRendered = renderWeeklyMenuHtml({
    templateHtml:
      '<!DOCTYPE html><html><body><h1>{{nombre_colegio}}</h1><span>{{codigo_colegio}}</span><span>{{localidad_colegio}}</span><div>{{ilustracion_alimentos}}</div></body></html>',
    school: schoolWithCodeAndCity,
    weekInfo,
    weekMenu: INITIAL_WEEKS[0],
    holidaysByDate: {},
    recipesMap: recMap,
    ingredientsMap: ingMap,
    customFoodBannerSvg: customBanner,
  });
  assert.ok(!legacyRendered.includes('28009999'));
  assert.ok(!legacyRendered.includes('Alcobendas'));
  assert.ok(legacyRendered.includes('fill="#f97316"'));
});

test('generateSeasonalMenuIllustration calls Gemini proxy and sanitizes returned SVG markup', async () => {
  try {
    let calledUrl = '';
    setGeminiServiceTestOverrides({
      isPreview: false,
      fetchImpl: (async (url: string) => {
        calledUrl = url;
        return new Response(
          JSON.stringify({
            text: JSON.stringify({
              title: 'Frutas y verduras alegres de primavera',
              svgMarkup:
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 84" width="330" height="84"><script>evil()</script><circle cx="60" cy="42" r="24" fill="#ef4444" onclick="x()"/><ellipse cx="180" cy="42" rx="30" ry="18" fill="#10b981"/></svg>',
            }),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch,
    });

    const result = await generateSeasonalMenuIllustration({
      season: 'primavera',
      schoolName: DEFAULT_SCHOOL_NAME,
      dishesSample: ['Lentejas estofadas', 'Merluza al horno'],
    });

    assert.equal(calledUrl, GEMINI_PROXY_ENDPOINT);
    assert.equal(result.title, 'Frutas y verduras alegres de primavera');
    assert.ok(result.svgMarkup.startsWith('<svg '));
    assert.ok(!result.svgMarkup.includes('<script'));
    assert.ok(!result.svgMarkup.includes('onclick='));
    assert.ok(result.svgMarkup.includes('fill="#ef4444"'));
  } finally {
    setGeminiServiceTestOverrides(null);
  }
});

test('allergenIcons renders all 14 official EU inline SVG icons, per-dish rows, and header legend with weekly highlighting', () => {
  assert.equal(ALLERGEN_ICON_LIST.length, 14);
  for (const item of ALLERGEN_ICON_LIST) {
    assert.ok(ALLERGEN_ICON_MAP[item.id], `Falta icono para ${item.id}`);
    const svg = renderAllergenIconSvg(item.id, 19);
    assert.ok(svg.startsWith('<svg '));
    assert.ok(svg.endsWith('</svg>'));
    assert.ok(svg.includes('width="19" height="19"'));
    assert.ok(!svg.includes('<image') && !svg.includes('href="http') && !svg.includes('src="http'));
  }

  // Plato sin alérgenos -> espacio limpio sin iconos
  assert.equal(renderDishAllergenIconsHtml([]), '');

  // Plato con pescado y gluten -> 2 iconos circulares inline
  const dishRow = renderDishAllergenIconsHtml(['pescado', 'gluten'], 19);
  assert.ok(dishRow.includes('data-allergen-count="2"'));
  assert.ok(dishRow.includes('data-allergen-id="gluten"'));
  assert.ok(dishRow.includes('data-allergen-id="pescado"'));

  // Leyenda de cabecera resalta solo los presentes esta semana y omite "(resaltados)"
  const legendHtml = renderHeaderAllergenLegendHtml(new Set(['gluten', 'lacteos']));
  assert.ok(legendHtml.includes('data-testid="header-allergen-legend"'));
  assert.ok(legendHtml.includes('>2 presentes esta semana<'));
  assert.ok(!legendHtml.includes('(resaltados)'));
  assert.ok(
    legendHtml.includes('hl-item hl-item-active" data-allergen-legend="gluten" data-active="true"')
  );
  assert.ok(
    legendHtml.includes('hl-item hl-item-muted" data-allergen-legend="moluscos" data-active="false"')
  );

  // Verificar en menú completo con 1 festivo que rowspan="3" aplica al festivo y platos con alérgenos muestran iconos
  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const recMap = new Map(INITIAL_RECIPES.map((r) => [r.id, r]));
  const weekInfo = getMonthSchoolWeeks(2026, 11)[0];
  const wedKey = weekInfo.days[2].dateKey;
  const rendered = renderWeeklyMenuHtml({
    school: DEFAULT_SCHOOL,
    weekInfo,
    weekMenu: INITIAL_WEEKS[0],
    holidaysByDate: {
      [wedKey]: { type: 'festivo', reason: 'Festivo local' },
    },
    recipesMap: recMap,
    ingredientsMap: ingMap,
  });

  assert.ok(rendered.includes('rowspan="3"'));
  assert.ok(rendered.includes('data-day="miercoles"'));
  assert.ok(rendered.includes('dish-allergens-row'));
  assert.ok(rendered.includes('Menú elaborado con aceite de oliva virgen extra'));
  assert.ok(!rendered.includes('GLU: Cereales con gluten'));
});

test('all 4 selectable menu formats use catchy hero names without subtitles, render SuperThings characters + cartoon course SVGs, keep logo zone text-free, and fit A4 layouts', () => {
  assert.equal(MENU_FORMAT_OPTIONS.length, 4);
  assert.deepEqual(
    MENU_FORMAT_OPTIONS.map((f) => f.name),
    ['TurboBrócoli', 'Capitán Tomate', 'NitroPlátano', 'Súper Zanahoria']
  );
  for (const fmt of MENU_FORMAT_OPTIONS) {
    assert.equal('subtitle' in fmt, false, `Formato ${fmt.id} no debe tener subtítulo descriptivo`);
  }

  const expectedHeroSlugByFormat: Record<string, string> = {
    multicolor: 'turbobrocoli',
    'clasico-recto': 'capitan-tomate',
    'tarjetas-modernas': 'nitroplatano',
    'editorial-natural': 'super-zanahoria',
  };

  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const recMap = new Map(INITIAL_RECIPES.map((r) => [r.id, r]));
  const weekInfo = getMonthSchoolWeeks(2026, 11)[0];
  const wedKey = weekInfo.days[2].dateKey;
  const schoolWithLogo = {
    ...DEFAULT_SCHOOL,
    logoDataUrl:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  };

  for (const fmt of MENU_FORMAT_OPTIONS) {
    const html = renderWeeklyMenuHtml({
      formatId: fmt.id,
      school: schoolWithLogo,
      weekInfo,
      weekMenu: INITIAL_WEEKS[0],
      holidaysByDate: {
        [wedKey]: { type: 'festivo', reason: 'Festivo local' },
      },
      recipesMap: recMap,
      ingredientsMap: ingMap,
    });

    const bodyMatch = html.match(/<body[\s\S]*<\/body>/i);
    assert.ok(bodyMatch, `Formato ${fmt.id} debe incluir <body>`);
    const bodyHtml = bodyMatch[0];

    // 1. Zona de logotipo completamente libre de textos
    assert.ok(bodyHtml.includes('class="logo-only-frame"'));
    assert.ok(bodyHtml.includes('data:image/png;base64,'));
    assert.ok(!bodyHtml.includes('Menú Semanal · Comedor Escolar'));
    assert.ok(!bodyHtml.includes('Temporada de'));
    assert.ok(!bodyHtml.includes('class="school-title"'));
    assert.ok(!bodyHtml.includes(`<h1`));

    // 2. Personaje SuperThings único inline SVG + ilustraciones cartoon de Primero/Segundo/Postre
    const expectedSlug = expectedHeroSlugByFormat[fmt.id];
    assert.ok(
      bodyHtml.includes(`data-hero-character="${expectedSlug}"`),
      `Formato ${fmt.id} debe incluir personaje ${expectedSlug}`
    );
    assert.ok(bodyHtml.includes(`data-hero-banner="${expectedSlug}"`));
    assert.ok(bodyHtml.includes(`¡${fmt.name}!`));
    assert.ok(bodyHtml.includes('data-course-art="primero"'));
    assert.ok(bodyHtml.includes('data-course-art="segundo"'));
    assert.ok(bodyHtml.includes('data-course-art="postre"'));
    assert.ok(!bodyHtml.includes('<image '));

    // 3. Recuadro de alérgenos sin "(resaltados)" y con datos reales
    assert.ok(bodyHtml.includes('data-testid="header-allergen-legend"'));
    assert.ok(!bodyHtml.includes('(resaltados)'));
    assert.ok(bodyHtml.includes('presentes esta semana'));
    assert.ok(bodyHtml.includes('data-testid="menu-mini-calendar"'));
    assert.ok(bodyHtml.includes('FESTIVO'));
    assert.ok(bodyHtml.includes('Festivo local'));
    assert.ok(bodyHtml.includes('class="dish-cell-inner"'));
    assert.ok(bodyHtml.includes('class="dish-title-wrap"'));
    assert.ok(bodyHtml.includes('dish-allergens-row'));
    assert.ok(html.includes('justify-content: space-between'));
    assert.ok(html.includes('margin-top: auto'));
    assert.ok(!bodyHtml.includes('data-allergen-count="0"'));
    assert.ok(bodyHtml.includes(`data-menu-format="${fmt.id}"`));
  }

  // Verificar rasgos arquitectónicos distintivos de cada uno de los 4 formatos
  const multiHtml = renderWeeklyMenuHtml({
    formatId: 'multicolor',
    school: schoolWithLogo,
    weekInfo,
    weekMenu: INITIAL_WEEKS[0],
    holidaysByDate: {},
    recipesMap: recMap,
    ingredientsMap: ingMap,
  });
  assert.ok(multiHtml.includes('day-th-lunes'));
  assert.ok(multiHtml.includes('day-th-martes'));
  assert.ok(multiHtml.includes('day-th-miercoles'));
  assert.ok(multiHtml.includes('day-th-jueves'));
  assert.ok(multiHtml.includes('day-th-viernes'));

  const classicHtml = renderWeeklyMenuHtml({
    formatId: 'clasico-recto',
    school: schoolWithLogo,
    weekInfo,
    weekMenu: INITIAL_WEEKS[0],
    holidaysByDate: {},
    recipesMap: recMap,
    ingredientsMap: ingMap,
  });
  assert.ok(classicHtml.includes('border-radius: 0 !important'));
  assert.ok(classicHtml.includes('#1e3a5f'));

  const cardsHtml = renderWeeklyMenuHtml({
    formatId: 'tarjetas-modernas',
    school: schoolWithLogo,
    weekInfo,
    weekMenu: INITIAL_WEEKS[0],
    holidaysByDate: { [wedKey]: { type: 'festivo', reason: 'Festivo local' } },
    recipesMap: recMap,
    ingredientsMap: ingMap,
  });
  assert.ok(cardsHtml.includes('cards-grid-wrap'));
  assert.ok(cardsHtml.includes('day-card-lunes'));
  assert.ok(cardsHtml.includes('day-card-viernes'));
  assert.ok(cardsHtml.includes('border-bottom: 1.5px dotted'));
  assert.ok(cardsHtml.includes('day-card-holiday-wrap'));

  const editorialHtml = renderWeeklyMenuHtml({
    formatId: 'editorial-natural',
    school: schoolWithLogo,
    weekInfo,
    weekMenu: INITIAL_WEEKS[0],
    holidaysByDate: {},
    recipesMap: recMap,
    ingredientsMap: ingMap,
  });
  assert.ok(editorialHtml.includes('editorial-frame'));
  assert.ok(editorialHtml.includes('#fbf8f1'));
  assert.ok(editorialHtml.includes('#4d6b3c'));
  assert.ok(editorialHtml.includes('#b85d3b'));
});

test('spanishSchoolCalendar dynamically computes Easter, fixed/movable national holidays, and school vacations for any year', () => {
  // Algoritmo de Pascua verificado en múltiples años futuros
  assert.equal(formatDateKey(computeEasterSunday(2025)), '2025-04-20');
  assert.equal(formatDateKey(computeEasterSunday(2026)), '2026-04-05');
  assert.equal(formatDateKey(computeEasterSunday(2027)), '2027-03-28');
  assert.equal(formatDateKey(computeEasterSunday(2028)), '2028-04-16');

  const cal2026 = generateSpanishSchoolCalendarForYear(2026);

  // 9 festivos nacionales fijos de España
  const expectedFixed: Array<[string, string]> = [
    ['2026-01-01', 'Año Nuevo'],
    ['2026-01-06', 'Epifanía del Señor (Reyes)'],
    ['2026-05-01', 'Día del Trabajo'],
    ['2026-08-15', 'Asunción de la Virgen'],
    ['2026-10-12', 'Fiesta Nacional de España'],
    ['2026-11-01', 'Todos los Santos'],
    ['2026-12-06', 'Día de la Constitución'],
    ['2026-12-08', 'Inmaculada Concepción'],
    ['2026-12-25', 'Navidad'],
  ];
  for (const [dateKey, reason] of expectedFixed) {
    assert.equal(cal2026[dateKey]?.type, 'festivo_nacional', `${dateKey} debe ser festivo_nacional`);
    assert.equal(cal2026[dateKey]?.reason, reason);
    assert.equal(cal2026[dateKey]?.source, 'national_calendar');
  }

  // 2 festivos nacionales móviles en 2026 (Pascua 5 abril -> Jueves Santo 2 abril, Viernes Santo 3 abril)
  assert.equal(cal2026['2026-04-02']?.type, 'festivo_nacional');
  assert.equal(cal2026['2026-04-02']?.reason, 'Jueves Santo');
  assert.equal(cal2026['2026-04-03']?.type, 'festivo_nacional');
  assert.equal(cal2026['2026-04-03']?.reason, 'Viernes Santo');

  // Semana Santa 2026 (Lunes Santo 30 mar a Miércoles Santo 1 abr como vacaciones)
  assert.equal(cal2026['2026-03-30']?.type, 'vacaciones');
  assert.equal(cal2026['2026-03-30']?.reason, 'Semana Santa');
  assert.equal(cal2026['2026-04-01']?.type, 'vacaciones');
  assert.equal(cal2026['2026-04-06'], undefined, 'Lunes de Pascua desactivado por defecto');

  // Lunes de Pascua opcional
  const cal2026WithEasterMon = generateSpanishSchoolCalendarForYear(2026, {
    includeEasterMonday: true,
  });
  assert.equal(cal2026WithEasterMon['2026-04-06']?.type, 'vacaciones');
  assert.ok(cal2026WithEasterMon['2026-04-06']?.reason?.includes('Lunes de Pascua'));

  // Navidad: 23 dic a 7 ene (con 25 dic, 1 ene y 6 ene prevaleciendo como festivo_nacional)
  assert.equal(cal2026['2026-12-22'], undefined);
  assert.equal(cal2026['2026-12-23']?.type, 'vacaciones');
  assert.equal(cal2026['2026-12-23']?.reason, 'Navidad');
  assert.equal(cal2026['2026-12-24']?.type, 'vacaciones');
  assert.equal(cal2026['2026-12-25']?.type, 'festivo_nacional');
  assert.equal(cal2026['2026-01-07']?.type, 'vacaciones');
  assert.equal(cal2026['2026-01-08'], undefined);

  // Verano por defecto: 23 jun a 7 sep (con 15 ago prevaleciendo como festivo_nacional)
  assert.equal(cal2026['2026-06-22'], undefined);
  assert.equal(cal2026['2026-06-23']?.type, 'vacaciones');
  assert.equal(cal2026['2026-06-23']?.reason, 'Verano');
  assert.equal(cal2026['2026-08-15']?.type, 'festivo_nacional');
  assert.equal(cal2026['2026-09-07']?.type, 'vacaciones');
  assert.equal(cal2026['2026-09-08'], undefined);

  // Verano dinámico al personalizar inicio/fin de curso
  const calCustomSummer = generateSpanishSchoolCalendarForYear(2026, {
    courseStartMonthDay: '09-10',
    courseEndMonthDay: '06-19',
  });
  assert.equal(calCustomSummer['2026-06-19'], undefined);
  assert.equal(calCustomSummer['2026-06-20']?.type, 'vacaciones');
  assert.equal(calCustomSummer['2026-09-09']?.type, 'vacaciones');
  assert.equal(calCustomSummer['2026-09-10'], undefined);
});

test('spanishSchoolCalendar per-school overrides, normative validation, procurement exclusion, and export labels', () => {
  const school = {
    ...DEFAULT_SCHOOL,
    calendarConfig: {
      ...createDefaultSchoolCalendarConfig(),
      workingDayOverrides: ['2026-12-23'], // Convertido manualmente en día lectivo
    },
    holidaysByDate: {
      '2026-12-14': { type: 'festivo' as const, reason: 'Fiesta patronal local' },
      '2026-12-15': { type: 'no_lectivo' as const, reason: 'Libre disposición del centro' },
    },
  };

  const resolved = resolveSchoolHolidaysForYears(school, [2026]);
  // 23 dic fue convertido en día lectivo, 24 dic sigue siendo VACACIONES y 25 dic FESTIVO NACIONAL
  assert.equal(resolved['2026-12-23'], undefined);
  assert.equal(resolveSchoolHolidayForDate(school, '2026-12-23'), undefined);
  assert.equal(resolved['2026-12-24']?.type, 'vacaciones');
  assert.equal(resolved['2026-12-25']?.type, 'festivo_nacional');
  // Los festivos locales manuales conviven y prevalecen
  assert.equal(resolved['2026-12-14']?.type, 'festivo');
  assert.equal(resolved['2026-12-15']?.type, 'no_lectivo');

  // Etiquetas en MAYÚSCULAS diferenciadas
  assert.equal(getHolidayDisplayMeta(resolved['2026-12-25']).badgeLabel, 'FESTIVO NACIONAL');
  assert.equal(getHolidayDisplayMeta(resolved['2026-12-24']).badgeLabel, 'VACACIONES');
  assert.equal(getHolidayDisplayMeta(resolved['2026-12-14']).badgeLabel, 'FESTIVO LOCAL');
  assert.equal(getHolidayDisplayMeta(resolved['2026-12-15']).badgeLabel, 'LIBRE DISPOSICIÓN');

  // Semana de Navidad 2026 (21 al 25 dic) con 23 dic lectivo y 24-25 no lectivos -> 3 días lectivos
  const decWeeks = getMonthSchoolWeeks(2026, 11);
  const xmasWeekInfo = decWeeks.find((w) => w.mondayKey === '2026-12-21');
  assert.ok(xmasWeekInfo, 'Debe existir la semana del 21 al 25 de diciembre de 2026');

  const sampleDay = INITIAL_WEEKS[0].days.lunes;
  const menusByDate: Record<string, typeof sampleDay> = {
    '2026-12-21': sampleDay,
    '2026-12-22': sampleDay,
    '2026-12-23': sampleDay,
    // Aunque alguien dejase platos residuales el 24/25, deben excluirse completamente
    '2026-12-24': sampleDay,
    '2026-12-25': sampleDay,
  };

  const builtWeek = buildWeekMenuFromDateMap(xmasWeekInfo, menusByDate, 0, resolved);
  assert.equal(builtWeek.holidayDays?.jueves?.type, 'vacaciones');
  assert.equal(builtWeek.holidayDays?.viernes?.type, 'festivo_nacional');
  assert.equal(builtWeek.days.jueves.primeroId, null);
  assert.equal(builtWeek.days.viernes.primeroId, null);

  // Validador normativo: reconoce 3 días lectivos y 2 excluidos sin alertas falsas de días vacíos
  const validation = validateWeekMenu(
    builtWeek,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    INITIAL_RULES,
    DEFAULT_SCHOOL.diners
  );
  assert.equal(validation.schoolDaysCount, 3);
  assert.equal(validation.holidayCount, 2);
  assert.equal(validation.plannedDays, 3);

  // Explosión de pedidos: excluye automáticamente los días de vacaciones y festivo nacional
  const explosion = calculateProcurementExplosion(
    builtWeek,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    DEFAULT_SCHOOL.diners
  );
  const full5DayWeek = buildWeekMenuFromDateMap(xmasWeekInfo, menusByDate, 0, {});
  const full5DayExplosion = calculateProcurementExplosion(
    full5DayWeek,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    DEFAULT_SCHOOL.diners
  );
  assert.ok(
    Math.abs(explosion.totalCost - full5DayExplosion.totalCost * (3 / 5)) < 0.02,
    'El pedido de 3 días lectivos debe ser exactamente 3/5 del pedido de 5 días idénticos'
  );

  // Exportación de menú (tabla + tarjetas): muestra FESTIVO NACIONAL y VACACIONES diferenciados
  const recMap = new Map(INITIAL_RECIPES.map((r) => [r.id, r]));
  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const tableHtml = renderWeeklyMenuHtml({
    formatId: 'multicolor',
    school,
    weekInfo: xmasWeekInfo,
    weekMenu: builtWeek,
    holidaysByDate: resolved,
    recipesMap: recMap,
    ingredientsMap: ingMap,
  });
  assert.ok(tableHtml.includes('FESTIVO NACIONAL'));
  assert.ok(tableHtml.includes('VACACIONES'));
  assert.ok(tableHtml.includes('ceplus-holiday-nacional'));
  assert.ok(tableHtml.includes('ceplus-holiday-vacaciones'));

  const cardsHtml = renderWeeklyMenuHtml({
    formatId: 'tarjetas-modernas',
    school,
    weekInfo: xmasWeekInfo,
    weekMenu: builtWeek,
    holidaysByDate: resolved,
    recipesMap: recMap,
    ingredientsMap: ingMap,
  });
  assert.ok(cardsHtml.includes('day-card-holiday-nacional'));
  assert.ok(cardsHtml.includes('day-card-holiday-vacaciones'));
});

test('RBAC: standard users cannot access Colegios or Admin, while Superadmin can and loses Empleados access during foreign remote support', () => {
  const standardUser = { id: 'usr-standard-1', role: 'user' as const };
  const superAdmin = { id: 'usr-admin-root', role: 'admin' as const };
  const foreignSession = { targetUserId: 'usr-standard-1' };
  const ownSession = { targetUserId: 'usr-admin-root' };

  // Usuario estándar: bloqueado en 'schools' y 'admin', permitido en 'employees' y resto de módulos
  assert.equal(canAccessModule('schools', standardUser, null), false);
  assert.equal(canAccessModule('admin', standardUser, null), false);
  assert.equal(canAccessModule('employees', standardUser, null), true);
  assert.equal(canAccessModule('planner', standardUser, null), true);

  // Superadmin en su propio espacio: acceso completo
  assert.equal(canAccessModule('schools', superAdmin, null), true);
  assert.equal(canAccessModule('admin', superAdmin, null), true);
  assert.equal(canAccessModule('employees', superAdmin, null), true);
  assert.equal(canAccessModule('employees', superAdmin, ownSession), true);
  assert.equal(isForeignSupportSession(superAdmin, ownSession), false);

  // Superadmin en Modo Soporte Remoto sobre otro usuario: Empleados BLOQUEADO por RGPD
  assert.equal(isForeignSupportSession(superAdmin, foreignSession), true);
  assert.equal(canAccessModule('employees', superAdmin, foreignSession), false);
  assert.equal(canAccessModule('planner', superAdmin, foreignSession), true);
  assert.equal(canAccessModule('schools', superAdmin, foreignSession), true);
  assert.ok(RGPD_EMPLOYEES_BLOCKED_MESSAGE.includes('RGPD'));
});

test('RGPD remote support strips all employee PII in memory and preserves original owner employees intact when saving remote menu edits', async () => {
  const mem = createMemoryStorage();
  setSupabaseDbClientForTests(null);

  const ownerState = structuredClone(INITIAL_STATE);
  const ownerSchool = ownerState.schools[0];
  ownerSchool.name = 'CEIP Privacidad Total';
  ownerSchool.employees = [
    {
      id: 'emp-secret-1',
      fullName: 'Carmen Navarro Ruiz',
      category: 'Cocinero/a',
      hireDate: '2024-09-01',
      dni: '48112233Z',
      phone: '611223344',
      incidents: [
        {
          id: 'inc-secret-1',
          startDate: '2026-11-18',
          type: 'Cita médica',
          notes: 'Revisión cardiología',
          attachments: [
            {
              id: 'att-1',
              fileName: 'justificante-medico.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 1200,
              dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
              uploadedAt: '2026-11-18T09:00:00Z',
            },
          ],
          createdAt: '2026-11-18T09:00:00Z',
        },
      ],
      attachments: [],
    },
  ];
  ownerSchool.auditLogs = [
    {
      id: 'log-emp-1',
      timestamp: '2026-11-18T09:05:00Z',
      author: 'Directora (directora@ceippriv.es)',
      schoolId: ownerSchool.id,
      schoolName: ownerSchool.name,
      scope: 'employees',
      action: 'create',
      entityName: 'Carmen Navarro Ruiz · Cita médica',
      summary: 'Nueva cita médica registrada con justificante',
      details: ['DNI/ID: 48112233Z'],
    },
    {
      id: 'log-plan-1',
      timestamp: '2026-11-17T10:00:00Z',
      author: 'Directora (directora@ceippriv.es)',
      schoolId: ownerSchool.id,
      schoolName: ownerSchool.name,
      scope: 'planner',
      action: 'update',
      entityName: 'Lunes 16 nov',
      summary: 'Primer plato actualizado a Lentejas',
    },
  ];

  const targetUserId = 'usr-owner-rgpd';
  // Guardar empleados exclusivamente a través del servicio dedicado (nunca en el JSON general de colegios)
  await upsertEmployeeRecord({
    authUser: { id: targetUserId },
    schoolId: ownerSchool.id,
    employee: ownerSchool.employees[0],
    isForeignSupportMode: false,
    storageOverride: mem,
  });
  saveUserAppState(targetUserId, ownerState, mem);

  // Verificar que `ceplus_db_*` (JSON general de colegios) NUNCA contiene datos de empleados
  const storedGeneralJson = mem.getItem(getUserDatabaseKey(targetUserId)) ?? '';
  assert.equal(storedGeneralJson.includes('Carmen Navarro Ruiz'), false);
  assert.equal(storedGeneralJson.includes('48112233Z'), false);
  assert.equal(storedGeneralJson.includes('justificante-medico.pdf'), false);
  assert.equal(storedGeneralJson.includes('"employees"'), false);

  const managedUser = {
    id: targetUserId,
    fullName: 'Directora Privacidad',
    email: 'directora@ceippriv.es',
    role: 'user' as const,
    active: true,
    createdAt: '2026-10-01T08:00:00Z',
    schools: [{ id: ownerSchool.id, name: ownerSchool.name, code: ownerSchool.code, city: ownerSchool.city, totalDiners: 185 }],
  };

  // 1. Al cargar para Modo Soporte Remoto, NINGÚN dato de empleados ni logs 'employees' entra en memoria
  const remoteLoaded = loadTargetUserWorkspaceLocal(managedUser, mem);
  assert.equal(remoteLoaded.schools[0].employees?.length, 0);
  assert.equal(
    remoteLoaded.schools[0].auditLogs.some((l) => l.scope === 'employees'),
    false
  );
  const serializedRemote = JSON.stringify(remoteLoaded);
  assert.ok(!serializedRemote.includes('Carmen Navarro Ruiz'));
  assert.ok(!serializedRemote.includes('48112233Z'));
  assert.ok(!serializedRemote.includes('justificante-medico.pdf'));
  assert.ok(serializedRemote.includes('Lentejas'));

  // 2. El Superadmin edita el menú en remoto y guarda -> las fichas de Empleados y logs privados del titular NO se pierden
  const remoteEdited = structuredClone(remoteLoaded);
  remoteEdited.schools[0].menusByDate['2026-12-01'] = {
    primeroId: INITIAL_RECIPES[0].id,
    segundoId: null,
    postreId: null,
  };
  remoteEdited.schools[0].auditLogs.unshift({
    id: 'log-remote-support-1',
    timestamp: '2026-12-01T11:00:00Z',
    author: '[Soporte Admin] Pablo (pablorenzogil@gmail.com)',
    schoolId: ownerSchool.id,
    schoolName: ownerSchool.name,
    scope: 'planner',
    action: 'update',
    entityName: 'Martes 1 dic',
    summary: 'Ajuste de primer plato desde soporte remoto',
  });

  await saveTargetUserWorkspace(targetUserId, remoteEdited, mem);

  // 3. Al recargar como el propio titular, el ajuste remoto se guarda, el JSON general sigue libre de PII de empleados y los empleados aislados siguen 100% intactos
  const reloadedAsOwner = loadTargetUserWorkspaceLocal(managedUser, mem, {
    stripEmployeesForRgpd: false,
  });
  assert.equal(reloadedAsOwner.schools[0].menusByDate['2026-12-01']?.primeroId, INITIAL_RECIPES[0].id);
  assert.equal(
    reloadedAsOwner.schools[0].auditLogs.some((l) => l.scope === 'employees'),
    false
  );
  assert.ok(reloadedAsOwner.schools[0].auditLogs.some((l) => l.id === 'log-remote-support-1'));

  const ownerEmployeesReloaded = await loadEmployeesBySchool(
    { id: targetUserId },
    { isForeignSupportMode: false, storageOverride: mem }
  );
  const ownerList = ownerEmployeesReloaded.employeesBySchool[ownerSchool.id] ?? [];
  assert.equal(ownerList.length, 1);
  assert.equal(ownerList[0].fullName, 'Carmen Navarro Ruiz');
  assert.equal(ownerList[0].dni, '48112233Z');
  assert.equal(ownerList[0].incidents.length, 1);

  // Comprobar también helpers puros directamente
  const strippedDirect = stripEmployeesForRemoteSupport(ownerState);
  assert.equal(strippedDirect.schools[0].employees?.length, 0);
  const remerged = mergeProtectedOwnerEmployees(strippedDirect, ownerState);
  assert.equal(remerged.schools[0].employees?.length, 1);
  assert.ok(remerged.schools[0].auditLogs.some((l) => l.id === 'log-emp-1'));
  const remergedFromStorage = mergeStateWithStoredOwnerEmployees(targetUserId, strippedDirect, mem);
  assert.equal(remergedFromStorage.schools[0].employees?.length, 0);
});

test('RGPD global audit and JSON export strictly exclude all employee-scoped entries', () => {
  const mem = createMemoryStorage();
  const ownerState = structuredClone(INITIAL_STATE);
  ownerState.schools[0].auditLogs = [
    {
      id: 'emp-audit-secret',
      timestamp: '2026-11-20T09:00:00Z',
      author: 'Directora',
      schoolId: ownerState.schools[0].id,
      schoolName: ownerState.schools[0].name,
      scope: 'employees',
      action: 'create',
      entityName: 'Luis Secret DNI 99887766A',
      summary: 'Baja médica confidencial',
    },
    {
      id: 'planner-audit-ok',
      timestamp: '2026-11-20T10:00:00Z',
      author: 'Directora',
      schoolId: ownerState.schools[0].id,
      schoolName: ownerState.schools[0].name,
      scope: 'planner',
      action: 'update',
      entityName: 'Menú viernes',
      summary: 'Cambio de postre a fruta de temporada',
    },
  ];
  saveUserAppState('usr-rgpd-audit', ownerState, mem);

  const cfg = createDefaultGlobalConfig('admin@ceplus.es');
  cfg.adminAuditLogs.push({
    id: 'admin-stray-emp',
    timestamp: '2026-11-20T11:00:00Z',
    author: 'Admin',
    schoolId: 'global',
    schoolName: 'Global',
    scope: 'employees',
    action: 'update',
    entityName: 'Registro residual',
    summary: 'No debería exportarse',
  });

  const storageLike = {
    get length() {
      return mem.store.size;
    },
    key(index: number) {
      return Array.from(mem.store.keys())[index] ?? null;
    },
    getItem: (k: string) => mem.getItem(k),
    setItem: (k: string, v: string) => mem.setItem(k, v),
    removeItem: (k: string) => mem.removeItem(k),
    clear: () => mem.store.clear(),
  } as Storage;

  const globalAudit = collectGlobalAuditEntries(cfg, storageLike);
  assert.equal(globalAudit.some((r) => r.scope === 'employees'), false);
  assert.equal(globalAudit.some((r) => r.entityName.includes('99887766A')), false);
  assert.equal(globalAudit.some((r) => r.id === 'planner-audit-ok'), true);

  const sanitizedCfg = sanitizeGlobalConfigForExport(cfg);
  assert.equal(sanitizedCfg.adminAuditLogs.some((r) => r.scope === 'employees'), false);

  const exportedJson = exportGlobalConfigJson(cfg);
  assert.ok(!exportedJson.includes('admin-stray-emp'));
  assert.ok(!exportedJson.includes('99887766A'));
});

test('employeesService syncs CRUD directly with Supabase public.empleados via auth.uid(), excludes employees from user_data/backups, falls back offline, and performs zero queries during foreign remote support', async () => {
  const mem = createMemoryStorage();
  const authUid = '55555555-5555-4555-8555-555555555555';
  const schoolId = 'school-supabase-1';
  const rowsById = new Map<string, SupabaseEmpleadoRow>();
  const supabaseCalls: Array<{
    op: 'select' | 'upsert' | 'delete';
    table: string;
    detail?: unknown;
  }> = [];
  let simulateOfflineError = false;

  const mockEmpleadosClient: SupabaseEmpleadosClientLike = {
    auth: {
      async getUser() {
        return { data: { user: { id: authUid } }, error: null };
      },
    },
    from(table: string) {
      assert.equal(table, EMPLEADOS_TABLE);
      return {
        select(columns: string) {
          assert.equal(columns, EMPLEADOS_SELECT_COLUMNS);
          return {
            async eq(col: string, val: string) {
              supabaseCalls.push({ op: 'select', table, detail: { col, val } });
              if (simulateOfflineError) {
                return { data: null, error: { message: 'Network offline' } };
              }
              assert.equal(col, 'user_id');
              const matching = Array.from(rowsById.values()).filter(
                (r) => r.user_id === val
              );
              return { data: matching, error: null };
            },
          };
        },
        async upsert(values, options) {
          supabaseCalls.push({
            op: 'upsert',
            table,
            detail: { values, onConflict: options?.onConflict },
          });
          if (simulateOfflineError) {
            return { error: { message: 'Network offline' } };
          }
          const list = Array.isArray(values) ? values : [values];
          for (const row of list) {
            rowsById.set(row.id, structuredClone(row));
          }
          return { error: null };
        },
        delete() {
          return {
            eq(col1: string, val1: string) {
              return {
                async eq(col2: string, val2: string) {
                  supabaseCalls.push({
                    op: 'delete',
                    table,
                    detail: { [col1]: val1, [col2]: val2 },
                  });
                  if (simulateOfflineError) {
                    return { error: { message: 'Network offline' } };
                  }
                  for (const [id, row] of Array.from(rowsById.entries())) {
                    const match1 =
                      (col1 === 'id' && row.id === val1) ||
                      (col1 === 'colegio_id' && row.colegio_id === val1);
                    const match2 = col2 === 'user_id' && row.user_id === val2;
                    if (match1 && match2) {
                      rowsById.delete(id);
                    }
                  }
                  return { error: null };
                },
              };
            },
          };
        },
      };
    },
  };

  // Verificar también que `user_data` (JSON general de colegios) nunca recibe `employees`
  let lastUserDataUpsert: unknown = null;
  const mockUserDataClient: SupabaseUserDataClientLike = {
    from(table: string) {
      assert.equal(table, 'user_data');
      return {
        select() {
          return {
            eq() {
              return {
                async single() {
                  return { data: null, error: { code: 'PGRST116', message: '0 rows' } };
                },
              };
            },
          };
        },
        async upsert(values) {
          lastUserDataUpsert = values.data;
          return { error: null };
        },
      };
    },
  };

  setSupabaseEmployeesClientForTests(mockEmpleadosClient);
  setSupabaseDbClientForTests(mockUserDataClient);

  try {
    const empId = generateEmployeeId();
    assert.match(
      empId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );

    const newEmp = {
      id: empId,
      fullName: 'Elena Vargas López',
      dni: '77665544K',
      phone: '699887766',
      category: 'Cocinero/a' as const,
      hireDate: '2025-09-01',
      incidents: [],
      attachments: [
        {
          id: 'att-pdf-1',
          fileName: 'contrato.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 2400,
          dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
          uploadedAt: '2025-09-01T08:00:00Z',
        },
        {
          id: 'att-xss-blocked',
          fileName: 'evil.html',
          mimeType: 'text/html',
          sizeBytes: 100,
          dataUrl: 'data:text/html;base64,PHNjcmlwdD48L3NjcmlwdD4=',
          uploadedAt: '2025-09-01T08:00:00Z',
        },
      ],
    };

    // 1. Mapeo exacto de las 10 columnas de `public.empleados` + saneo de adjuntos
    const mappedRow = mapEmployeeToSupabaseRow(newEmp, authUid, schoolId);
    assert.deepEqual(Object.keys(mappedRow).sort(), [
      'adjuntos',
      'categoria',
      'colegio_id',
      'dni',
      'fecha_alta',
      'id',
      'incidencias',
      'nombre',
      'telefono',
      'user_id',
    ]);
    assert.equal(mappedRow.adjuntos.length, 1);
    assert.equal(mappedRow.adjuntos[0].fileName, 'contrato.pdf');
    const roundTrip = mapSupabaseRowToEmployee(mappedRow);
    assert.equal(roundTrip?.schoolId, schoolId);
    assert.equal(roundTrip?.employee.fullName, 'Elena Vargas López');

    // 2. Alta de empleado -> sincroniza con `public.empleados` usando `auth.uid()`
    const addRes = await upsertEmployeeRecord({
      authUser: { id: 'client-fallback-ignored' },
      schoolId,
      employee: newEmp,
      isForeignSupportMode: false,
      storageOverride: mem,
    });
    assert.equal(addRes.ok, true);
    assert.equal(addRes.source, 'supabase');
    assert.equal(rowsById.get(empId)?.user_id, authUid);
    assert.equal(rowsById.get(empId)?.colegio_id, schoolId);

    // 3. Edición + nueva cita médica con justificante -> upsert inmediato en `public.empleados`
    const updatedEmp = {
      ...newEmp,
      phone: '611000222',
      incidents: [
        {
          id: 'inc-med-1',
          startDate: '2026-12-03',
          type: 'Cita médica' as const,
          notes: 'Analítica anual',
          attachments: [
            {
              id: 'att-just-1',
              fileName: 'justificante.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 1500,
              dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
              uploadedAt: '2026-12-03T10:00:00Z',
            },
          ],
          createdAt: '2026-12-03T10:00:00Z',
        },
      ],
    };
    const editRes = await upsertEmployeeRecord({
      authUser: { id: authUid },
      schoolId,
      employee: updatedEmp,
      isForeignSupportMode: false,
      storageOverride: mem,
    });
    assert.equal(editRes.ok, true);
    assert.equal(rowsById.get(empId)?.telefono, '611000222');
    assert.equal(rowsById.get(empId)?.incidencias.length, 1);
    assert.equal(rowsById.get(empId)?.incidencias[0].type, 'Cita médica');

    // 4. Lectura desde `public.empleados` filtrada por `auth.uid()`
    const loadRes = await loadEmployeesBySchool(
      { id: authUid },
      { isForeignSupportMode: false, storageOverride: mem }
    );
    assert.equal(loadRes.source, 'supabase');
    assert.equal(loadRes.employeesBySchool[schoolId]?.length, 1);
    assert.equal(loadRes.employeesBySchool[schoolId]?.[0].incidents.length, 1);

    // 5. Modo sin conexión (error de red) -> fallback transparente al respaldo local aislado `ceplus_empleados_<uid>`
    simulateOfflineError = true;
    const offlineLoad = await loadEmployeesBySchool(
      { id: authUid },
      { isForeignSupportMode: false, storageOverride: mem }
    );
    assert.equal(offlineLoad.source, 'local');
    assert.equal(offlineLoad.employeesBySchool[schoolId]?.[0].fullName, 'Elena Vargas López');
    assert.ok(mem.getItem(getLocalEmployeesBackupKey(authUid))?.includes('Elena Vargas López'));
    assert.equal(loadLocalEmployeesBackup(authUid, mem)[schoolId]?.length, 1);
    simulateOfflineError = false;

    // 6. RGPD estricto en Modo Soporte Remoto: CERO consultas a `public.empleados` en lectura y escritura
    const callsBeforeSupport = supabaseCalls.length;
    const supportLoad = await loadEmployeesBySchool(
      { id: authUid },
      { isForeignSupportMode: true, storageOverride: mem }
    );
    const supportUpsert = await upsertEmployeeRecord({
      authUser: { id: authUid },
      schoolId,
      employee: updatedEmp,
      isForeignSupportMode: true,
      storageOverride: mem,
    });
    const supportDelete = await deleteEmployeeRecord({
      authUser: { id: authUid },
      schoolId,
      employeeId: empId,
      isForeignSupportMode: true,
      storageOverride: mem,
    });
    assert.equal(supportLoad.source, 'blocked_rgpd');
    assert.deepEqual(supportLoad.employeesBySchool, {});
    assert.equal(supportUpsert.ok, false);
    assert.equal(supportUpsert.source, 'blocked_rgpd');
    assert.equal(supportDelete.ok, false);
    assert.equal(supportDelete.source, 'blocked_rgpd');
    assert.equal(
      supabaseCalls.length,
      callsBeforeSupport,
      'En Modo Soporte Remoto NO debe ejecutarse ninguna consulta a public.empleados'
    );

    // 7. JSON general de colegios (`user_data.data` y `ceplus_db_*`) NUNCA contiene empleados
    const stateWithAttemptedEmployees = structuredClone(INITIAL_STATE);
    stateWithAttemptedEmployees.schools[0].employees = [updatedEmp];
    assert.equal(
      'employees' in stripEmployeesFromPersistedAppState(stateWithAttemptedEmployees).schools[0],
      false
    );
    await saveCloudUserAppState(authUid, stateWithAttemptedEmployees, mem);
    const cloudPayloadStr = JSON.stringify(lastUserDataUpsert);
    const localDbStr = mem.getItem(getUserDatabaseKey(authUid)) ?? '';
    assert.equal(cloudPayloadStr.includes('Elena Vargas'), false);
    assert.equal(cloudPayloadStr.includes('77665544K'), false);
    assert.equal(cloudPayloadStr.includes('"employees"'), false);
    assert.equal(localDbStr.includes('Elena Vargas'), false);
    assert.equal(localDbStr.includes('"employees"'), false);

    // 8. Eliminación de empleado y limpieza por colegio en `public.empleados`
    const delRes = await deleteEmployeeRecord({
      authUser: { id: authUid },
      schoolId,
      employeeId: empId,
      isForeignSupportMode: false,
      storageOverride: mem,
    });
    assert.equal(delRes.ok, true);
    assert.equal(delRes.source, 'supabase');
    assert.equal(rowsById.size, 0);

    // Reinsertar y borrar todos los empleados del colegio
    await upsertEmployeeRecord({
      authUser: { id: authUid },
      schoolId,
      employee: updatedEmp,
      isForeignSupportMode: false,
      storageOverride: mem,
    });
    assert.equal(rowsById.size, 1);
    const delSchoolRes = await deleteSchoolEmployeesRecords({
      authUser: { id: authUid },
      schoolId,
      isForeignSupportMode: false,
      storageOverride: mem,
    });
    assert.equal(delSchoolRes.ok, true);
    assert.equal(rowsById.size, 0);
  } finally {
    setSupabaseEmployeesClientForTests(null);
    setSupabaseDbClientForTests(null);
  }
});

test('employeeUtils real-time elapsed-to-today attendance excludes weekends, Spanish school calendar vacations/holidays, and future incidents', () => {
  const cutoffDate = new Date(2026, 11, 14); // Lunes 14 de diciembre de 2026
  const formatted = formatLongSpanishDate(cutoffDate);
  assert.ok(formatted.includes('14'));
  assert.ok(formatted.toLowerCase().includes('diciembre'));
  assert.ok(formatted.includes('2026'));

  const schoolWithLocalHoliday = {
    ...DEFAULT_SCHOOL,
    calendarConfig: createDefaultSchoolCalendarConfig(),
    holidaysByDate: {
      '2026-11-09': { type: 'festivo' as const, reason: 'Fiesta local' },
    },
  };
  const effectiveHolidays = resolveSchoolHolidaysForYears(schoolWithLocalHoliday, [2026, 2027]);

  // Del 1 sep al 14 dic 2026 hay 75 días L-V; restando Verano (1-7 sep = 5 L-V), 12 oct (L), 9 nov (L local), 8 dic (M) -> 67 días lectivos reales
  const elapsedNoHolidays = getElapsedSchoolYearWorkingDays(cutoffDate, {}, 365);
  const elapsedReal = getElapsedSchoolYearWorkingDays(cutoffDate, effectiveHolidays, 365);
  assert.equal(elapsedNoHolidays, 75);
  assert.equal(elapsedReal, 67);

  const emp = normalizeEmployeesList([
    {
      id: 'emp-realtime-1',
      fullName: 'Marta Real',
      category: 'Cocinero/a',
      hireDate: '2026-09-01',
      phone: '600999888',
      attachments: [],
      incidents: [
        {
          id: 'inc-past-1',
          startDate: '2026-10-05',
          endDate: '2026-10-06',
          type: 'Falta no justificada',
          notes: '2 días',
          attachments: [],
          createdAt: '2026-10-06T09:00:00Z',
        },
        {
          id: 'inc-spanning-cutoff',
          startDate: '2026-12-14',
          endDate: '2026-12-16',
          type: 'Falta justificada',
          notes: 'Parte que cruza la fecha de corte (solo cuenta el 14 dic hasta hoy)',
          attachments: [],
          createdAt: '2026-12-14T08:00:00Z',
        },
        {
          id: 'inc-future-ignored',
          startDate: '2026-12-21',
          endDate: '2026-12-22',
          type: 'Falta no justificada',
          notes: 'Futura: no debe restar hasta hoy',
          attachments: [],
          createdAt: '2026-12-14T08:00:00Z',
        },
        {
          id: 'inc-med-past',
          startDate: '2026-11-20',
          type: 'Cita médica',
          notes: 'Especialista',
          attachments: [],
          createdAt: '2026-11-20T09:00:00Z',
        },
      ],
    },
  ])[0];

  const realtimeSummary = calculateEmployeeAttendance(emp, {
    baseMode: 'elapsed',
    holidaysByDate: effectiveHolidays,
    referenceDate: cutoffDate,
  });

  // Base = 67 días lectivos reales hasta hoy (NO 175 días del curso completo)
  assert.equal(realtimeSummary.baseWorkingDays, 67);
  assert.equal(realtimeSummary.unjustifiedDays, 2); // Futura 21-22 dic excluida
  assert.equal(realtimeSummary.justifiedDays, 1); // Rango 14-16 dic acotado hasta 14 dic
  assert.equal(realtimeSummary.totalAbsenceDays, 3);
  assert.equal(realtimeSummary.medicalAppointmentsCount, 1);
  // (67 - 3) / 67 = 95.522... -> 95.5%
  assert.equal(realtimeSummary.attendancePercent, 95.5);
});

test('recipeImportUtils infers & persists productType, computes unified mean+10% grams, and single average dish cost', () => {
  // Clasificación automática de tipo de producto
  assert.equal(inferProductType('Pechuga de pollo', 'Carne blanca'), 'Carne');
  assert.equal(inferProductType('Filete de merluza', 'Pescado blanco'), 'Pescado');
  assert.equal(inferProductType('Pimentón dulce de la Vera', 'Verdura'), 'Especias');
  assert.equal(inferProductType('Aceite de oliva virgen extra', 'Grasa'), 'Aceite/Condimento');
  assert.equal(inferProductType('Macarrones integrales', 'Cereal/Patata'), 'Cereal/Pasta');
  assert.equal(inferProductType('Lenteja pardina', 'Legumbre'), 'Legumbre');
  assert.equal(inferProductType('Zanahoria fresca', 'Verdura'), 'Verdura');
  assert.equal(inferProductType('Manzana Golden', 'Fruta'), 'Fruta');
  assert.equal(inferProductType('Leche entera', 'Lácteo'), 'Lácteo');
  // Respetar selección explícita editada por el usuario
  assert.equal(inferProductType('Caldo especial', 'Verdura', 'Especias'), 'Especias');

  // Cálculo silencioso de gramaje unificado: media(Inf, P1, P2) * 1.10 redondeado al entero
  assert.equal(
    computeUnifiedPortionGrams({ infantil: 45, primaria1: 60, primaria2: 75 }),
    66
  ); // media = 60 -> 60 * 1.1 = 66
  assert.equal(
    computeUnifiedPortionGrams({ infantil: 60, primaria1: 75, primaria2: 90 }),
    83
  ); // media = 75 -> 75 * 1.1 = 82.5 -> 83

  const draft = {
    tempId: 'draft-unified-1',
    sourceDishName: 'Pollo al pimentón con arroz',
    name: 'Pollo al pimentón con arroz',
    course: 'Segundo' as const,
    mainGroup: 'Carne blanca' as const,
    technique: 'Guiso' as const,
    steps: 'Cocinar el pollo con pimentón y acompañar con arroz.',
    appccNotes: 'Centro >= 75 °C.',
    selected: true,
    ingredients: [
      {
        name: 'Contramuslo de pollo deshuesado',
        grams: { infantil: 60, primaria1: 75, primaria2: 90 }, // unified = 83g
        unit: 'kg' as const,
        estimatedPricePerUnit: 6.0, // 0% merma -> 6.00 €/kg -> 0.083 * 6 = 0.498 €
        wastePercent: 0,
        nutritionalGroup: 'Carne blanca' as const,
        season: 'Todo el año' as const,
        allergens: [],
      },
      {
        name: 'Pimentón dulce ahumado',
        grams: { infantil: 2, primaria1: 3, primaria2: 4 }, // media 3 -> 3.3 -> 3g
        unit: 'kg' as const,
        estimatedPricePerUnit: 12.0, // 0% merma -> 0.003 * 12 = 0.036 €
        wastePercent: 0,
        nutritionalGroup: 'Verdura' as const,
        productType: 'Especias' as const,
        season: 'Todo el año' as const,
        allergens: [],
      },
    ],
  };

  const stats = computeDraftUnifiedStats(draft, []);
  // 0.498 + 0.036 = 0.534 €
  assert.ok(Math.abs(stats.averageCost - 0.534) < 0.0001);

  const commit = buildRecipeImportCommit([draft], [], 1700000000000);
  assert.equal(commit.newIngredients.length, 2);
  assert.equal(commit.newIngredients[0].productType, 'Carne');
  assert.equal(commit.newIngredients[1].productType, 'Especias');
});

test('calculateUnifiedRecipeBreakdown & default technical sheet unify grams (+10% silent), average cost, allergen wording, and centered header date', () => {
  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const recipe = INITIAL_RECIPES.find((r) => r.id === 'rec-croquetas-merluza');
  assert.ok(recipe, 'Seed recipe exists');

  assert.equal(
    calculateUnifiedPortionGrams({ infantil: 45, primaria1: 60, primaria2: 75 }),
    66
  );

  const breakdown = calculateUnifiedRecipeBreakdown(
    recipe,
    ingMap,
    DEFAULT_SCHOOL.diners
  );
  assert.equal(breakdown.lines.length, recipe.ingredients.length);
  assert.ok(breakdown.totalDiners > 0);
  assert.ok(breakdown.costPerServing > 0);
  assert.ok(breakdown.totalNetGrams > 0);

  // La suma de costes unificados por ingrediente coincide con coste total / comensales
  const sumLinesCost = breakdown.lines.reduce((acc, l) => acc + l.costPerServing, 0);
  assert.ok(Math.abs(sumLinesCost - breakdown.costPerServing) < 0.000001);
  assert.ok(
    Math.abs(
      breakdown.totalCostForDiners / breakdown.totalDiners - breakdown.costPerServing
    ) < 0.000001
  );

  // Cada línea usa el gramaje unificado silencioso (media * 1.10 redondeada)
  breakdown.lines.forEach((line, index) => {
    const rawLine = recipe.ingredients[index];
    assert.equal(line.ingredientId, rawLine.ingredientId);
    assert.equal(line.unifiedNetGrams, calculateUnifiedPortionGrams(rawLine.grams));
  });

  // Renderizado con la plantilla por defecto
  const rendered = renderTechnicalSheetHtml({
    templateHtml: DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML,
    recipe,
    ingredientsMap: ingMap,
    school: DEFAULT_SCHOOL,
    referenceDate: FIXED_DATE,
  });

  // Caja de fecha centrada horizontal y verticalmente
  assert.ok(rendered.includes('align-items: center;'));
  assert.ok(rendered.includes('justify-content: center;'));
  assert.ok(rendered.includes('text-align: center;'));

  // Doble gramaje (1 ración y total centro), cabecera con comensales y CERO costes en la ficha técnica de cocina
  const totalDiners = getSchoolTotalDiners(DEFAULT_SCHOOL);
  assert.ok(rendered.includes('<th class="num">Gramaje (1 ración)</th>'));
  assert.ok(rendered.includes(`<th class="num">Total centro (${totalDiners} raciones)</th>`));
  assert.ok(rendered.includes(`Comensales del centro: ${totalDiners} raciones`));
  assert.ok(rendered.includes('Alérgenos presentes en el plato'));
  assert.ok(!rendered.includes('Coste medio por plato'));
  assert.ok(!rendered.includes('Coste por ración'));
  assert.ok(!rendered.includes('€'));
  assert.ok(!rendered.includes('Infantil (3–5'));
  assert.ok(!rendered.includes('Primaria 1 (6–9'));
  assert.ok(!rendered.includes('Primaria 2 (10–12'));
  assert.ok(!rendered.includes('Inf. (g)'));
  assert.ok(!rendered.includes('P1 (g)'));
  assert.ok(!rendered.includes('P2 (g)'));
  assert.ok(!rendered.includes('+10%'));
  assert.ok(!rendered.includes('1.10'));
});

test('schoolInitialMenuImport places dated menus on exact dates, undated menus on previous week working days, and creates recipes + ingredients with productType', () => {
  // 1. Menú CON fechas explícitas (pasadas y futuras + festivo)
  const datedDoc = {
    fileName: 'menu-otono.pdf',
    summary: 'Menú escolar con fechas',
    hasExplicitDates: true,
    days: [
      {
        date: '2026-10-05',
        dayOfWeek: 'lunes' as const,
        primero: 'Lentejas estofadas con verduras', // Existe en INITIAL_RECIPES -> reutilizar
        segundo: 'Albóndigas de pavo en salsa de almendras', // Nuevo plato
        postre: 'Manzana Golden', // Existe en INITIAL_RECIPES o similar -> verificar
      },
      {
        date: '2026-10-12',
        dayOfWeek: 'lunes' as const,
        isHoliday: true,
        holidayReason: 'Fiesta Nacional',
      },
      {
        date: '2027-01-12',
        dayOfWeek: 'martes' as const,
        primero: 'Crema de boniato y cúrcuma', // Nuevo plato
        segundo: 'Albóndigas de pavo en salsa de almendras', // Repetido en el documento -> crear una sola vez
        postre: 'Yogur natural',
      },
    ],
  };

  const { pending, reusedCount } = collectUniqueDishesToGenerate(
    datedDoc.days,
    INITIAL_RECIPES
  );
  assert.ok(reusedCount >= 1, 'Reuses existing seed recipe (Lentejas)');
  assert.equal(
    pending.filter((p) => p.dishName.includes('Albóndigas de pavo')).length,
    1,
    'Deduplicates repeated new dish across multiple days'
  );

  const generatedDrafts = [
    {
      tempId: 'd-alb',
      sourceDishName: 'Albóndigas de pavo en salsa de almendras',
      name: 'Albóndigas de pavo en salsa de almendras',
      course: 'Segundo' as const,
      mainGroup: 'Carne blanca' as const,
      technique: 'Guiso' as const,
      steps: '1. Formar albóndigas y hornear.\n2. Guisar con salsa suave de almendras.',
      appccNotes: 'Centro >= 75 °C.',
      selected: true,
      ingredients: [
        {
          name: 'Carne picada de pavo',
          grams: { infantil: 50, primaria1: 65, primaria2: 80 },
          unit: 'kg' as const,
          estimatedPricePerUnit: 7.4,
          wastePercent: 0,
          nutritionalGroup: 'Carne blanca' as const,
          productType: 'Carne' as const,
          season: 'Todo el año' as const,
          allergens: [],
        },
        {
          name: 'Almendra molida natural',
          grams: { infantil: 8, primaria1: 10, primaria2: 12 },
          unit: 'kg' as const,
          estimatedPricePerUnit: 11.5,
          wastePercent: 0,
          nutritionalGroup: 'Grasa' as const,
          season: 'Todo el año' as const,
          allergens: ['frutos_cascara' as const],
        },
      ],
    },
    {
      tempId: 'd-bon',
      sourceDishName: 'Crema de boniato y cúrcuma',
      name: 'Crema de boniato y cúrcuma',
      course: 'Primero' as const,
      mainGroup: 'Verdura' as const,
      technique: 'Guiso' as const,
      steps: '1. Cocer boniato y cebolla.\n2. Triturar con cúrcuma y AOVE.',
      appccNotes: 'Mantenimiento >= 65 °C.',
      selected: true,
      ingredients: [
        {
          name: 'Boniato fresco',
          grams: { infantil: 90, primaria1: 120, primaria2: 150 },
          unit: 'kg' as const,
          estimatedPricePerUnit: 1.95,
          wastePercent: 18,
          nutritionalGroup: 'Verdura' as const,
          season: 'Otoño/Invierno' as const,
          allergens: [],
        },
        {
          name: 'Cúrcuma molida',
          grams: { infantil: 1, primaria1: 1, primaria2: 2 },
          unit: 'kg' as const,
          estimatedPricePerUnit: 14.0,
          wastePercent: 0,
          nutritionalGroup: 'Verdura' as const,
          season: 'Todo el año' as const,
          allergens: [],
        },
      ],
    },
  ];

  const datedCommit = buildSchoolInitialMenuImportCommit({
    extractedDoc: datedDoc,
    generatedDrafts,
    existingRecipes: INITIAL_RECIPES,
    existingIngredients: INITIAL_INGREDIENTS,
    referenceDate: FIXED_DATE,
    idTimestamp: 1700001000000,
  });

  assert.equal(datedCommit.usedPreviousWeekFallback, false);
  assert.equal(datedCommit.plannedDaysCount, 2);
  assert.equal(datedCommit.menusByDate['2026-10-05']?.primeroId, 'rec-lentejas');
  assert.ok(datedCommit.menusByDate['2026-10-05']?.segundoId);
  assert.equal(
    datedCommit.menusByDate['2026-10-05']?.segundoId,
    datedCommit.menusByDate['2027-01-12']?.segundoId
  );
  assert.equal(datedCommit.holidaysByDate['2026-10-12']?.reason, 'Fiesta Nacional');
  assert.equal(datedCommit.newRecipes.length, 2);

  // Verificar creación automática de ingredientes con Tipo de producto y precio estimado
  const pavoIng = datedCommit.newIngredients.find((i) => i.name === 'Carne picada de pavo');
  const curcumaIng = datedCommit.newIngredients.find((i) => i.name === 'Cúrcuma molida');
  assert.equal(pavoIng?.productType, 'Carne');
  assert.equal(pavoIng?.isEstimatedPrice, true);
  assert.equal(curcumaIng?.productType, 'Especias');
  assert.equal(curcumaIng?.isEstimatedPrice, true);

  // 2. Menú SIN fechas -> días lectivos de la semana inmediatamente anterior
  // FIXED_DATE es miércoles 25 nov 2026 -> semana anterior = 16 al 20 nov 2026
  const prevWeekKeys = getPreviousSchoolWeekDateKeys(FIXED_DATE);
  assert.deepEqual(prevWeekKeys, [
    '2026-11-16',
    '2026-11-17',
    '2026-11-18',
    '2026-11-19',
    '2026-11-20',
  ]);

  const undatedDoc = {
    fileName: 'menu-semanal-sin-fechas.pdf',
    summary: 'Menú semanal estándar',
    hasExplicitDates: false,
    days: [
      { dayOfWeek: 'lunes' as const, primero: 'Lentejas estofadas con verduras', segundo: 'Pollo asado', postre: 'Manzana' },
      { dayOfWeek: 'martes' as const, primero: 'Crema de calabaza', segundo: 'Merluza al horno', postre: 'Pera' },
      { dayOfWeek: 'miercoles' as const, primero: 'Arroz tres delicias', segundo: 'Tortilla francesa', postre: 'Plátano' },
      { dayOfWeek: 'jueves' as const, primero: 'Macarrones boloñesa', segundo: 'Pavo a la plancha', postre: 'Mandarina' },
      { dayOfWeek: 'viernes' as const, primero: 'Garbanzos con espinacas', segundo: 'Salmón al horno', postre: 'Yogur' },
    ],
  };

  const resolvedUndated = resolveExtractedMenuDayDates(undatedDoc, FIXED_DATE);
  assert.equal(resolvedUndated.usedPreviousWeekFallback, true);
  assert.deepEqual(
    resolvedUndated.placements.map((p) => p.dateKey),
    ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20']
  );

  // 3. Menú sin fechas ni nombres de día cuando la semana anterior tiene festivo nacional (8 dic 2026)
  // Referencia: martes 15 dic 2026 -> semana anterior: 7..11 dic (8 dic festivo -> lectivos: 7, 9, 10, 11)
  const unlabeledUndated = {
    fileName: 'menu-4-dias.txt',
    summary: '4 días lectivos',
    hasExplicitDates: false,
    days: [
      { primero: 'Día 1 P' },
      { primero: 'Día 2 P' },
      { primero: 'Día 3 P' },
      { primero: 'Día 4 P' },
    ],
  };
  const resolvedDec = resolveExtractedMenuDayDates(
    unlabeledUndated,
    new Date(2026, 11, 15)
  );
  assert.equal(resolvedDec.usedPreviousWeekFallback, true);
  assert.deepEqual(
    resolvedDec.placements.map((p) => p.dateKey),
    ['2026-12-07', '2026-12-09', '2026-12-10', '2026-12-11']
  );
});

test('extractSchoolMenuFromDocument routes via /api/gemini and normalizes dated and undated menu documents', async () => {
  const calledUrls: string[] = [];
  setGeminiServiceTestOverrides({
    isPreview: false,
    fetchImpl: (async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return new Response(
        JSON.stringify({
          text: JSON.stringify({
            summary: 'Menú semanal de comedor escolar',
            hasExplicitDates: false,
            days: [
              {
                date: '',
                dayOfWeek: 'Lunes',
                primero: 'Lentejas estofadas con verduras',
                segundo: 'Merluza al horno con ensalada',
                postre: 'Manzana fresca',
              },
              {
                date: '',
                dayOfWeek: 'Martes',
                primero: 'Macarrones con tomate casero',
                segundo: 'Pechuga de pollo a la plancha',
                postre: 'Yogur natural',
              },
            ],
          }),
        }),
        { status: 200 }
      );
    }) as typeof fetch,
  });

  try {
    const extracted = await extractSchoolMenuFromDocument({
      fileName: 'menu-ejemplo.txt',
      schoolName: 'CEIP Costa Sur',
      mimeType: 'text/plain',
      textContent: 'Lunes: Lentejas, Merluza, Manzana\nMartes: Macarrones, Pollo, Yogur',
    });

    assert.equal(calledUrls[0], GEMINI_PROXY_ENDPOINT);
    assert.equal(extracted.hasExplicitDates, false);
    assert.equal(extracted.days.length, 2);
    assert.equal(extracted.days[0].dayOfWeek, 'lunes');
    assert.equal(extracted.days[0].primero, 'Lentejas estofadas con verduras');
    assert.equal(extracted.days[1].dayOfWeek, 'martes');
    assert.equal(extracted.days[1].postre, 'Yogur natural');
  } finally {
    setGeminiServiceTestOverrides(null);
  }
});

test('standardized technical sheet pins school logo top-left, resolves 2-option selector cleanly, and upgrades legacy defaults', () => {
  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const sampleRecipe = INITIAL_RECIPES[0];

  // 1. La plantilla estándar incluye recuadro fijo de logotipo arriba a la izquierda, fecha centrada y bloque unificado
  const schoolWithLogo = {
    ...DEFAULT_SCHOOL,
    name: 'CEIP Nueva Esperanza',
    logoDataUrl:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  };
  const renderedWithLogo = renderTechnicalSheetHtml({
    templateHtml: DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML,
    recipe: sampleRecipe,
    ingredientsMap: ingMap,
    school: schoolWithLogo,
    referenceDate: FIXED_DATE,
  });

  assert.ok(renderedWithLogo.includes('.header-logo {'));
  assert.ok(renderedWithLogo.includes('width: 64px;'));
  assert.ok(renderedWithLogo.includes('height: 64px;'));
  assert.ok(renderedWithLogo.includes('flex-shrink: 0;'));
  assert.ok(renderedWithLogo.includes('class="ceplus-logo-frame"'));
  assert.ok(renderedWithLogo.includes('width="54" height="54"'));
  assert.ok(renderedWithLogo.includes('data:image/png;base64,'));
  assert.ok(renderedWithLogo.includes('Gramaje (1 ración)'));
  assert.ok(renderedWithLogo.includes(`Total centro (${getSchoolTotalDiners(schoolWithLogo)} raciones)`));
  assert.ok(!renderedWithLogo.includes('Coste medio por plato'));
  assert.ok(!renderedWithLogo.includes('€'));
  assert.ok(renderedWithLogo.includes('Alérgenos presentes en el plato'));
  assert.ok(renderedWithLogo.includes('25/11/2026'));

  // 2. Sin logotipo personalizado, el emblema CEPlus queda igualmente encuadrado en el marco fijo
  const renderedFallback = renderTechnicalSheetHtml({
    templateHtml: DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML,
    recipe: sampleRecipe,
    ingredientsMap: ingMap,
    school: { ...DEFAULT_SCHOOL, logoDataUrl: undefined },
    referenceDate: FIXED_DATE,
  });
  assert.ok(renderedFallback.includes('class="ceplus-logo-frame"'));
  assert.ok(renderedFallback.includes('aria-label="CEPlus"'));

  // 3. Selector de 2 opciones: permite alternar entre ficha técnica importada y ficha técnica de CEPlus sin perder el modelo
  const importedModelHtml =
    '<!DOCTYPE html><html><body><header>{{logo_colegio}}<h1>MODELO OFICIAL JUNTA — {{nombre_plato}}</h1></header>{{tabla_ingredientes}}</body></html>';
  const importedActive = resolveEffectiveTechnicalSheetHtml({
    name: 'Modelo Oficial Junta',
    sourceFileName: 'ficha-oficial.pdf',
    updatedAt: '2026-12-15T10:00:00Z',
    html: importedModelHtml,
    isCustom: true,
    useStandard: false,
  });
  assert.equal(importedActive.isUsingImportedModel, true);
  assert.equal(importedActive.activeTemplateName, 'Modelo Oficial Junta');
  assert.equal(importedActive.html, importedModelHtml);

  const switchedToStandard = resolveEffectiveTechnicalSheetHtml({
    name: 'Modelo Oficial Junta',
    sourceFileName: 'ficha-oficial.pdf',
    updatedAt: '2026-12-15T10:00:00Z',
    html: importedModelHtml,
    isCustom: true,
    useStandard: true,
  });
  assert.equal(switchedToStandard.isUsingImportedModel, false);
  assert.equal(switchedToStandard.activeTemplateName, 'Ficha técnica de CEPlus');
  assert.equal(switchedToStandard.html, DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML);

  // 4. Plantilla estándar heredada (con costes o sin doble gramaje) se actualiza automáticamente al estándar global
  const legacyDefault =
    '<!DOCTYPE html><html><body><div>Ficha Técnica de Plato y Escandallo</div><div>Coste medio por plato / ración</div><div>CEPlus — Comedores Escolares Plus</div></body></html>';
  assert.equal(isLegacyStandardTechnicalSheetHtml(legacyDefault), true);
  assert.equal(
    isLegacyStandardTechnicalSheetHtml(DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML),
    false
  );
  const upgraded = resolveEffectiveTechnicalSheetHtml(undefined, legacyDefault);
  assert.equal(upgraded.html, DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML);

  const normalizedCfg = normalizeGlobalConfig({
    masterCatalog: {
      defaultTechnicalSheetHtml: legacyDefault,
    },
  });
  assert.equal(
    normalizedCfg.masterCatalog.defaultTechnicalSheetHtml,
    DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML
  );
});

test('formatKitchenWeight and native Word .docx export embed PNG logo binary, show double gramaje, and omit all costs', async () => {
  // 1. Formateo de pesos de cocina (<1000 g en gramos, >=1000 g en kg con 2 decimales)
  assert.equal(formatKitchenWeight(85), '85 g');
  assert.equal(formatKitchenWeight(999), '999 g');
  assert.equal(formatKitchenWeight(1000), '1,00 kg');
  assert.equal(formatKitchenWeight(12750), '12,75 kg');

  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const sampleRecipe = INITIAL_RECIPES[0];
  const pngLogoDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const school = {
    ...DEFAULT_SCHOOL,
    name: 'CEIP Cocina Real',
    diners: { infantil: 50, primaria1: 50, primaria2: 50 }, // 150 raciones
    logoDataUrl: pngLogoDataUrl,
  };

  const logoRaster = await rasterizeLogoToPngBytes(school.logoDataUrl);
  // Firma mágica PNG (\x89PNG\r\n\x1a\n)
  assert.equal(logoRaster.bytes[0], 0x89);
  assert.equal(logoRaster.bytes[1], 0x50);
  assert.equal(logoRaster.bytes[2], 0x4e);
  assert.equal(logoRaster.bytes[3], 0x47);

  const docxBytes = await buildTechnicalSheetDocxBytes({
    recipe: sampleRecipe,
    school,
    ingredientsMap: ingMap,
    logoPngBytes: logoRaster.bytes,
    referenceDate: FIXED_DATE,
  });

  // Archivo .docx válido es un archivo ZIP (firma PK\x03\x04) con contenido binario sustancial
  assert.equal(docxBytes[0], 0x50);
  assert.equal(docxBytes[1], 0x4b);
  assert.equal(docxBytes[2], 0x03);
  assert.equal(docxBytes[3], 0x04);
  assert.ok(docxBytes.byteLength > 2000);

  // Comprobar que el ZIP contiene la imagen incrustada en word/media/*.png y el documento XML
  const rawBinaryStr = Buffer.from(docxBytes).toString('latin1');
  assert.ok(rawBinaryStr.includes('word/document.xml'));
  assert.ok(rawBinaryStr.includes('word/media/'));
  assert.ok(rawBinaryStr.includes('.png'));

  // Descomprimir word/document.xml desde el ZIP para verificar doble gramaje, comensales y ausencia de costes
  const docEntryMarker = Buffer.from('word/document.xml', 'utf8');
  const buf = Buffer.from(docxBytes);
  const idx = buf.indexOf(docEntryMarker);
  assert.ok(idx > 0, 'Debe localizar word/document.xml en el archivo .docx');
  // Leer cabecera local ZIP (30 bytes antes del nombre de archivo)
  const localHeaderStart = idx - 30;
  const compressionMethod = buf.readUInt16LE(localHeaderStart + 8);
  const compressedSize = buf.readUInt32LE(localHeaderStart + 18);
  const fileNameLen = buf.readUInt16LE(localHeaderStart + 26);
  const extraLen = buf.readUInt16LE(localHeaderStart + 28);
  const dataStart = localHeaderStart + 30 + fileNameLen + extraLen;
  const compressedPayload = buf.subarray(dataStart, dataStart + compressedSize);
  const docXml =
    compressionMethod === 8
      ? zlib.inflateRawSync(compressedPayload).toString('utf8')
      : compressedPayload.toString('utf8');

  assert.ok(docXml.includes('CEIP Cocina Real'));
  assert.ok(docXml.includes('Comensales del centro: 150 raciones'));
  assert.ok(docXml.includes('Gramaje (1 ración)'));
  assert.ok(docXml.includes('Total centro (150 raciones)'));
  assert.ok(docXml.includes('kg'));
  assert.ok(!docXml.includes('Coste por ración'));
  assert.ok(!docXml.includes('Coste medio'));
  assert.ok(!docXml.includes('€'));
  // Confirmar referencia embebida (a:blip r:embed) y ningún enlace externo roto
  assert.ok(docXml.includes('r:embed='));
  assert.ok(!docXml.includes('blob:'));
  assert.ok(!docXml.includes('data:image/'));
});

test('deleteRecipeFromAppState removes dishes assigned in menus, clears slots to null, and triggers incompleteDays alerts in validateWeekMenu', () => {
  const initialState = createInitialState();
  const activeSchool = initialState.schools[0];
  assert.ok(activeSchool, 'Debe existir un colegio inicial');

  // Localizar un primer plato realmente asignado en menusByDate del colegio inicial
  const assignedEntry = Object.entries(activeSchool.menusByDate).find(
    ([, dayMenu]) => Boolean(dayMenu.primeroId && dayMenu.segundoId && dayMenu.postreId)
  );
  assert.ok(assignedEntry, 'Debe existir al menos un día completo en menusByDate');
  const [sampleDateKey, sampleDayMenu] = assignedEntry;
  const targetRecipeId = sampleDayMenu.primeroId!;
  const originalSegundoId = sampleDayMenu.segundoId;
  const originalPostreId = sampleDayMenu.postreId;

  // 1. Verificar helper directo removeRecipeFromMenusByDate
  const directClean = removeRecipeFromMenusByDate(
    activeSchool.menusByDate,
    targetRecipeId
  );
  assert.ok(directClean.clearedSlotsCount >= 1);
  assert.ok(directClean.affectedDateKeys.includes(sampleDateKey));
  assert.equal(directClean.nextMenusByDate[sampleDateKey].primeroId, null);
  assert.equal(directClean.nextMenusByDate[sampleDateKey].segundoId, originalSegundoId);
  assert.equal(directClean.nextMenusByDate[sampleDateKey].postreId, originalPostreId);

  // 2. Verificar deleteRecipeFromAppState completo (borra receta, limpia menús y registra auditoría)
  const { nextState, deletedRecipe, clearedSlotsCount } = deleteRecipeFromAppState(
    initialState,
    targetRecipeId
  );
  assert.ok(deletedRecipe);
  assert.equal(deletedRecipe.id, targetRecipeId);
  assert.ok(clearedSlotsCount >= 1);
  assert.equal(
    nextState.sharedRecipes.some((r) => r.id === targetRecipeId),
    false,
    'El plato eliminado no debe permanecer en sharedRecipes'
  );

  const updatedSchool = nextState.schools[0];
  assert.equal(updatedSchool.menusByDate[sampleDateKey].primeroId, null);
  assert.equal(updatedSchool.menusByDate[sampleDateKey].segundoId, originalSegundoId);
  assert.equal(updatedSchool.menusByDate[sampleDateKey].postreId, originalPostreId);
  assert.ok(
    updatedSchool.auditLogs[0]?.summary.includes('planificador'),
    'El Audit Log debe dejar constancia de los huecos vaciados en el planificador'
  );

  // 3. Verificar que el validador detecta inmediatamente el día incompleto y marca isFullyCompliant = false
  const [yearStr, monthStr] = sampleDateKey.split('-');
  const monthWeeks = getMonthSchoolWeeks(Number(yearStr), Number(monthStr) - 1);
  const matchingWeek = monthWeeks.find((w) =>
    w.days.some((d) => d.dateKey === sampleDateKey)
  );
  assert.ok(matchingWeek, 'Debe existir la semana del calendario que contiene sampleDateKey');
  const weekMenu = buildWeekMenuFromDateMap(
    matchingWeek,
    updatedSchool.menusByDate,
    0,
    updatedSchool.holidaysByDate
  );

  const validation = validateWeekMenu(
    weekMenu,
    nextState.sharedRecipes,
    nextState.sharedIngredients,
    updatedSchool.rules,
    updatedSchool.diners
  );

  assert.equal(validation.isFullyCompliant, false);
  assert.ok(
    validation.incompleteDays.length >= 1,
    'Debe reportar al menos un día incompleto tras eliminar el plato asignado'
  );
  const affectedDayOfWeek = matchingWeek.days.find(
    (d) => d.dateKey === sampleDateKey
  )?.dayOfWeek;
  const dayAlert = validation.incompleteDays.find((d) => d.day === affectedDayOfWeek);
  assert.ok(dayAlert, 'Debe identificar el día exacto que quedó incompleto');
  assert.ok(
    dayAlert.missingCourses.includes('Primero'),
    'Debe indicar que falta el Primero en el día afectado'
  );
});

test('computeA4PortraitLayout and buildA4PortraitPdfFromImageData fit single-page sheets, paginate tall sheets cleanly, and output valid A4 portrait PDF', () => {
  // 1. Ficha estándar que cabe en 1 página A4 vertical (ej. 1588×1800 px a escala 2x)
  const singleFit = computeA4PortraitLayout(1588, 1800);
  assert.equal(singleFit.pageCount, 1);
  assert.equal(singleFit.slices[0].destXMm, A4_PORTRAIT_MARGIN_MM);
  assert.equal(singleFit.slices[0].destYMm, A4_PORTRAIT_MARGIN_MM);
  assert.equal(singleFit.slices[0].destWidthMm, A4_PORTRAIT_PRINT_WIDTH_MM);
  assert.ok(singleFit.slices[0].destHeightMm <= A4_PORTRAIT_PRINT_HEIGHT_MM);

  // 2. Desbordamiento leve (<= 18%): se ajusta limpiamente en 1 sola hoja A4 centrada sin cortes
  const slightOverflow = computeA4PortraitLayout(1588, 2500);
  assert.equal(slightOverflow.pageCount, 1);
  assert.equal(slightOverflow.slices[0].destHeightMm, A4_PORTRAIT_PRINT_HEIGHT_MM);
  assert.ok(slightOverflow.slices[0].destWidthMm < A4_PORTRAIT_PRINT_WIDTH_MM);
  assert.ok(slightOverflow.slices[0].destXMm > A4_PORTRAIT_MARGIN_MM);

  // 3. Ficha muy larga (> 118% de una hoja): pagina limpiamente en 2+ hojas A4 verticales
  const multiPage = computeA4PortraitLayout(1588, 3600);
  assert.equal(multiPage.pageCount, 2);
  assert.equal(multiPage.slices[0].sourceY, 0);
  assert.equal(
    multiPage.slices[0].sourceHeight + multiPage.slices[1].sourceHeight,
    3600
  );

  // 4. Generación real de archivo binario PDF A4 vertical (%PDF-)
  const tinyPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const generated = buildA4PortraitPdfFromImageData({
    imageDataUrl: tinyPngDataUrl,
    imageFormat: 'PNG',
    widthPx: 1588,
    heightPx: 1800,
  });
  assert.equal(generated.pageCount, 1);
  assert.ok(generated.bytes.byteLength > 500);
  const header = Buffer.from(generated.bytes.subarray(0, 5)).toString('ascii');
  assert.equal(header, '%PDF-');
});

test('deliveryNotesArchive persists independently per school, sorts by date/amount, computes IVA totals, and auto-syncs new & existing ingredients', () => {
  const totals = computeDeliveryNoteTotals([
    {
      id: 'i1',
      productName: 'Patata agria lavada',
      quantity: 20,
      unit: 'kg',
      unitPrice: 1.5,
      vatPercent: 4,
      totalAmount: 30,
    },
    {
      id: 'i2',
      productName: 'Salmón fresco entero',
      quantity: 5,
      unit: 'kg',
      unitPrice: 12.8,
      vatPercent: 10,
      totalAmount: 64,
    },
  ]);
  assert.equal(totals.subtotalAmount, 94);
  assert.equal(totals.vatAmount, 7.6);
  assert.equal(totals.totalAmount, 101.6);

  const syncRes = syncDeliveryNoteItemsToIngredients({
    supplierName: 'Lonja y Huerta Norte SL',
    existingIngredients: INITIAL_INGREDIENTS,
    items: [
      {
        id: 'l1',
        productName: 'Patata agria lavada',
        quantity: 20,
        unit: 'kg',
        unitPrice: 1.55,
        vatPercent: 4,
        totalAmount: 31,
      },
      {
        id: 'l2',
        productName: 'Salmón fresco entero',
        quantity: 5,
        unit: 'kg',
        unitPrice: 12.8,
        vatPercent: 10,
        totalAmount: 64,
      },
      {
        id: 'l3',
        productName: 'Salmón fresco entero',
        quantity: 2,
        unit: 'kg',
        unitPrice: 13.1,
        vatPercent: 10,
        totalAmount: 26.2,
      },
    ],
  });

  assert.equal(syncRes.updatedIngredients.length, 1);
  assert.equal(syncRes.createdIngredients.length, 1);

  const updatedPotato = syncRes.nextIngredients.find((i) =>
    i.name.toLowerCase().includes('patata')
  );
  assert.ok(updatedPotato);
  assert.equal(updatedPotato.pricePerUnit, 1.55);
  assert.equal(updatedPotato.supplier, 'Lonja y Huerta Norte SL');

  const createdSalmon = syncRes.nextIngredients.find(
    (i) => i.name === 'Salmón fresco entero'
  );
  assert.ok(createdSalmon);
  assert.equal(createdSalmon.supplier, 'Lonja y Huerta Norte SL');
  assert.equal(createdSalmon.pricePerUnit, 13.1);
  assert.equal(createdSalmon.productType, 'Pescado');
  assert.equal(createdSalmon.nutritionalGroup, 'Pescado azul');

  const noteOldHigh = buildArchivedDeliveryNote({
    schoolId: 'school-1',
    schoolName: 'CEIP Ejemplo',
    note: {
      supplierName: 'Proveedor A',
      documentDate: '2026-03-10',
      documentNumber: 'ALB-001',
      items: [
        {
          id: 'a1',
          productName: 'Salmón fresco entero',
          quantity: 10,
          unit: 'kg',
          unitPrice: 20,
          vatPercent: 10,
          totalAmount: 200,
        },
      ],
    },
    imageDataUrl: 'data:image/png;base64,AAA',
    createdIngredientsCount: 1,
    updatedIngredientsCount: 0,
  });

  const noteRecentLow = buildArchivedDeliveryNote({
    schoolId: 'school-1',
    schoolName: 'CEIP Ejemplo',
    note: {
      supplierName: 'Proveedor B',
      documentDate: '2026-04-02',
      documentNumber: 'ALB-002',
      items: [
        {
          id: 'b1',
          productName: 'Patata agria lavada',
          quantity: 10,
          unit: 'kg',
          unitPrice: 1.5,
          vatPercent: 0,
          totalAmount: 15,
        },
      ],
    },
    createdIngredientsCount: 0,
    updatedIngredientsCount: 1,
  });

  const noteOtherSchool = buildArchivedDeliveryNote({
    schoolId: 'school-2',
    schoolName: 'CEIP Otro',
    note: {
      supplierName: 'Proveedor C',
      documentDate: '2026-04-05',
      documentNumber: 'ALB-003',
      items: [
        {
          id: 'c1',
          productName: 'Manzana',
          quantity: 5,
          unit: 'kg',
          unitPrice: 2,
          totalAmount: 10,
        },
      ],
    },
    createdIngredientsCount: 0,
    updatedIngredientsCount: 0,
  });

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  persistDeliveryNotesArchive(
    [noteOldHigh, noteRecentLow, noteOtherSchool],
    'admin@ceplus.es',
    mockStorage
  );

  const hydrated = loadDeliveryNotesArchive('admin@ceplus.es', mockStorage);
  assert.equal(hydrated.length, 3);

  const school1Notes = filterDeliveryNotesBySchool(hydrated, 'school-1');
  assert.equal(school1Notes.length, 2);

  assert.equal(sortDeliveryNotes(school1Notes)[0].documentNumber, 'ALB-002');
  assert.equal(sortDeliveryNotes(school1Notes, 'date_asc')[0].documentNumber, 'ALB-001');
  assert.equal(sortDeliveryNotes(school1Notes, 'amount_desc')[0].documentNumber, 'ALB-001');
  assert.equal(sortDeliveryNotes(school1Notes, 'amount_asc')[0].documentNumber, 'ALB-002');
});

test('supplierOrderDocx generates valid native Word .docx with embedded school logo, supplier details, Peso necesario, and subtotal', async () => {
  const filename = buildSupplierOrderDocxFilename(
    'Huerta Mayorista del Sur S.L.',
    '2026-12-14'
  );
  assert.equal(filename, 'pedido-huerta-mayorista-del-sur-s-l-2026-12-14.docx');

  const tinyPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const school = {
    ...createInitialState().schools[0],
    name: 'CEIP Ejemplo 1',
    logoDataUrl: tinyPngDataUrl,
  };

  const sampleIng = INITIAL_INGREDIENTS[0];
  const docxBytes = await buildSupplierOrderDocxBytes({
    school,
    weekRangeLabel: 'Del 14 al 18 de diciembre',
    monthTitle: 'Diciembre 2026',
    mondayKey: '2026-12-14',
    schoolDaysCount: 5,
    totalDiners: 200,
    group: {
      supplier: 'Huerta Mayorista del Sur',
      subtotalCost: 142.5,
      items: [
        {
          ingredient: sampleIng,
          totalNetGrams: 18500,
          totalGrossGrams: 22560,
          totalGrossUnits: 22.56,
          estimatedCost: 142.5,
        },
      ],
    },
  });

  // Cabecera ZIP válida de archivo .docx (PK\x03\x04)
  assert.equal(docxBytes[0], 0x50);
  assert.equal(docxBytes[1], 0x4b);
  assert.equal(docxBytes[2], 0x03);
  assert.equal(docxBytes[3], 0x04);
  assert.ok(docxBytes.byteLength > 2000);

  // Verificar incrustación de imagen PNG en word/media/ y texto esperado en word/document.xml
  const buf = Buffer.from(docxBytes);
  const latin1 = buf.toString('latin1');
  assert.ok(latin1.includes('word/media/'), 'Debe incrustar el logotipo PNG en word/media/');
  assert.ok(latin1.includes('word/document.xml'));

  // Descomprimir entrada word/document.xml del ZIP
  const docName = Buffer.from('word/document.xml', 'utf8');
  const localHeaderSig = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  let offset = 0;
  let documentXml = '';
  while (offset < buf.length - 30) {
    const pos = buf.indexOf(localHeaderSig, offset);
    if (pos === -1) break;
    const compMethod = buf.readUInt16LE(pos + 8);
    const compSize = buf.readUInt32LE(pos + 18);
    const nameLen = buf.readUInt16LE(pos + 26);
    const extraLen = buf.readUInt16LE(pos + 28);
    const entryName = buf.subarray(pos + 30, pos + 30 + nameLen);
    const dataStart = pos + 30 + nameLen + extraLen;
    if (entryName.equals(docName)) {
      const slice = buf.subarray(dataStart, dataStart + compSize);
      documentXml =
        compMethod === 8
          ? zlib.inflateRawSync(slice).toString('utf8')
          : slice.toString('utf8');
      break;
    }
    offset = pos + 4;
  }

  assert.ok(documentXml.includes('CEIP Ejemplo 1'));
  assert.ok(documentXml.includes('Huerta Mayorista del Sur'));
  assert.ok(documentXml.includes('Peso necesario'));
  assert.ok(documentXml.includes('Del 14 al 18 de diciembre'));
  assert.ok(documentXml.includes(sampleIng.name));
  assert.ok(documentXml.includes('142,50'));
});

test('resourcesData and recipePackImport provide valid official links and 1-click deduplicated dish/ingredient import with productType', () => {
  assert.ok(OFFICIAL_NORMATIVE_LINKS.length >= 4);
  assert.ok(ECOCOMEDORES_LINKS.length >= 3);
  assert.ok(DISH_DATABASE_PACKS.length >= 5);

  for (const link of [...OFFICIAL_NORMATIVE_LINKS, ...ECOCOMEDORES_LINKS]) {
    assert.ok(link.url.startsWith('https://'), `Enlace oficial inválido: ${link.url}`);
    assert.ok(link.title.trim().length > 4);
    assert.ok(!/\bIA\b|Gemini/i.test(link.title + ' ' + link.description));
  }

  const ecoPack = DISH_DATABASE_PACKS.find((p) => p.id === 'pack-ecocomedores');
  assert.ok(ecoPack, 'Debe existir el pack de Ecocomedores');

  const statusBefore = getPackImportStatus(ecoPack, INITIAL_RECIPES);
  assert.equal(statusBefore.totalDishes, ecoPack.dishes.length);
  assert.equal(statusBefore.pendingCount, ecoPack.dishes.length);

  // Primera importación en 1 clic
  const firstImport = importDishPackIntoCatalog({
    pack: ecoPack,
    existingRecipes: INITIAL_RECIPES,
    existingIngredients: INITIAL_INGREDIENTS,
  });

  assert.equal(firstImport.addedRecipes.length, ecoPack.dishes.length);
  assert.equal(firstImport.skippedRecipeNames.length, 0);
  assert.ok(firstImport.createdIngredients.length > 0);

  // Todos los ingredientes nuevos deben incluir Tipo de producto asignado
  for (const createdIng of firstImport.createdIngredients) {
    assert.ok(
      createdIng.productType && createdIng.productType.length > 0,
      `Falta productType en ${createdIng.name}`
    );
  }

  // Verificar que los platos importados generan escandallo unificado (media +10%) y coste medio válido
  const ingMap = new Map(firstImport.nextIngredients.map((i) => [i.id, i]));
  for (const rec of firstImport.addedRecipes) {
    assert.ok(rec.steps.trim().length > 10);
    assert.ok(rec.appccNotes.trim().length > 10);
    const breakdown = calculateUnifiedRecipeBreakdown(rec, ingMap, {
      infantil: 60,
      primaria1: 70,
      primaria2: 70,
    });
    assert.ok(breakdown.totalNetGrams > 0);
    assert.ok(breakdown.costPerServing > 0);
  }

  // Segunda importación del mismo pack -> 0 duplicados
  const secondImport = importDishPackIntoCatalog({
    pack: ecoPack,
    existingRecipes: firstImport.nextRecipes,
    existingIngredients: firstImport.nextIngredients,
  });

  assert.equal(secondImport.addedRecipes.length, 0);
  assert.equal(secondImport.skippedRecipeNames.length, ecoPack.dishes.length);
  assert.equal(secondImport.nextRecipes.length, firstImport.nextRecipes.length);
  assert.equal(
    getPackImportStatus(ecoPack, firstImport.nextRecipes).pendingCount,
    0
  );
});

test('flexible username/email login normalizes usernames to @ceplus.app for Supabase and supports CEIP Tincer local fallback', async () => {
  // 1. Normalización pura de identificador (usuario vs email)
  assert.equal(
    resolveLoginIdentifierToEmail('CEIPTincer'),
    'ceiptincer@ceplus.app'
  );
  assert.equal(
    resolveLoginIdentifierToEmail('  CEIP Tincer  '),
    'ceiptincer@ceplus.app'
  );
  assert.equal(
    resolveLoginIdentifierToEmail('usuario@centro.es'),
    'usuario@centro.es'
  );
  assert.equal(
    resolveLoginIdentifierToEmail('  Director@Centro.ES '),
    'director@centro.es'
  );
  assert.equal(resolveLoginIdentifierToEmail('   '), '');

  // 2. Delegación a Supabase Auth (signInWithPassword) transformando usuario sin @ a @ceplus.app
  const signInCalls: Array<{ email: string; password: string }> = [];
  const mockSupabaseAuth: SupabaseAuthLike = {
    async getSession() {
      return { data: { session: null }, error: null };
    },
    onAuthStateChange() {
      return { data: { subscription: { unsubscribe: () => {} } } };
    },
    async signUp() {
      return { data: { user: null, session: null }, error: null };
    },
    async verifyOtp() {
      return { data: { user: null, session: null }, error: null };
    },
    async resend() {
      return { error: null };
    },
    async signInWithPassword(creds) {
      signInCalls.push(creds);
      if (
        creds.email === LOCAL_SEED_TINCER_EMAIL &&
        creds.password === 'Tincer922618006'
      ) {
        return {
          data: {
            user: {
              id: 'sb-tincer-uuid',
              email: creds.email,
              created_at: new Date().toISOString(),
              email_confirmed_at: new Date().toISOString(),
              user_metadata: {
                full_name: 'CEIP Tincer',
                initial_school_name: 'CEIP Tincer',
                role: 'user',
              },
              app_metadata: {},
            } as unknown as import('@supabase/supabase-js').User,
            session: null,
          },
          error: null,
        };
      }
      if (creds.email === 'directo@colegio.es' && creds.password === 'Clave1234!') {
        return {
          data: {
            user: {
              id: 'sb-direct-uuid',
              email: creds.email,
              created_at: new Date().toISOString(),
              email_confirmed_at: new Date().toISOString(),
              user_metadata: { full_name: 'Directo' },
              app_metadata: {},
            } as unknown as import('@supabase/supabase-js').User,
            session: null,
          },
          error: null,
        };
      }
      return {
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials' },
      };
    },
    async resetPasswordForEmail() {
      return { error: null };
    },
    async updateUser() {
      return { data: { user: null }, error: null };
    },
    async signOut() {
      return { error: null };
    },
  };

  setSupabaseAuthClientForTests(mockSupabaseAuth);
  try {
    const sbUsernameRes = await authService.login({
      email: 'CEIPTincer',
      password: 'Tincer922618006',
    });
    assert.equal(sbUsernameRes.ok, true);
    assert.equal(signInCalls[0]?.email, 'ceiptincer@ceplus.app');

    const sbEmailRes = await authService.login({
      email: 'directo@colegio.es',
      password: 'Clave1234!',
    });
    assert.equal(sbEmailRes.ok, true);
    assert.equal(signInCalls[1]?.email, 'directo@colegio.es');
  } finally {
    setSupabaseAuthClientForTests(null);
  }

  // 3. Respaldo en modo local sin conexión a Supabase: acceso directo CEIPTincer / Tincer922618006
  const mem = createMemoryStorage();
  setSupabaseAuthClientForTests(null);
  setSupabaseDbClientForTests(null);
  setLocalAuthStorageForTests(mem);

  try {
    // Caso insensible a mayúsculas/minúsculas sin @
    const localOk = await authService.login({
      email: 'ceipTINCER',
      password: 'Tincer922618006',
    });
    assert.equal(localOk.ok, true);
    if (localOk.ok && localOk.user) {
      assert.equal(localOk.user.email, 'ceiptincer@ceplus.app');
      assert.equal(localOk.user.fullName, 'CEIP Tincer');
      assert.equal(localOk.user.role, 'user');
      assert.equal(localOk.user.initialSchoolName, 'CEIP Tincer');

      // Inicialización limpia del centro sin datos de demostración de otros centros
      const loaded = await loadCloudUserAppState(localOk.user, mem);
      assert.equal(loaded.state.schools.length, 1);
      assert.equal(loaded.state.schools[0].name, 'CEIP Tincer');
      assert.equal(loaded.state.sharedRecipes.length, 0);
      assert.equal(loaded.state.sharedIngredients.length, 0);
    }

    // Contraseña incorrecta debe rechazarse
    const localBad = await authService.login({
      email: 'CEIPTincer',
      password: 'clave-incorrecta',
    });
    assert.equal(localBad.ok, false);

    // Si un administrador desactiva la cuenta, el login por usuario también se bloquea
    const blockedRes = await authService.login(
      {
        email: 'CEIPTincer',
        password: 'Tincer922618006',
      },
      {
        users: [
          {
            id: 'local-user-ceiptincer',
            fullName: 'CEIP Tincer',
            email: 'ceiptincer@ceplus.app',
            role: 'user',
            active: false,
            createdAt: new Date().toISOString(),
            schools: [],
          },
        ],
      }
    );
    assert.equal(blockedRes.ok, false);

    await authService.logout();
  } finally {
    setLocalAuthStorageForTests(null);
  }
});

test('cloudStorageService sends user_id, data, updated_at, usuario_email, and nombre_centro to public.user_data while preserving user_id isolation', async () => {
  const mem = createMemoryStorage();
  const capturedUpserts: Array<{
    values: Record<string, unknown>;
    options?: { onConflict?: string };
  }> = [];

  const mockDb: SupabaseUserDataClientLike = {
    from(table) {
      assert.equal(table, 'user_data');
      return {
        select(cols) {
          assert.equal(cols, 'data');
          return {
            eq() {
              return {
                async single() {
                  return {
                    data: null,
                    error: { code: 'PGRST116', message: '0 rows' },
                  };
                },
              };
            },
          };
        },
        async upsert(values, options) {
          capturedUpserts.push({
            values: values as unknown as Record<string, unknown>,
            options,
          });
          return { error: null };
        },
      };
    },
  };

  setSupabaseDbClientForTests(mockDb);
  try {
    const tincerUser = {
      id: 'uuid-tincer-001',
      fullName: 'CEIP Tincer',
      email: 'ceiptincer@ceplus.app',
      role: 'user' as const,
      verified: true,
      createdAt: new Date().toISOString(),
      initialSchoolName: 'CEIP Tincer',
    };

    // 1. Inicialización en la nube cuando no existe fila previa -> envía las 5 columnas
    const loaded = await loadCloudUserAppState(tincerUser, mem);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(capturedUpserts.length, 1);
    const firstRow = capturedUpserts[0];
    assert.equal(firstRow.options?.onConflict, 'user_id');
    assert.equal(firstRow.values.user_id, 'uuid-tincer-001');
    assert.equal(firstRow.values.usuario_email, 'ceiptincer@ceplus.app');
    assert.equal(firstRow.values.nombre_centro, 'CEIP Tincer');
    assert.ok(
      typeof firstRow.values.updated_at === 'string' &&
        !Number.isNaN(Date.parse(firstRow.values.updated_at))
    );
    assert.ok(firstRow.values.data && typeof firstRow.values.data === 'object');

    // 2. Varios colegios -> coloca el centro activo primero y separa los demás por coma
    const multiSchoolState = {
      ...loaded.state,
      activeSchoolId: 'school-2',
      schools: [
        { ...loaded.state.schools[0], id: 'school-1', name: 'CEIP Tincer' },
        { ...loaded.state.schools[0], id: 'school-2', name: 'CEIP La Laguna' },
      ],
    };
    assert.equal(
      resolveUserDataSchoolNames(multiSchoolState),
      'CEIP La Laguna, CEIP Tincer'
    );
    assert.equal(
      resolveUserDataEmail(multiSchoolState),
      'ceiptincer@ceplus.app'
    );

    const debouncer = createDebouncedCloudSaver(
      25,
      (uid, st, meta) => saveCloudUserAppState(uid, st, mem, meta),
      mem
    );
    debouncer.schedule(tincerUser.id, multiSchoolState, {
      userEmail: tincerUser.email,
    });
    await debouncer.flush();

    assert.equal(capturedUpserts.length, 2);
    assert.equal(capturedUpserts[1].values.user_id, 'uuid-tincer-001');
    assert.equal(capturedUpserts[1].values.usuario_email, 'ceiptincer@ceplus.app');
    assert.equal(
      capturedUpserts[1].values.nombre_centro,
      'CEIP La Laguna, CEIP Tincer'
    );

    // 3. Payload builder puro nunca incluye empleados (RGPD) y normaliza email
    const payload = buildUserDataUpsertPayload({
      userId: 'uuid-tincer-001',
      state: multiSchoolState,
      metadata: { userEmail: '  CEIPTincer@CEPLUS.APP ' },
    });
    assert.equal(payload.usuario_email, 'ceiptincer@ceplus.app');
    assert.equal(payload.nombre_centro, 'CEIP La Laguna, CEIP Tincer');
    assert.equal(JSON.stringify(payload.data).includes('"employees"'), false);
  } finally {
    setSupabaseDbClientForTests(null);
  }
});

test('Planner menu import undatedFallbackMode current_week places undated menus on visible week working days skipping custom holidays and creates recipes + ingredients with productType', () => {
  // Semana visible: lunes 2026-10-19 a viernes 2026-10-23, con miércoles 2026-10-21 marcado festivo local
  const visibleWeekMonday = new Date(2026, 9, 19);
  const existingHolidaysByDate = {
    '2026-10-21': {
      type: 'festivo' as const,
      reason: 'Festivo local del centro',
    },
  };

  const undatedNoLabelsDoc = {
    fileName: 'menu-octubre.pdf',
    summary: 'Menú semanal sin fechas ni días de semana',
    hasExplicitDates: false,
    days: [
      {
        primero: 'Crema de calabacín casera',
        segundo: 'Pechuga de pavo a la plancha',
        postre: 'Pera de temporada',
      },
      {
        primero: 'Arroz con verduras de huerta',
        segundo: 'Merluza en salsa verde',
        postre: 'Manzana roja',
      },
      {
        primero: 'Lentejas con verduras',
        segundo: 'Tortilla francesa',
        postre: 'Yogur natural',
      },
    ],
  };

  const resolvedUndated = resolveExtractedMenuDayDates(
    undatedNoLabelsDoc,
    visibleWeekMonday,
    null,
    {
      undatedFallbackMode: 'current_week',
      existingHolidaysByDate,
    }
  );

  assert.equal(resolvedUndated.usedVisibleWeekFallback, true);
  assert.equal(resolvedUndated.usedPreviousWeekFallback, false);
  // Lunes 19, Martes 20, y salta Miércoles 21 (festivo local) -> Jueves 22!
  assert.deepEqual(
    resolvedUndated.placements.map((p) => p.dateKey),
    ['2026-10-19', '2026-10-20', '2026-10-22']
  );

  // Con nombres de día de la semana -> asigna exactamente al día correspondiente de la semana visible
  const undatedWithWeekdayDoc = {
    ...undatedNoLabelsDoc,
    days: [
      { ...undatedNoLabelsDoc.days[0], dayOfWeek: 'lunes' as const },
      { ...undatedNoLabelsDoc.days[1], dayOfWeek: 'martes' as const },
      { ...undatedNoLabelsDoc.days[2], dayOfWeek: 'viernes' as const },
    ],
  };
  const resolvedWithWeekdays = resolveExtractedMenuDayDates(
    undatedWithWeekdayDoc,
    visibleWeekMonday,
    null,
    {
      undatedFallbackMode: 'current_week',
      existingHolidaysByDate,
    }
  );
  assert.deepEqual(
    resolvedWithWeekdays.placements.map((p) => p.dateKey),
    ['2026-10-19', '2026-10-20', '2026-10-23']
  );

  const undatedDoc = undatedNoLabelsDoc;

  const generatedDrafts = [
    {
      tempId: 'd-crema',
      sourceDishName: 'Crema de calabacín casera',
      name: 'Crema de calabacín casera',
      course: 'Primero' as const,
      mainGroup: 'Verdura' as const,
      technique: 'Guiso' as const,
      steps: '1. Sofreír verduras.\n2. Cocer y triturar.',
      appccNotes: 'Servir caliente a >65 ºC',
      selected: true,
      ingredients: [
        {
          name: 'Calabacín ecológico',
          grams: { infantil: 70, primaria1: 100, primaria2: 130 },
          unit: 'kg' as const,
          estimatedPricePerUnit: 2.1,
          wastePercent: 10,
          nutritionalGroup: 'Verdura' as const,
          productType: 'Verdura' as const,
          season: 'Todo el año' as const,
          allergens: [],
        },
      ],
    },
    {
      tempId: 'd-pavo',
      sourceDishName: 'Pechuga de pavo a la plancha',
      name: 'Pechuga de pavo a la plancha',
      course: 'Segundo' as const,
      mainGroup: 'Carne blanca' as const,
      technique: 'Plancha' as const,
      steps: '1. Planchar pechuga con AOVE.',
      appccNotes: 'Alcanzar 75 ºC en centro de pieza',
      selected: true,
      ingredients: [
        {
          name: 'Pechuga de pavo fresca',
          grams: { infantil: 50, primaria1: 75, primaria2: 100 },
          unit: 'kg' as const,
          estimatedPricePerUnit: 7.4,
          wastePercent: 5,
          nutritionalGroup: 'Carne blanca' as const,
          productType: 'Carne' as const,
          season: 'Todo el año' as const,
          allergens: [],
        },
      ],
    },
    {
      tempId: 'd-pera',
      sourceDishName: 'Pera de temporada',
      name: 'Pera de temporada',
      course: 'Postre' as const,
      mainGroup: 'Fruta' as const,
      technique: 'Crudo' as const,
      steps: '1. Lavar y servir fresca.',
      appccNotes: 'Lavar y desinfectar',
      selected: true,
      ingredients: [
        {
          name: 'Pera conferencia fresca',
          grams: { infantil: 90, primaria1: 110, primaria2: 130 },
          unit: 'kg' as const,
          estimatedPricePerUnit: 2.2,
          wastePercent: 12,
          nutritionalGroup: 'Fruta' as const,
          productType: 'Fruta' as const,
          season: 'Otoño/Invierno' as const,
          allergens: [],
        },
      ],
    },
  ];

  const commit = buildSchoolInitialMenuImportCommit({
    extractedDoc: {
      ...undatedDoc,
      days: [undatedDoc.days[0]],
    },
    generatedDrafts,
    existingRecipes: [],
    existingIngredients: [],
    referenceDate: visibleWeekMonday,
    undatedFallbackMode: 'current_week',
    existingHolidaysByDate,
  });

  assert.equal(commit.usedVisibleWeekFallback, true);
  assert.equal(commit.plannedDaysCount, 1);
  assert.ok(commit.menusByDate['2026-10-19']);
  assert.equal(commit.newRecipes.length, 3);
  assert.equal(commit.newIngredients.length, 3);

  // Verifica gramaje unificado silencioso (media + 10%): media(70,100,130)=100 -> 110g
  const crema = commit.newRecipes.find((r) => r.name === 'Crema de calabacín casera');
  assert.ok(crema);
  assert.equal(calculateUnifiedPortionGrams(crema.ingredients[0].grams), 110);

  // Verifica productType asignado correctamente en cada ingrediente nuevo
  const byName = new Map(commit.newIngredients.map((i) => [i.name, i]));
  assert.equal(byName.get('Calabacín ecológico')?.productType, 'Verdura');
  assert.equal(byName.get('Pechuga de pavo fresca')?.productType, 'Carne');
  assert.equal(byName.get('Pera conferencia fresca')?.productType, 'Fruta');
});

test('Anti-repetition Prioridad 1 (6 semanas): selects only primeros and segundos untouched in the last 42 days while keeping full normative compliance', () => {
  // Construir catálogo ampliado clonando recetas base para tener > 6 semanas de opciones frescas
  const basePrimeros = INITIAL_RECIPES.filter((r) => r.course === 'Primero');
  const baseSegundos = INITIAL_RECIPES.filter((r) => r.course === 'Segundo');
  const basePostres = INITIAL_RECIPES.filter((r) => r.course === 'Postre');

  const freshPrimeros = basePrimeros.map((r, idx) => ({
    ...r,
    id: `fresh-p-${idx}`,
    name: `${r.name} (Nuevo ${idx + 1})`,
  }));
  const freshSegundos = baseSegundos.map((r, idx) => ({
    ...r,
    id: `fresh-s-${idx}`,
    name: `${r.name} (Nuevo ${idx + 1})`,
  }));

  const expandedRecipes = [
    ...basePrimeros,
    ...freshPrimeros,
    ...baseSegundos,
    ...freshSegundos,
    ...basePostres,
  ];

  // Semana objetivo: lunes 2026-11-16
  // Historial reciente: todos los basePrimeros y baseSegundos servidos en las últimas 6 semanas (entre 3 y 35 días antes)
  const menusByDate: Record<string, { primeroId: string | null; segundoId: string | null; postreId: string | null }> = {};
  const recentDates = [
    '2026-10-12', // 35 días antes (dentro de 6 sem, fuera de 3 sem)
    '2026-10-19', // 28 días antes (dentro de 6 sem, fuera de 3 sem)
    '2026-10-26', // 21 días antes (justo 3 semanas)
    '2026-11-02', // 14 días antes
    '2026-11-09', // 7 días antes
    '2026-11-13', // 3 días antes (viernes previo)
  ];
  const maxRecent = Math.max(basePrimeros.length, baseSegundos.length);
  for (let i = 0; i < maxRecent; i++) {
    const dKey = recentDates[i % recentDates.length];
    // Guardar en fechas distintas si hay más recetas que 6
    const offsetDate = new Date(Date.UTC(2026, 9, 12 + i * 3));
    const iso = offsetDate.toISOString().slice(0, 10);
    menusByDate[iso] = {
      primeroId: basePrimeros[i % basePrimeros.length].id,
      segundoId: baseSegundos[i % baseSegundos.length].id,
      postreId: basePostres[i % basePostres.length].id,
    };
    void dKey;
  }

  const historyAnalysis = analyzeRecentMenuHistory({
    menusByDate,
    targetMondayKey: '2026-11-16',
  });
  for (const p of basePrimeros) {
    assert.ok(historyAnalysis.servedInLast6Weeks.has(p.id), `Expected ${p.id} in 6-week window`);
  }

  const result = generateViableWeekMenu(
    0,
    'Del 16 al 20 de noviembre',
    expandedRecipes,
    INITIAL_INGREDIENTS,
    INITIAL_RULES,
    undefined,
    0,
    undefined,
    {
      menusByDate,
      targetMondayKey: '2026-11-16',
    }
  );

  assert.equal(result.compliant, true);
  assert.equal(result.antiRepetition?.achievedPriority, 1);
  assert.equal(result.antiRepetition?.repeatedWithin6WeeksCount, 0);
  assert.equal(result.antiRepetition?.repeatedWithin3WeeksCount, 0);

  const chosenMainIds = Object.values(result.week.days).flatMap((d) =>
    [d.primeroId, d.segundoId].filter((id): id is string => Boolean(id))
  );
  assert.equal(chosenMainIds.length, 10);
  // Ningún plato repetido dentro de la semana
  assert.equal(new Set(chosenMainIds).size, 10);
  // Ningún plato servido en las últimas 6 semanas
  for (const id of chosenMainIds) {
    assert.equal(
      historyAnalysis.servedInLast6Weeks.has(id),
      false,
      `Dish ${id} should not repeat from last 6 weeks in Priority 1`
    );
  }
});

test('Anti-repetition Prioridad 2 (Bloqueo estricto 3 semanas): expands to 22-42 days window prioritizing oldest-served dishes and strictly avoids last 21 days', () => {
  // Catálogo donde TODOS los Pescado azul fueron servidos dentro de 6 semanas:
  // uno hace 38 días (Prioridad 2, más antiguo), uno hace 24 días (Prioridad 2, más reciente), y uno hace 7 días (Prioridad 3, bloqueado)
  const baseBlueFish = INITIAL_RECIPES.find((r) => r.mainGroup === 'Pescado azul')!;
  const blueOldest = { ...baseBlueFish, id: 'blue-38d', name: 'Salmón al horno (38d)' };
  const blueMid = { ...baseBlueFish, id: 'blue-24d', name: 'Caballa al horno (24d)' };
  const blueRecent = { ...baseBlueFish, id: 'blue-7d', name: 'Atún a la plancha (7d)' };

  const otherRecipes = INITIAL_RECIPES.filter((r) => r.mainGroup !== 'Pescado azul');
  const catalog = [...otherRecipes, blueOldest, blueMid, blueRecent];

  // Objetivo: lunes 2026-11-16
  // 2026-10-09 = 38 días antes; 2026-10-23 = 24 días antes; 2026-11-09 = 7 días antes
  const menusByDate: Record<string, { primeroId: string | null; segundoId: string | null; postreId: string | null }> = {
    '2026-10-09': { primeroId: null, segundoId: blueOldest.id, postreId: null },
    '2026-10-23': { primeroId: null, segundoId: blueMid.id, postreId: null },
    '2026-11-09': { primeroId: null, segundoId: blueRecent.id, postreId: null },
  };

  const result = generateViableWeekMenu(
    0,
    'Del 16 al 20 de noviembre',
    catalog,
    INITIAL_INGREDIENTS,
    INITIAL_RULES,
    undefined,
    0,
    undefined,
    {
      menusByDate,
      targetMondayKey: '2026-11-16',
    }
  );

  assert.equal(result.compliant, true);
  assert.equal(result.antiRepetition?.achievedPriority, 2);
  assert.equal(result.antiRepetition?.repeatedWithin3WeeksCount, 0);

  const chosenSegundos = Object.values(result.week.days)
    .map((d) => d.segundoId)
    .filter((id): id is string => Boolean(id));
  // Debe elegir el Pescado azul más antiguo fuera de 3 semanas (38d) y nunca el de hace 7d
  assert.ok(chosenSegundos.includes(blueOldest.id), 'Must prioritize oldest dish (38 days ago) in Priority 2');
  assert.equal(chosenSegundos.includes(blueRecent.id), false, 'Must strictly block dish served 7 days ago');
});

test('Anti-repetition Prioridad 3 (Respaldo sin bloqueos): chooses oldest-served dish when all options are inside 3 weeks and never repeats same week or Friday->Monday', () => {
  // Todos los Pescado azul fueron servidos dentro de las últimas 3 semanas:
  // uno hace 18 días, uno hace 10 días, y uno el viernes anterior (hace 3 días)
  const baseBlueFish = INITIAL_RECIPES.find((r) => r.mainGroup === 'Pescado azul')!;
  const blue18d = { ...baseBlueFish, id: 'blue-18d', name: 'Salmón 18d' };
  const blue10d = { ...baseBlueFish, id: 'blue-10d', name: 'Caballa 10d' };
  const blueFri3d = { ...baseBlueFish, id: 'blue-3d', name: 'Trucha viernes 3d' };

  const basePrimeros = INITIAL_RECIPES.filter((r) => r.course === 'Primero');
  const friPrimero = basePrimeros[0];

  const catalog = [
    ...INITIAL_RECIPES.filter((r) => r.mainGroup !== 'Pescado azul'),
    blue18d,
    blue10d,
    blueFri3d,
  ];

  // Objetivo: lunes 2026-11-16
  // 2026-10-29 = 18 días antes; 2026-11-06 = 10 días antes; 2026-11-13 = viernes anterior (3 días antes)
  const menusByDate: Record<string, { primeroId: string | null; segundoId: string | null; postreId: string | null }> = {
    '2026-10-29': { primeroId: null, segundoId: blue18d.id, postreId: null },
    '2026-11-06': { primeroId: null, segundoId: blue10d.id, postreId: null },
    '2026-11-13': { primeroId: friPrimero.id, segundoId: blueFri3d.id, postreId: null },
  };

  const result = generateViableWeekMenu(
    0,
    'Del 16 al 20 de noviembre',
    catalog,
    INITIAL_INGREDIENTS,
    INITIAL_RULES,
    undefined,
    0,
    undefined,
    {
      menusByDate,
      targetMondayKey: '2026-11-16',
    }
  );

  assert.equal(result.compliant, true);
  assert.equal(result.antiRepetition?.achievedPriority, 3);

  const chosenSegundos = Object.values(result.week.days)
    .map((d) => d.segundoId)
    .filter((id): id is string => Boolean(id));
  const chosenPrimeros = Object.values(result.week.days)
    .map((d) => d.primeroId)
    .filter((id): id is string => Boolean(id));

  // Debe elegir el Pescado azul con última fecha más antigua (18 días atrás)
  assert.ok(chosenSegundos.includes(blue18d.id), 'Must select oldest-served blue fish (18d)');
  assert.equal(chosenSegundos.includes(blueFri3d.id), false, 'Must not pick Friday blue fish when older exists');
  // Nunca repetir en la misma semana
  assert.equal(new Set(chosenPrimeros).size, 5);
  assert.equal(new Set(chosenSegundos).size, 5);
  // Nunca repetir el plato del viernes inmediatamente anterior en el lunes siguiente
  assert.notEqual(result.week.days.lunes.primeroId, friPrimero.id);
  assert.notEqual(result.week.days.lunes.segundoId, blueFri3d.id);
});

test('Anti-repetition Postres: rotates seasonal fruits and dairy naturally without repeating the exact same fruit on consecutive days (including Friday->Monday)', () => {
  const fruitPostres = INITIAL_RECIPES.filter(
    (r) => r.course === 'Postre' && r.mainGroup === 'Fruta'
  );
  assert.ok(fruitPostres.length >= 2, 'Need at least 2 fruits in seed data');
  const fridayFruit = fruitPostres[0];

  // Viernes 2026-11-13 sirvió fridayFruit -> Lunes 2026-11-16 NO debe repetir exactamente esa misma fruta
  const menusByDate: Record<string, { primeroId: string | null; segundoId: string | null; postreId: string | null }> = {
    '2026-11-13': { primeroId: null, segundoId: null, postreId: fridayFruit.id },
  };

  for (let seed = 0; seed < 8; seed++) {
    const result = generateViableWeekMenu(
      0,
      'Del 16 al 20 de noviembre',
      INITIAL_RECIPES,
      INITIAL_INGREDIENTS,
      INITIAL_RULES,
      undefined,
      seed,
      undefined,
      {
        menusByDate,
        targetMondayKey: '2026-11-16',
      }
    );

    assert.equal(result.compliant, true);
    // La reutilización natural de frutas NO debe degradar la prioridad de primeros/segundos
    assert.equal(result.antiRepetition?.achievedPriority, 1);

    // Lunes no repite la misma pieza de fruta que el viernes anterior
    assert.notEqual(
      result.week.days.lunes.postreId,
      fridayFruit.id,
      `Monday must not repeat Friday fruit (seed=${seed})`
    );

    // Ningún par de días consecutivos repite exactamente la misma pieza de fruta
    const orderedDays = [
      result.week.days.lunes,
      result.week.days.martes,
      result.week.days.miercoles,
      result.week.days.jueves,
      result.week.days.viernes,
    ];
    for (let i = 1; i < orderedDays.length; i++) {
      assert.notEqual(
        orderedDays[i].postreId,
        orderedDays[i - 1].postreId,
        `Consecutive days ${i - 1}->${i} repeated exact same dessert (seed=${seed})`
      );
    }
  }
});

function createEcocomedoresTestCatalog(): {
  ingredients: typeof INITIAL_INGREDIENTS;
  recipes: typeof INITIAL_RECIPES;
} {
  const extraIngredients = [
    {
      id: 'ing-batata-eco',
      name: 'Batata amarilla de Canarias',
      supplier: 'Cooperativa Agrícola Insular',
      pricePerUnit: 1.6,
      unit: 'kg' as const,
      wastePercent: 15,
      nutritionalGroup: 'Cereal/Patata' as const,
      season: 'Otoño/Invierno' as const,
      allergens: [],
      isLocal: true,
      isOrganic: true,
    },
    {
      id: 'ing-salchicha-proc',
      name: 'Salchicha frankfurt procesada',
      supplier: 'Cárnicas Industriales',
      pricePerUnit: 4.5,
      unit: 'kg' as const,
      wastePercent: 0,
      nutritionalGroup: 'Carne roja' as const,
      season: 'Todo el año' as const,
      allergens: [],
      isLocal: false,
      isOrganic: false,
    },
  ];

  const ingredients = [...INITIAL_INGREDIENTS, ...extraIngredients];
  const baseGrams = { infantil: 50, primaria1: 70, primaria2: 85 };
  const vegGrams = { infantil: 35, primaria1: 50, primaria2: 65 };
  const oilGrams = { infantil: 6, primaria1: 8, primaria2: 10 };

  const extraRecipes = [
    {
      id: 'rec-eco-papa-verduras',
      name: 'Papas guisadas con verduras de temporada',
      course: 'Primero' as const,
      mainGroup: 'Cereal/Patata' as const,
      technique: 'Guiso' as const,
      ingredients: [
        { ingredientId: 'ing-patata', grams: baseGrams },
        { ingredientId: 'ing-zanahoria', grams: vegGrams },
        { ingredientId: 'ing-calabacin', grams: vegGrams },
        { ingredientId: 'ing-aove', grams: oilGrams },
      ],
      steps: 'Cocer papas con zanahoria y calabacín en AOVE.',
      appccNotes: 'Servicio >= 65 °C.',
    },
    {
      id: 'rec-eco-batata-crema',
      name: 'Crema de batata y calabacín ecológico',
      course: 'Primero' as const,
      mainGroup: 'Cereal/Patata' as const,
      technique: 'Guiso' as const,
      ingredients: [
        { ingredientId: 'ing-batata-eco', grams: baseGrams },
        { ingredientId: 'ing-calabacin', grams: vegGrams },
        { ingredientId: 'ing-zanahoria', grams: vegGrams },
        { ingredientId: 'ing-aove', grams: oilGrams },
      ],
      steps: 'Cocer batata y calabacín y triturar con AOVE.',
      appccNotes: 'Servicio >= 65 °C.',
    },
    {
      id: 'rec-eco-garbanzos-segundo',
      name: 'Hamburguesa casera de garbanzos con ensalada fresca',
      course: 'Segundo' as const,
      mainGroup: 'Legumbre' as const,
      technique: 'Horno' as const,
      ingredients: [
        { ingredientId: 'ing-garbanzo', grams: baseGrams },
        { ingredientId: 'ing-lechuga', grams: vegGrams },
        { ingredientId: 'ing-zanahoria', grams: vegGrams },
        { ingredientId: 'ing-aove', grams: oilGrams },
      ],
      steps: 'Hornear hamburguesas de garbanzo y servir con ensalada.',
      appccNotes: 'Centro >= 75 °C.',
    },
    {
      id: 'rec-eco-lentejas-segundo',
      name: 'Albóndigas caseras de lentejas con verduras asadas',
      course: 'Segundo' as const,
      mainGroup: 'Legumbre' as const,
      technique: 'Horno' as const,
      ingredients: [
        { ingredientId: 'ing-lenteja', grams: baseGrams },
        { ingredientId: 'ing-calabacin', grams: vegGrams },
        { ingredientId: 'ing-zanahoria', grams: vegGrams },
        { ingredientId: 'ing-aove', grams: oilGrams },
      ],
      steps: 'Hornear albóndigas de lenteja y acompañar con verduras.',
      appccNotes: 'Centro >= 75 °C.',
    },
    {
      id: 'rec-eco-tortilla-espinacas',
      name: 'Tortilla de espinacas al horno con ensalada verde',
      course: 'Segundo' as const,
      mainGroup: 'Huevo' as const,
      technique: 'Horno' as const,
      ingredients: [
        { ingredientId: 'ing-huevo', grams: { infantil: 65, primaria1: 85, primaria2: 105 } },
        { ingredientId: 'ing-espinaca', grams: vegGrams },
        { ingredientId: 'ing-lechuga', grams: vegGrams },
        { ingredientId: 'ing-aove', grams: oilGrams },
      ],
      steps: 'Cuajar huevo pasteurizado con espinacas al horno y servir con ensalada.',
      appccNotes: 'Ovoproducto pasteurizado >= 75 °C.',
    },
    {
      id: 'rec-eco-salchichas-proc',
      name: 'Salchichas frankfurt a la plancha con tomate',
      course: 'Segundo' as const,
      mainGroup: 'Carne roja' as const,
      technique: 'Plancha' as const,
      ingredients: [
        { ingredientId: 'ing-salchicha-proc', grams: baseGrams },
        { ingredientId: 'ing-tomate-triturado', grams: vegGrams },
      ],
      steps: 'Plancha rápida.',
      appccNotes: 'Control térmico.',
    },
  ];

  return {
    ingredients,
    recipes: [...INITIAL_RECIPES, ...extraRecipes],
  };
}

test('Ecocomedores de Canarias profile defines official name, seasonal wheels (4w Frío / 6w Calor), and complete Tabla Madre rules', () => {
  assert.equal(
    ECOCOMEDORES_CANARIAS_PROFILE.name,
    'Ecocomedores de Canarias (Guía Canarias / Perseo / ALIPA)'
  );
  assert.equal(SEASONAL_WHEELS.frio.cycleWeeks, 4);
  assert.equal(SEASONAL_WHEELS.calor.cycleWeeks, 6);
  assert.equal(getSeasonalWheelCycleWeeks('frio'), 4);
  assert.equal(getSeasonalWheelCycleWeeks('calor'), 6);

  const ecoRules = createEcocomedoresCanariasRules(2.8);
  assert.equal(inferNormativeProfileIdFromRules(ecoRules), 'ecocomedores_canarias');
  assert.equal(inferNormativeProfileIdFromRules(INITIAL_RULES), 'base');

  // Verificar presencia de todas las reglas clave de la Tabla Madre
  assert.ok(ecoRules.some((r) => r.kind === 'daily_vegetables' && r.min === 5));
  assert.ok(ecoRules.some((r) => r.kind === 'carb_base_frequency' && r.carbBase === 'pasta' && r.min === 1 && r.max === 1));
  assert.ok(ecoRules.some((r) => r.kind === 'carb_base_frequency' && r.carbBase === 'arroz' && r.min === 1 && r.max === 1));
  assert.ok(ecoRules.some((r) => r.kind === 'carb_base_frequency' && r.carbBase === 'papa' && r.min === 1 && r.max === 1));
  assert.ok(ecoRules.some((r) => r.kind === 'carb_base_frequency' && r.carbBase === 'batata' && r.min === 1 && r.max === 1));
  assert.ok(ecoRules.some((r) => r.id === 'rule-eco-legumbre-primero' && r.courseScope === 'Primero' && r.min === 1 && r.max === 1));
  assert.ok(ecoRules.some((r) => r.id === 'rule-eco-legumbre-segundo' && r.courseScope === 'Segundo' && r.min === 1 && r.max === 2));
  assert.ok(ecoRules.some((r) => r.id === 'rule-eco-legumbre-total' && r.courseScope === 'Ambos' && r.min === 2 && r.max === 3));
  assert.ok(ecoRules.some((r) => r.kind === 'fish_frequency' && r.min === 1 && r.max === 2));
  assert.ok(ecoRules.some((r) => r.id === 'rule-eco-huevo' && r.min === 1 && r.max === 1));
  assert.ok(ecoRules.some((r) => r.id === 'rule-eco-carne-blanca' && r.min === 0 && r.max === 1));
  assert.ok(ecoRules.some((r) => r.id === 'rule-eco-carne-roja' && r.min === 0 && r.max === 1));
  assert.ok(ecoRules.some((r) => r.kind === 'processed_meat_limit' && r.max === 0));
  assert.ok(ecoRules.some((r) => r.kind === 'no_same_day_duplicate'));
  assert.ok(ecoRules.some((r) => r.id === 'rule-eco-aove' && r.kind === 'hygiene_guideline'));
  assert.equal(
    ecoRules.find((r) => r.kind === 'max_average_cost')?.maxCostEuro,
    2.8
  );
});

test('Ecocomedores dish classifiers distinguish carb bases, non-starchy vegetables, proteins, and processed meats', () => {
  const { ingredients, recipes } = createEcocomedoresTestCatalog();
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const recMap = new Map(recipes.map((r) => [r.id, r]));

  assert.equal(classifyRecipeCarbBase(recMap.get('rec-macarrones')!, ingMap), 'pasta');
  assert.equal(classifyRecipeCarbBase(recMap.get('rec-arroz-verduras')!, ingMap), 'arroz');
  assert.equal(classifyRecipeCarbBase(recMap.get('rec-eco-papa-verduras')!, ingMap), 'papa');
  assert.equal(classifyRecipeCarbBase(recMap.get('rec-eco-batata-crema')!, ingMap), 'batata');
  // Legumbre con patata no debe contarse como base de papa
  assert.equal(classifyRecipeCarbBase(recMap.get('rec-lentejas')!, ingMap), null);

  // Salmón con patata panadera solo lleva 20g de cebolla -> no cuenta como aporte vegetal no feculento
  assert.equal(recipeHasNonStarchyVegetables(recMap.get('rec-salmon-horno')!, ingMap), false);
  // Merluza al horno con verduras asadas sí lleva calabacín + zanahoria -> cumple
  assert.equal(recipeHasNonStarchyVegetables(recMap.get('rec-merluza-horno')!, ingMap), true);

  assert.equal(classifyRecipeProteinFamily(recMap.get('rec-eco-garbanzos-segundo')!, ingMap), 'legumbre');
  assert.equal(classifyRecipeProteinFamily(recMap.get('rec-merluza-horno')!, ingMap), 'pescado');
  assert.equal(classifyRecipeProteinFamily(recMap.get('rec-eco-tortilla-espinacas')!, ingMap), 'huevo');

  assert.equal(isProcessedMeatRecipe(recMap.get('rec-eco-salchichas-proc')!, ingMap), true);
  assert.equal(isProcessedMeatRecipe(recMap.get('rec-pollo-plancha')!, ingMap), false);
});

test('validateWeekMenu with Ecocomedores de Canarias passes a compliant Tabla Madre week and flags daily veg, red meat, processed meat, carb, and same-day duplicate violations', () => {
  const { ingredients, recipes } = createEcocomedoresTestCatalog();
  const ecoRules = createEcocomedoresCanariasRules(4.0);

  // Semana 100% conforme a la Tabla Madre de Ecocomedores de Canarias
  const compliantWeek = {
    weekIndex: 0,
    label: 'Semana Ecocomedores Conforme',
    days: {
      lunes: {
        primeroId: 'rec-lentejas', // Legumbre 1.º + verduras
        segundoId: 'rec-caballa-plancha', // Pescado azul + ensalada
        postreId: 'rec-manzana',
      },
      martes: {
        primeroId: 'rec-macarrones', // Pasta + tomate natural
        segundoId: 'rec-eco-garbanzos-segundo', // Legumbre 2.º + ensalada
        postreId: 'rec-platano',
      },
      miercoles: {
        primeroId: 'rec-eco-papa-verduras', // Papa + verduras
        segundoId: 'rec-eco-tortilla-espinacas', // Huevo + espinacas y ensalada (sin repetir papa)
        postreId: 'rec-yogur',
      },
      jueves: {
        primeroId: 'rec-arroz-verduras', // Arroz + verduras
        segundoId: 'rec-merluza-horno', // Pescado blanco + verduras asadas
        postreId: 'rec-naranja',
      },
      viernes: {
        primeroId: 'rec-eco-batata-crema', // Batata + calabacín/zanahoria
        segundoId: 'rec-pollo-plancha', // Carne blanca + zanahoria/lechuga
        postreId: 'rec-manzana',
      },
    },
  };

  const ok = validateWeekMenu(compliantWeek, recipes, ingredients, ecoRules, DEFAULT_SCHOOL.diners);
  assert.equal(
    ok.isFullyCompliant,
    true,
    `Expected Ecocomedores compliant week, failed: ${ok.evaluations
      .filter((e) => e.status === 'fail')
      .map((e) => `${e.rule.id}: ${e.message}`)
      .join(' | ')}`
  );

  // Semana con múltiples incumplimientos críticos:
  // - Lunes: repite Legumbre en 1.º y 2.º
  // - Martes: falta verdura en 2.º (salmón con patata panadera)
  // - Miércoles: repite Papa en 1.º y 2.º (papas + tortilla de patata)
  // - Jueves y Viernes: carne roja (2/sem > máx 1) + carne procesada (salchichas frankfurt) + falta batata
  const brokenWeek = {
    weekIndex: 1,
    label: 'Semana con alertas Ecocomedores',
    days: {
      lunes: {
        primeroId: 'rec-lentejas',
        segundoId: 'rec-eco-garbanzos-segundo',
        postreId: 'rec-manzana',
      },
      martes: {
        primeroId: 'rec-macarrones',
        segundoId: 'rec-salmon-horno',
        postreId: 'rec-platano',
      },
      miercoles: {
        primeroId: 'rec-eco-papa-verduras',
        segundoId: 'rec-tortilla-patata',
        postreId: 'rec-yogur',
      },
      jueves: {
        primeroId: 'rec-arroz-verduras',
        segundoId: 'rec-ternera-guisada',
        postreId: 'rec-naranja',
      },
      viernes: {
        primeroId: 'rec-arroz-verduras', // Falta batata y excede arroz
        segundoId: 'rec-eco-salchichas-proc', // Carne roja #2 + procesada
        postreId: 'rec-manzana',
      },
    },
  };

  const bad = validateWeekMenu(brokenWeek, recipes, ingredients, ecoRules, DEFAULT_SCHOOL.diners);
  assert.equal(bad.isFullyCompliant, false);

  const vegEval = bad.evaluations.find((e) => e.rule.kind === 'daily_vegetables');
  assert.equal(vegEval?.status, 'fail');
  assert.ok(vegEval?.failingDays.includes('martes'));

  const sameDayEval = bad.evaluations.find((e) => e.rule.kind === 'no_same_day_duplicate');
  assert.equal(sameDayEval?.status, 'fail');
  assert.ok(sameDayEval?.failingDays.includes('lunes'));
  assert.ok(sameDayEval?.failingDays.includes('miercoles'));

  const redMeatEval = bad.evaluations.find((e) => e.rule.id === 'rule-eco-carne-roja');
  assert.equal(redMeatEval?.status, 'fail');

  const processedEval = bad.evaluations.find((e) => e.rule.kind === 'processed_meat_limit');
  assert.equal(processedEval?.status, 'fail');
  assert.ok(processedEval?.failingDays.includes('viernes'));

  const batataEval = bad.evaluations.find((e) => e.rule.id === 'rule-eco-batata-primero');
  assert.equal(batataEval?.status, 'fail');
});

test('generateViableWeekMenu produces a 100% compliant menu under Ecocomedores de Canarias profile and respects seasonal wheel cycleWeeks', () => {
  const { ingredients, recipes } = createEcocomedoresTestCatalog();
  const ecoRules = createEcocomedoresCanariasRules(4.0);

  const generated = generateViableWeekMenu(
    0,
    'Semana Ecocomedores Generada',
    recipes,
    ingredients,
    ecoRules,
    DEFAULT_SCHOOL.diners,
    0,
    undefined,
    {
      menusByDate: {},
      targetMondayKey: '2026-11-16',
      cycleWeeks: getSeasonalWheelCycleWeeks('frio'),
    }
  );

  const validation = validateWeekMenu(
    generated.week,
    recipes,
    ingredients,
    ecoRules,
    DEFAULT_SCHOOL.diners
  );

  assert.equal(
    generated.compliant,
    true,
    `Expected Ecocomedores auto-generation to be 100% compliant, failed: ${validation.evaluations
      .filter((e) => e.status === 'fail')
      .map((e) => `${e.rule.id}: ${e.message}`)
      .join(' | ')}`
  );
  assert.equal(validation.failedCount, 0);

  // Verificar que Rueda de Frío (4 semanas = 28 días) vs Rueda de Calor (6 semanas = 42 días) ajusta la ventana de ciclo
  const menus5WeeksAgo = {
    '2026-10-12': {
      primeroId: 'rec-lentejas',
      segundoId: 'rec-pollo-plancha',
      postreId: 'rec-manzana',
    },
  };
  const frioHistory = analyzeRecentMenuHistory({
    menusByDate: menus5WeeksAgo,
    targetMondayKey: '2026-11-16', // 35 días después (> 28 días de Rueda de Frío, <= 42 días de Rueda de Calor)
    cycleWeeks: 4,
  });
  const calorHistory = analyzeRecentMenuHistory({
    menusByDate: menus5WeeksAgo,
    targetMondayKey: '2026-11-16',
    cycleWeeks: 6,
  });

  assert.equal(frioHistory.servedInLast6Weeks.has('rec-lentejas'), false);
  assert.equal(calorHistory.servedInLast6Weeks.has('rec-lentejas'), true);
});

// ============================================================================
// Pruebas de sincronización robusta con Supabase (`public.user_data`)
// ============================================================================

test('resolveSupabaseEnvConfig & isSupabaseConfigured never force local mode when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY exist', () => {
  try {
    const valid = resolveSupabaseEnvConfig({
      url: '  https://myproject.supabase.co  ',
      anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.real-anon-key',
    });
    assert.equal(valid.isConfigured, true);
    assert.equal(valid.url, 'https://myproject.supabase.co');
    assert.equal(
      valid.anonKey,
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.real-anon-key'
    );

    setSupabaseEnvOverrideForTests({
      url: 'https://ceplus-prod.supabase.co',
      anonKey: 'sb_publishable_real_anon_key_123456',
    });
    assert.equal(isSupabaseConfigured(), true);

    // Placeholders o cadenas vacías no deben activar Supabase falso
    setSupabaseEnvOverrideForTests({
      url: 'https://your-project-ref.supabase.co',
      anonKey: 'your-supabase-anon-public-key',
    });
    assert.equal(isSupabaseConfigured(), false);

    setSupabaseEnvOverrideForTests({ url: '', anonKey: '' });
    assert.equal(isSupabaseConfigured(), false);
  } finally {
    setSupabaseEnvOverrideForTests(null);
  }
});

test('cloudStorageService enforces active supabase.auth.getUser() session before reading or writing public.user_data', async () => {
  const mem = createMemoryStorage();
  let dbCalls = 0;
  let activeAuthUser: { id: string; email?: string | null } | null = null;
  let authError: { message: string } | null = null;

  const mockDb: SupabaseUserDataClientLike = {
    auth: {
      async getUser() {
        return { data: { user: activeAuthUser }, error: authError };
      },
    },
    from() {
      dbCalls += 1;
      return {
        select() {
          return {
            eq() {
              return {
                async single() {
                  return {
                    data: null,
                    error: { code: 'PGRST116', message: '0 rows' },
                  };
                },
              };
            },
          };
        },
        async upsert() {
          return { error: null };
        },
      };
    },
  };

  const user = {
    id: 'uuid-session-check',
    fullName: 'CEIP Tincer',
    email: 'ceiptincer@ceplus.app',
    role: 'user' as const,
    verified: true,
    createdAt: new Date().toISOString(),
    initialSchoolName: 'CEIP Tincer',
  };

  const originalConsoleError = console.error;
  const loggedErrors: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    loggedErrors.push(args);
  };

  setSupabaseDbClientForTests(mockDb);
  try {
    // 1. Sin sesión activa en Supabase -> bloquea lectura/escritura, registra console.error y devuelve error visible
    activeAuthUser = null;
    const loadNoSession = await loadCloudUserAppState(user, mem);
    assert.equal(dbCalls, 0);
    assert.equal(loadNoSession.source, 'cache');
    assert.ok(loadNoSession.error && loadNoSession.error.length > 0);
    assert.ok(loggedErrors.length >= 1);

    const saveNoSession = await saveCloudUserAppState(
      user.id,
      loadNoSession.state,
      mem,
      { userEmail: user.email }
    );
    assert.equal(saveNoSession.ok, false);
    assert.ok(saveNoSession.error && saveNoSession.error.length > 0);
    assert.equal(dbCalls, 0);

    // 2. Sesión activa con otro user_id -> bloquea escritura cruzada
    activeAuthUser = { id: 'uuid-other-user', email: 'otro@centro.es' };
    const saveMismatch = await saveCloudUserAppState(
      user.id,
      loadNoSession.state,
      mem,
      { userEmail: user.email }
    );
    assert.equal(saveMismatch.ok, false);
    assert.equal(dbCalls, 0);

    // 3. Sesión activa válida -> permite leer y escribir en public.user_data
    activeAuthUser = { id: user.id, email: user.email };
    const saveOk = await saveCloudUserAppState(
      user.id,
      loadNoSession.state,
      mem,
      { userEmail: user.email }
    );
    assert.equal(saveOk.ok, true);
    assert.equal(dbCalls, 1);
  } finally {
    console.error = originalConsoleError;
    setSupabaseDbClientForTests(null);
  }
});

test('cloudStorageService enforces cloud-first precedence over stale localStorage AND auto-migrates local data (including deliveryNotesArchive) when cloud row is missing or empty', async () => {
  const mem = createMemoryStorage();
  const cloudRows = new Map<string, unknown>();
  const upserts: Array<{
    values: Record<string, unknown>;
    options?: { onConflict?: string };
  }> = [];

  const tincerUser = {
    id: 'uuid-tincer-cloud-99',
    fullName: 'CEIP Tincer',
    email: 'ceiptincer@ceplus.app',
    role: 'user' as const,
    verified: true,
    createdAt: new Date().toISOString(),
    initialSchoolName: 'CEIP Tincer',
  };

  const mockDb: SupabaseUserDataClientLike = {
    auth: {
      async getUser() {
        return {
          data: { user: { id: tincerUser.id, email: tincerUser.email } },
          error: null,
        };
      },
    },
    from(table) {
      assert.equal(table, 'user_data');
      return {
        select(cols) {
          assert.equal(cols, 'data');
          return {
            eq(col, val) {
              assert.equal(col, 'user_id');
              return {
                async single() {
                  if (!cloudRows.has(val)) {
                    return {
                      data: null,
                      error: { code: 'PGRST116', message: '0 rows' },
                    };
                  }
                  return {
                    data: { user_id: val, data: cloudRows.get(val) },
                    error: null,
                  };
                },
              };
            },
          };
        },
        async upsert(values, options) {
          upserts.push({
            values: values as unknown as Record<string, unknown>,
            options,
          });
          cloudRows.set(values.user_id, values.data);
          return { error: null };
        },
      };
    },
  };

  assert.equal(isCloudDataPopulated(null), false);
  assert.equal(isCloudDataPopulated({}), false);

  setSupabaseDbClientForTests(mockDb);
  try {
    // 1. Escenario migración automática: el navegador ya tiene datos locales previos (y albaranes)
    //    pero la fila en Supabase está vacía `{}`. Debe subirlos automáticamente con upsert.
    const localState = createEmptyUserState(tincerUser);
    const localNote = buildArchivedDeliveryNote({
      schoolId: localState.schools[0].id,
      schoolName: localState.schools[0].name,
      note: {
        supplierName: 'Frutas Canarias SL',
        documentDate: '2026-10-14',
        documentNumber: 'ALB-2026-88',
        items: [
          {
            id: 'it-1',
            productName: 'Plátano de Canarias',
            quantity: 20,
            unit: 'kg',
            unitPrice: 1.8,
            vatPercent: 0,
            totalAmount: 36,
          },
        ],
      },
      createdIngredientsCount: 1,
      updatedIngredientsCount: 0,
    });
    const populatedLocal = {
      ...localState,
      sharedIngredients: [INITIAL_INGREDIENTS[0]],
      deliveryNotesArchive: [localNote],
    };
    saveUserAppState(tincerUser.id, populatedLocal, mem);
    cloudRows.set(tincerUser.id, {}); // Fila vacía en Supabase

    const migrated = await loadCloudUserAppState(tincerUser, mem);
    assert.equal(migrated.source, 'migrated');
    assert.equal(migrated.error, undefined);
    assert.equal(migrated.state.sharedIngredients.length, 1);
    assert.equal(migrated.state.deliveryNotesArchive?.length, 1);
    assert.equal(upserts.length, 1);
    assert.equal(upserts[0].options?.onConflict, 'user_id');
    assert.equal(upserts[0].values.user_id, tincerUser.id);
    assert.equal(upserts[0].values.usuario_email, 'ceiptincer@ceplus.app');
    assert.equal(upserts[0].values.nombre_centro, 'CEIP Tincer');

    // 2. Escenario nube manda siempre sobre localStorage:
    //    Otro dispositivo guarda 2 ingredientes nuevos en Supabase mientras localStorage tiene caché antigua.
    const newerCloudState = {
      ...migrated.state,
      sharedIngredients: [
        INITIAL_INGREDIENTS[0],
        INITIAL_INGREDIENTS[1],
        INITIAL_INGREDIENTS[2],
      ],
    };
    cloudRows.set(tincerUser.id, newerCloudState);

    const fromCloud = await loadCloudUserAppState(tincerUser, mem);
    assert.equal(fromCloud.source, 'cloud');
    assert.equal(fromCloud.state.sharedIngredients.length, 3);
    assert.equal(fromCloud.state.deliveryNotesArchive?.length, 1);

    // La caché secundaria de localStorage debe haber quedado actualizada con la nube
    const refreshedCache = loadUserAppState(tincerUser, mem);
    assert.equal(refreshedCache.sharedIngredients.length, 3);
    assert.equal(refreshedCache.deliveryNotesArchive?.length, 1);
  } finally {
    setSupabaseDbClientForTests(null);
  }
});

test('cloudStorageService never silences Supabase errors: logs console.error, notifies UI callback, and supports retryLastFailed', async () => {
  const mem = createMemoryStorage();
  let shouldFailUpsert = true;

  const user = {
    id: 'uuid-error-test',
    fullName: 'CEIP Prueba Error',
    email: 'error@ceplus.app',
    role: 'user' as const,
    verified: true,
    createdAt: new Date().toISOString(),
    initialSchoolName: 'CEIP Prueba Error',
  };

  const mockDb: SupabaseUserDataClientLike = {
    auth: {
      async getUser() {
        return { data: { user: { id: user.id, email: user.email } }, error: null };
      },
    },
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                async single() {
                  return {
                    data: null,
                    error: {
                      code: '42501',
                      message: 'new row violates row-level security policy',
                    },
                  };
                },
              };
            },
          };
        },
        async upsert() {
          if (shouldFailUpsert) {
            return {
              error: {
                code: '42501',
                message: 'permission denied for table user_data',
              },
            };
          }
          return { error: null };
        },
      };
    },
  };

  const originalConsoleError = console.error;
  const loggedErrors: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    loggedErrors.push(args);
  };

  setSupabaseDbClientForTests(mockDb);
  try {
    // 1. Error en select -> console.error + error propagado
    const loadRes = await loadCloudUserAppState(user, mem);
    assert.equal(loadRes.source, 'cache');
    assert.equal(loadRes.error, 'new row violates row-level security policy');
    assert.ok(loggedErrors.length >= 1);

    // 2. Error en upsert debounced -> callback onSyncResult recibe el error exacto y permite reintentar
    const syncEvents: Array<{ ok: boolean; error?: string }> = [];
    const debouncer = createDebouncedCloudSaver(
      15,
      (uid, st, meta) => saveCloudUserAppState(uid, st, mem, meta),
      mem,
      (result) => syncEvents.push(result)
    );

    debouncer.schedule(user.id, loadRes.state, { userEmail: user.email });
    await debouncer.flush();

    assert.equal(syncEvents.length, 1);
    assert.equal(syncEvents[0].ok, false);
    assert.equal(syncEvents[0].error, 'permission denied for table user_data');

    // 3. Reintentar una vez resuelto el error -> ok: true limpia el aviso
    shouldFailUpsert = false;
    const retryRes = await debouncer.retryLastFailed();
    assert.equal(retryRes?.ok, true);
    assert.equal(syncEvents.length, 2);
    assert.equal(syncEvents[1].ok, true);
  } finally {
    console.error = originalConsoleError;
    setSupabaseDbClientForTests(null);
  }
});

// ============================================================================
// Pruebas del módulo independiente de Guarniciones
// ============================================================================

test('sideDishUtils: formatSecondWithSideDish combines naturally without redundancy and splitMainAndSideDish splits side dishes cleanly', () => {
  // Combinación natural en español
  assert.equal(
    formatSecondWithSideDish('Pollo al horno', 'Ensalada variada'),
    'Pollo al horno con Ensalada variada'
  );
  assert.equal(
    formatSecondWithSideDish('Abadejo a la plancha', 'Papas arrugadas'),
    'Abadejo a la plancha con Papas arrugadas'
  );
  assert.equal(
    formatSecondWithSideDish('Pollo al horno', null),
    'Pollo al horno'
  );

  // Evita redundancia cuando el 2.º plato ya contiene "con ..." o menciona la guarnición
  assert.equal(
    formatSecondWithSideDish('Merluza al horno con limón', 'Papas arrugadas'),
    'Merluza al horno con limón y Papas arrugadas'
  );
  assert.equal(
    formatSecondWithSideDish('Pollo a la plancha con ensalada', 'Ensalada variada'),
    'Pollo a la plancha con ensalada'
  );
  assert.equal(
    formatSecondWithSideDish('Abadejo con papas arrugadas', 'Papas arrugadas'),
    'Abadejo con papas arrugadas'
  );

  // Detección de guarniciones sueltas vs platos principales
  assert.equal(isSideDishName('Ensalada variada'), true);
  assert.equal(isSideDishName('Papas arrugadas'), true);
  assert.equal(isSideDishName('Verduras salteadas'), true);
  assert.equal(isSideDishName('Arroz blanco'), true);
  assert.equal(isSideDishName('Pollo al horno'), false);
  assert.equal(isSideDishName('Lentejas estofadas con verduras'), false);
  assert.equal(isSideDishName('Manzana fresca'), false);

  // Separación de platos combinados sin romper primeros platos integrales
  assert.deepEqual(splitMainAndSideDish('Pollo al horno con ensalada variada'), {
    mainDish: 'Pollo al horno',
    sideDish: 'Ensalada variada',
  });
  assert.deepEqual(splitMainAndSideDish('Abadejo a la plancha con papas arrugadas'), {
    mainDish: 'Abadejo a la plancha',
    sideDish: 'Papas arrugadas',
  });
  assert.deepEqual(splitMainAndSideDish('Lentejas estofadas con verduras'), {
    mainDish: 'Lentejas estofadas con verduras',
    sideDish: null,
  });
  assert.deepEqual(splitMainAndSideDish('Arroz con verduras'), {
    mainDish: 'Arroz con verduras',
    sideDish: null,
  });

  // Clasificación semántica de guarniciones del catálogo inicial
  const ingMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));
  const ensalada = INITIAL_RECIPES.find((r) => r.id === 'rec-guarn-ensalada-variada')!;
  const papas = INITIAL_RECIPES.find((r) => r.id === 'rec-guarn-papas-arrugadas')!;
  const arrozBlanco = INITIAL_RECIPES.find((r) => r.id === 'rec-guarn-arroz-blanco')!;
  assert.equal(classifySideDishKind(ensalada, ingMap), 'ensalada');
  assert.equal(isVegetableOrSaladSideDish(ensalada, ingMap), true);
  assert.equal(classifySideDishKind(papas, ingMap), 'papa_batata');
  assert.equal(isVegetableOrSaladSideDish(papas, ingMap), false);
  assert.equal(classifySideDishKind(arrozBlanco, ingMap), 'cereal');
});

test('Import auto-separation: splitImportedDishEntries and schoolInitialMenuImport separate side dishes into Guarnición and link guarnicionId', () => {
  // 1. Importador de lista de platos
  const entries = splitImportedDishEntries([
    'Lentejas estofadas con verduras',
    'Pollo al horno con ensalada variada',
    'Abadejo a la plancha con papas arrugadas',
    'Ensalada variada', // duplicada -> debe deduplicarse
  ]);

  assert.equal(entries.length, 5);
  assert.equal(entries[0].dishName, 'Lentejas estofadas con verduras');
  assert.equal(entries[0].courseHint, undefined);
  assert.equal(entries[1].dishName, 'Pollo al horno');
  assert.equal(entries[2].dishName, 'Ensalada variada');
  assert.equal(entries[2].courseHint, 'Guarnición');
  assert.equal(entries[3].dishName, 'Abadejo a la plancha');
  assert.equal(entries[4].dishName, 'Papas arrugadas');
  assert.equal(entries[4].courseHint, 'Guarnición');

  // 2. Importador de menú completo (PDF/Word/Imagen)
  const extractedDoc: ExtractedInitialMenuDocument = {
    fileName: 'menu-semana.pdf',
    summary: 'Menú semanal de prueba',
    hasExplicitDates: true,
    days: [
      {
        date: '2026-11-16',
        dayOfWeek: 'lunes',
        primero: 'Lentejas estofadas con verduras',
        segundo: 'Abadejo a la plancha con papas arrugadas al horno',
        postre: 'Manzana fresca de temporada',
      },
      {
        date: '2026-11-17',
        dayOfWeek: 'martes',
        primero: 'Crema de calabacín y puerro',
        segundo: 'Pechuga de pollo a la plancha',
        guarnicion: 'Ensalada variada de lechuga y zanahoria',
        postre: 'Yogur natural sin azúcar añadido',
      },
    ],
  };

  const pendingInfo = collectUniqueDishesToGenerate(
    extractedDoc.days,
    INITIAL_RECIPES
  );
  // "Papas arrugadas al horno" y "Ensalada variada de lechuga y zanahoria" ya existen en INITIAL_RECIPES como Guarnición -> se reutilizan
  // "Abadejo a la plancha" es nuevo como Segundo
  assert.equal(
    pendingInfo.pending.some(
      (p) => p.dishName === 'Abadejo a la plancha' && p.courseHint === 'Segundo'
    ),
    true
  );
  assert.equal(
    pendingInfo.pending.some((p) => p.dishName.toLowerCase().includes('papas arrugadas')),
    false
  );

  const commit = buildSchoolInitialMenuImportCommit({
    extractedDoc,
    generatedDrafts: [
      {
        tempId: 'tmp-abadejo',
        sourceDishName: 'Abadejo a la plancha',
        name: 'Abadejo a la plancha',
        course: 'Segundo',
        mainGroup: 'Pescado blanco',
        technique: 'Plancha',
        steps: 'Cocinar a la plancha.',
        appccNotes: 'Centro >= 75 °C.',
        ingredients: [
          {
            name: 'Merluza en filetes sin espina',
            matchedIngredientId: 'ing-merluza',
            grams: { infantil: 60, primaria1: 80, primaria2: 100 },
            estimatedPricePerUnit: 8.5,
            unit: 'kg',
            wastePercent: 5,
            nutritionalGroup: 'Pescado blanco',
            productType: 'Pescado',
            season: 'Todo el año',
            allergens: ['pescado'],
          },
        ],
        selected: true,
      },
    ],
    existingRecipes: INITIAL_RECIPES,
    existingIngredients: INITIAL_INGREDIENTS,
    idTimestamp: 1700000001000,
  });

  assert.equal(commit.menusByDate['2026-11-16']?.guarnicionId, 'rec-guarn-papas-arrugadas');
  assert.equal(commit.menusByDate['2026-11-17']?.guarnicionId, 'rec-guarn-ensalada-variada');
  assert.ok(commit.menusByDate['2026-11-16']?.segundoId);
});

test('Motor Normativo & Guarniciones: validates independent Guarnición rules, daily vegetables via side dish, same-day carb duplicate, and allows Sin guarnición', () => {
  const diners = { infantil: 60, primaria1: 120, primaria2: 100 };

  // Semana donde el 2.º plato NO tiene verdura, pero la Guarnición aporta Ensalada/Verdura
  const weekWithVegSideDish: WeekMenu = {
    weekIndex: 0,
    label: 'Semana Guarniciones',
    days: {
      lunes: {
        primeroId: 'rec-lentejas',
        segundoId: 'rec-caballa-plancha',
        guarnicionId: 'rec-guarn-ensalada-variada',
        postreId: 'rec-manzana',
      },
      martes: {
        primeroId: 'rec-crema-calabacin',
        segundoId: 'rec-pollo-plancha',
        guarnicionId: null, // Sin guarnición -> NO debe disparar alerta de día incompleto
        postreId: 'rec-naranja',
      },
      miercoles: {
        primeroId: 'rec-arroz-verduras',
        segundoId: 'rec-merluza-horno',
        guarnicionId: 'rec-guarn-arroz-blanco', // Duplica cereal/arroz con el 1.º
        postreId: 'rec-platano',
      },
      jueves: {
        primeroId: 'rec-garbanzos',
        segundoId: 'rec-tortilla-patata',
        guarnicionId: 'rec-guarn-ensalada-verde',
        postreId: 'rec-yogur',
      },
      viernes: {
        primeroId: 'rec-macarrones',
        segundoId: 'rec-ternera-guisada',
        guarnicionId: 'rec-guarn-verduras-salteadas',
        postreId: 'rec-manzana',
      },
    },
  };

  const customRules: RegulatoryRule[] = [
    {
      id: 'rule-guarn-verdura',
      name: 'Guarniciones vegetales (mín. 3/semana)',
      description: 'Mínimo 3 guarniciones de verdura/ensalada a la semana',
      enabled: true,
      period: 'semanal',
      kind: 'group_frequency',
      targetGroups: ['Verdura'],
      courseScope: 'Guarnición',
      min: 3,
    },
    {
      id: 'rule-daily-veg-check',
      name: 'Verduras diarias (2 aportes)',
      description: '1.º + 2.º/Guarnición',
      enabled: true,
      period: 'semanal',
      kind: 'daily_vegetables',
      min: 5,
    },
    {
      id: 'rule-no-dup-check',
      name: 'Sin duplicar grupo mismo día',
      description: 'No repetir hidrato en 1.º y guarnición',
      enabled: true,
      period: 'semanal',
      kind: 'no_same_day_duplicate',
    },
  ];

  const validation = validateWeekMenu(
    weekWithVegSideDish,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    customRules,
    diners
  );

  // "Sin guarnición" el martes NO genera incompleteDays
  assert.equal(validation.incompleteDays.length, 0);

  // Regla independiente de Guarniciones de verdura: lunes, jueves, viernes = 3 -> pass
  const guarnRuleEval = validation.evaluations.find(
    (e) => e.rule.id === 'rule-guarn-verdura'
  )!;
  assert.equal(guarnRuleEval.status, 'pass');
  assert.ok(guarnRuleEval.actualLabel.startsWith('3'));

  // Regla daily_vegetables: lunes cumple gracias a la guarnición Ensalada variada
  const dailyVegEval = validation.evaluations.find(
    (e) => e.rule.id === 'rule-daily-veg-check'
  )!;
  assert.equal(dailyVegEval.failingDays.includes('lunes'), false);

  // Regla no_same_day_duplicate: miércoles detecta duplicidad de arroz entre 1.º y Guarnición
  const dupEval = validation.evaluations.find(
    (e) => e.rule.id === 'rule-no-dup-check'
  )!;
  assert.equal(dupEval.status, 'fail');
  assert.equal(dupEval.failingDays.includes('miercoles'), true);
});

test('Auto-generator with Guarniciones assigns coherent side dishes, avoids carb duplication, and satisfies Guarnición + Ecocomedores rules', () => {
  const { ingredients, recipes } = createEcocomedoresTestCatalog();
  const ecoRules = createEcocomedoresCanariasRules(4.0);
  const rulesWithSideDishRule: RegulatoryRule[] = [
    ...ecoRules,
    {
      id: 'rule-guarn-veg-min',
      name: 'Guarniciones de ensalada/verdura',
      description: 'Mínimo 3 guarniciones vegetales por semana',
      enabled: true,
      period: 'semanal',
      kind: 'group_frequency',
      targetGroups: ['Verdura'],
      courseScope: 'Guarnición',
      min: 3,
    },
  ];

  // Asegurar que el catálogo incluye las guarniciones base
  const existingIds = new Set(recipes.map((r) => r.id));
  const catalogWithSideDishes: Recipe[] = [
    ...recipes,
    ...INITIAL_RECIPES.filter(
      (r) => r.course === 'Guarnición' && !existingIds.has(r.id)
    ),
  ];

  const generated = generateViableWeekMenu(
    0,
    'Semana Guarniciones Auto',
    catalogWithSideDishes,
    ingredients,
    rulesWithSideDishRule,
    DEFAULT_SCHOOL.diners
  );

  const val = validateWeekMenu(
    generated.week,
    catalogWithSideDishes,
    ingredients,
    rulesWithSideDishRule,
    DEFAULT_SCHOOL.diners
  );

  assert.equal(
    generated.compliant,
    true,
    `Expected auto-generation with Guarniciones to be 100% compliant, failed: ${val.evaluations
      .filter((e) => e.status === 'fail')
      .map((e) => `${e.rule.id}: ${e.message}`)
      .join(' | ')}`
  );
  assert.equal(val.failedCount, 0);

  // Verificar que se asignaron guarniciones del curso 'Guarnición'
  const recipesMap = new Map(catalogWithSideDishes.map((r) => [r.id, r]));
  const assignedSideDishes = DAYS_OF_WEEK.map(
    (d) => generated.week.days[d.id].guarnicionId
  ).filter(Boolean);
  assert.ok(assignedSideDishes.length >= 3);
  for (const id of assignedSideDishes) {
    assert.equal(recipesMap.get(id!)?.course, 'Guarnición');
  }
});

test('Procurement, Weekly Menu Export, Technical Sheet DOCX, Deletion & Supabase Sync fully support Guarniciones', async () => {
  const initialState = createInitialState();
  const school = initialState.schools[0];
  const recipesMap = new Map(INITIAL_RECIPES.map((r) => [r.id, r]));
  const ingredientsMap = new Map(INITIAL_INGREDIENTS.map((i) => [i.id, i]));

  // 1. Coste diario y explosión de Pedidos incluyen los ingredientes de la guarnición
  const dayWithoutSide: DayMenu = {
    primeroId: 'rec-lentejas',
    segundoId: 'rec-pollo-plancha',
    guarnicionId: null,
    postreId: 'rec-manzana',
  };
  const dayWithSide: DayMenu = {
    ...dayWithoutSide,
    guarnicionId: 'rec-guarn-papas-arrugadas',
  };

  const costWithout = calculateDayMenuCost(
    dayWithoutSide,
    recipesMap,
    ingredientsMap,
    school.diners
  );
  const costWith = calculateDayMenuCost(
    dayWithSide,
    recipesMap,
    ingredientsMap,
    school.diners
  );
  assert.ok(costWith.average > costWithout.average);

  const weekWithout: WeekMenu = {
    weekIndex: 0,
    label: 'Sin guarnición',
    days: {
      lunes: dayWithoutSide,
      martes: { primeroId: null, segundoId: null, guarnicionId: null, postreId: null },
      miercoles: { primeroId: null, segundoId: null, guarnicionId: null, postreId: null },
      jueves: { primeroId: null, segundoId: null, guarnicionId: null, postreId: null },
      viernes: { primeroId: null, segundoId: null, guarnicionId: null, postreId: null },
    },
  };
  const weekWith: WeekMenu = {
    ...weekWithout,
    label: 'Con guarnición',
    days: { ...weekWithout.days, lunes: dayWithSide },
  };
  const procWithout = calculateProcurementExplosion(
    weekWithout,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    school.diners
  );
  const procWith = calculateProcurementExplosion(
    weekWith,
    INITIAL_RECIPES,
    INITIAL_INGREDIENTS,
    school.diners
  );
  assert.ok(procWith.totalCost > procWithout.totalCost);
  const allProcItems = procWith.groups.flatMap((g) => g.items);
  assert.ok(
    allProcItems.some((item) => item.ingredient.id === 'ing-patata'),
    'Procurement explosion must include Patata from Papas arrugadas side dish'
  );

  // 2. Exportación de menú semanal HTML y texto plano combinan 2.º plato + guarnición naturalmente
  const weekInfo = getMonthSchoolWeeks(2026, 10)[0];
  const html = renderWeeklyMenuHtml({
    school,
    weekInfo,
    weekMenu: weekWith,
    holidaysByDate: {},
    recipesMap,
    ingredientsMap,
  });
  assert.ok(
    html.includes(
      'Pechuga de pollo a la plancha con zanahoria salteada y Papas arrugadas al horno'
    ),
    'HTML menu export should naturally combine 2nd dish and side dish without redundant con'
  );

  const plainText = buildWeeklyMenuPlainTextSummary({
    school,
    weekInfo,
    weekMenu: weekWith,
    holidaysByDate: {},
    recipesMap,
  });
  assert.ok(
    plainText.includes(
      'Pechuga de pollo a la plancha con zanahoria salteada y Papas arrugadas al horno'
    )
  );

  // 3. Ficha técnica .docx de una Guarnición genera Word válido sin errores
  const guarnRecipe = INITIAL_RECIPES.find((r) => r.id === 'rec-guarn-ensalada-variada')!;
  const docxBytes = await buildTechnicalSheetDocxBytes({
    recipe: guarnRecipe,
    ingredientsMap,
    school,
  });
  assert.ok(docxBytes.length > 1000);

  // 4. Eliminar una guarnición limpia `guarnicionId` en menusByDate
  const cleanedMenus = removeRecipeFromMenusByDate(
    { '2026-11-16': dayWithSide },
    'rec-guarn-papas-arrugadas'
  );
  assert.equal(cleanedMenus.nextMenusByDate['2026-11-16']?.guarnicionId, null);
  assert.equal(cleanedMenus.nextMenusByDate['2026-11-16']?.segundoId, 'rec-pollo-plancha');
  assert.equal(cleanedMenus.clearedSlotsCount, 1);

  // 5. Persistencia localStorage/Supabase conserva `guarnicionId` y recetas `Guarnición`
  const mem = createMemoryStorage();
  const testUser: AuthUser = {
    id: 'user-guarn-test',
    email: 'guarn@ceplus.app',
    fullName: 'Coordinador Guarniciones',
    role: 'user',
    verified: true,
    createdAt: '2026-11-16T08:00:00.000Z',
  };
  const stateToSave = {
    ...initialState,
    schools: initialState.schools.map((s, idx) =>
      idx === 0
        ? {
            ...s,
            menusByDate: {
              ...s.menusByDate,
              '2026-11-16': dayWithSide,
            },
          }
        : s
    ),
  };
  saveUserAppState(testUser.id, stateToSave, mem);
  const reloaded = loadUserAppState(testUser, mem);
  assert.equal(
    reloaded.schools[0].menusByDate['2026-11-16']?.guarnicionId,
    'rec-guarn-papas-arrugadas'
  );
  assert.ok(
    reloaded.sharedRecipes.some((r) => r.course === 'Guarnición'),
    'Persisted catalog must preserve Guarnición recipes'
  );
});

test('Novedades 48-hour banner window, sorting, manual dismissal, and re-appearance on new novedad', () => {
  const mem = createMemoryStorage();
  const baseTime = Date.parse('2026-12-17T12:00:00.000Z');

  const older = {
    id: 'nov-1',
    titulo: 'Primera mejora',
    texto: 'Ajustes en fichas técnicas.',
    created_at: new Date(baseTime - 50 * 60 * 60 * 1000).toISOString(), // 50h atrás (>48h)
  };
  const recent = {
    id: 'nov-2',
    titulo: 'Guarniciones disponibles',
    texto: 'Ya puedes gestionar guarniciones independientes.',
    created_at: new Date(baseTime - 2 * 60 * 60 * 1000).toISOString(), // 2h atrás (<48h)
  };
  const exactBoundary = {
    id: 'nov-boundary',
    texto: 'Límite exacto de 48 horas.',
    created_at: new Date(baseTime - NOVEDAD_BANNER_DURATION_MS).toISOString(), // 48h exactas
  };
  const justBeforeBoundary = {
    id: 'nov-just-before',
    texto: 'Un segundo antes de 48 horas.',
    created_at: new Date(baseTime - (NOVEDAD_BANNER_DURATION_MS - 1000)).toISOString(),
  };

  // Ordenación de más reciente a más antigua
  const sorted = sortNovedadesDesc([older, recent]);
  assert.equal(sorted[0].id, 'nov-2');
  assert.equal(sorted[1].id, 'nov-1');

  // Ventana exacta de 48 horas
  assert.equal(isNovedadWithinBannerWindow(recent, baseTime), true);
  assert.equal(isNovedadWithinBannerWindow(justBeforeBoundary, baseTime), true);
  assert.equal(isNovedadWithinBannerWindow(exactBoundary, baseTime), false);
  assert.equal(isNovedadWithinBannerWindow(older, baseTime), false);

  // Estado descriptivo del banner para Superadmin
  assert.equal(formatNovedadBannerStatus(recent.created_at, baseTime).active, true);
  assert.equal(formatNovedadBannerStatus(older.created_at, baseTime).active, false);

  // Banner activo inicial muestra la más reciente (<48h)
  const activeBeforeDismiss = getActiveBannerNovedad([older, recent], [], baseTime);
  assert.equal(activeBeforeDismiss?.id, 'nov-2');

  // Cerrar manualmente guarda el id en localStorage y oculta esa novedad
  const dismissedAfter = dismissNovedadId('nov-2', mem);
  assert.deepEqual(dismissedAfter, ['nov-2']);
  assert.deepEqual(loadDismissedNovedadIds(mem), ['nov-2']);
  assert.equal(
    getActiveBannerNovedad([older, recent], dismissedAfter, baseTime),
    null
  );

  // Al publicar una novedad nueva (nuevo id), vuelve a mostrarse automáticamente
  const brandNew = {
    id: 'nov-3',
    titulo: 'Nueva versión',
    texto: 'Mejoras en el calendario escolar.',
    created_at: new Date(baseTime - 1000).toISOString(),
  };
  const activeAfterNew = getActiveBannerNovedad(
    [older, recent, brandNew],
    loadDismissedNovedadIds(mem),
    baseTime
  );
  assert.equal(activeAfterNew?.id, 'nov-3');

  // Pasadas las 48h exactas de brandNew, el banner desaparece automáticamente
  const after48h = baseTime + NOVEDAD_BANNER_DURATION_MS;
  assert.equal(
    getActiveBannerNovedad([older, recent, brandNew], [], after48h),
    null
  );
});

test('Novedades service integrates public.novedades in Supabase with schema fallback and localStorage backup', async () => {
  const mem = createMemoryStorage();
  const prevEnv = process.env.VITE_SUPABASE_URL;
  const prevKey = process.env.VITE_SUPABASE_ANON_KEY;

  try {
    // 1. Modo local (sin Supabase): publicar, listar y eliminar en localStorage
    setSupabaseNovedadesClientForTests(null);
    setSupabaseEnvOverrideForTests({ url: '', anonKey: '' });

    const localPub1 = await publishNovedad(
      {
        titulo: 'Aviso local 1',
        texto: 'Primera novedad en modo local.',
        createdAt: '2026-12-17T10:00:00.000Z',
      },
      mem
    );
    assert.equal(localPub1.ok, true);
    assert.equal(localPub1.source, 'local');

    const localPub2 = await publishNovedad(
      {
        texto: 'Segunda novedad más reciente.',
        createdAt: '2026-12-17T11:30:00.000Z',
      },
      mem
    );
    assert.equal(localPub2.ok, true);

    const localLoaded = await loadNovedades(mem);
    assert.equal(localLoaded.source, 'local');
    assert.equal(localLoaded.items.length, 2);
    assert.equal(localLoaded.items[0].texto, 'Segunda novedad más reciente.');
    assert.equal(localLoaded.items[1].titulo, 'Aviso local 1');

    const localDel = await deleteNovedad(localPub1.item!.id, mem);
    assert.equal(localDel.ok, true);
    assert.equal(loadLocalNovedades(mem).length, 1);

    // 2. Modo Supabase (`public.novedades`): select, insert con reintento sin columna `titulo`, delete y caché local
    const remoteRows: Array<Record<string, unknown>> = [
      {
        id: 'sb-1',
        titulo: 'Mantenimiento',
        texto: 'Actualización completada.',
        created_at: '2026-12-16T09:00:00.000Z',
      },
    ];
    let insertedPayloads: Array<Record<string, unknown>> = [];
    let simulateMissingTituloColumn = true;
    let simulateOfflineSelect = false;

    setSupabaseNovedadesClientForTests({
      from: (table: string) => {
        assert.equal(table, 'novedades');
        return {
          select: () => ({
            order: async () => {
              if (simulateOfflineSelect) {
                return { data: null, error: { message: 'Failed to fetch' } };
              }
              return { data: [...remoteRows], error: null };
            },
          }),
          insert: (values: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                insertedPayloads.push(values);
                if (simulateMissingTituloColumn && 'titulo' in values) {
                  return {
                    data: null,
                    error: {
                      code: 'PGRST204',
                      message: "Could not find the 'titulo' column of 'novedades' in the schema cache",
                    },
                  };
                }
                const created = {
                  id: `sb-${remoteRows.length + 1}`,
                  ...values,
                };
                remoteRows.unshift(created);
                return { data: created, error: null };
              },
            }),
          }),
          delete: () => ({
            eq: async (_col: string, val: string) => {
              const idx = remoteRows.findIndex((r) => String(r.id) === val);
              if (idx >= 0) remoteRows.splice(idx, 1);
              return { error: null };
            },
          }),
        };
      },
    });

    const sbLoaded = await loadNovedades(mem);
    assert.equal(sbLoaded.source, 'supabase');
    assert.equal(sbLoaded.items.length, 1);
    assert.equal(sbLoaded.items[0].id, 'sb-1');

    // Publicar con `titulo` cuando la tabla remota no tiene columna `titulo`: reintenta y conserva el texto completo
    const sbPub = await publishNovedad(
      {
        titulo: 'Novedad importante',
        texto: 'Nuevo panel de novedades activo.',
        createdAt: '2026-12-17T12:00:00.000Z',
      },
      mem
    );
    assert.equal(sbPub.ok, true);
    assert.equal(sbPub.source, 'supabase');
    assert.equal(insertedPayloads.length, 2);
    assert.ok(sbPub.item!.texto.includes('Novedad importante'));
    assert.ok(sbPub.item!.texto.includes('Nuevo panel de novedades activo.'));

    // Si falla la conexión, `loadNovedades` devuelve automáticamente el respaldo en localStorage
    simulateOfflineSelect = true;
    const offlineFallback = await loadNovedades(mem);
    assert.equal(offlineFallback.source, 'local');
    assert.equal(offlineFallback.items.length, 2);

    // Eliminar de Supabase actualiza también la caché local
    simulateOfflineSelect = false;
    const sbDel = await deleteNovedad('sb-1', mem);
    assert.equal(sbDel.ok, true);
    assert.equal(remoteRows.length, 1);
    assert.equal(loadLocalNovedades(mem).length, 1);
  } finally {
    setSupabaseNovedadesClientForTests(null);
    setSupabaseEnvOverrideForTests(null);
    if (prevEnv !== undefined) process.env.VITE_SUPABASE_URL = prevEnv;
    if (prevKey !== undefined) process.env.VITE_SUPABASE_ANON_KEY = prevKey;
  }
});

test('Superadmin global directory queries Supabase public.user_data without user_id filter, extracts fallback school names from data, and reports errors/authenticated email for RLS diagnostics', async () => {
  const superAdminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const superAdminEmail = 'pablorenzogil@gmail.com';
  const clientAId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const clientBId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  let recordedTable = '';
  let recordedSelectColumns = '';
  let recordedOrderColumn = '';
  let recordedOrderAscending: boolean | undefined;
  let eqCalled = false;
  let simulateError: { code?: string; message: string } | null = null;
  let mockRows = [
    {
      user_id: clientAId,
      usuario_email: 'ceiptincer@ceplus.app',
      nombre_centro: 'CEIP Tincer',
      updated_at: '2026-12-17T10:30:00.000Z',
      data: {
        version: 3,
        activeSchoolId: 'sch-tincer',
        currentUser: 'Directora (ceiptincer@ceplus.app)',
        schools: [
          {
            id: 'sch-tincer',
            name: 'CEIP Tincer',
            city: 'Santa Cruz de Tenerife',
            diners: { infantil: 40, primaria1: 80, primaria2: 70 },
          },
        ],
      },
    },
    {
      user_id: clientBId,
      usuario_email: '',
      nombre_centro: '',
      updated_at: '2026-12-16T09:15:00.000Z',
      data: {
        version: 3,
        activeSchoolId: 'sch-laguna',
        currentUser: 'Dirección (ceiplaguna@ceplus.app)',
        schools: [
          {
            id: 'sch-laguna',
            name: 'CEIP La Laguna',
            city: 'San Cristóbal de La Laguna',
            diners: { infantil: 30, primaria1: 50, primaria2: 40 },
          },
        ],
      },
    },
    {
      user_id: superAdminId,
      usuario_email: superAdminEmail,
      nombre_centro: 'CEIP Admin',
      updated_at: '2026-12-15T08:00:00.000Z',
      data: {
        version: 3,
        activeSchoolId: 'sch-admin',
        currentUser: `Superadmin (${superAdminEmail})`,
        schools: [{ id: 'sch-admin', name: 'CEIP Admin', city: 'Tenerife', diners: { infantil: 10, primaria1: 20, primaria2: 20 } }],
      },
    },
  ];

  const mockClient: SupabaseUserDataClientLike = {
    auth: {
      async getUser() {
        return {
          data: { user: { id: superAdminId, email: superAdminEmail } },
          error: null,
        };
      },
    },
    from(table: string) {
      recordedTable = table;
      return {
        select(columns: string) {
          recordedSelectColumns = columns;
          return {
            eq() {
              eqCalled = true;
              return {
                async single() {
                  return { data: null, error: null };
                },
              };
            },
            async order(column: string, options?: { ascending?: boolean }) {
              recordedOrderColumn = column;
              recordedOrderAscending = options?.ascending;
              if (simulateError) {
                return { data: null, error: simulateError };
              }
              return { data: mockRows, error: null };
            },
          };
        },
        async upsert() {
          return { error: null };
        },
      };
    },
  };

  try {
    setSupabaseDbClientForTests(mockClient);

    const result = await fetchAllCloudUserDataRows();
    assert.equal(result.ok, true);
    assert.equal(result.isLocalMode, false);
    assert.equal(recordedTable, 'user_data');
    assert.equal(
      recordedSelectColumns,
      'user_id, usuario_email, nombre_centro, data, updated_at'
    );
    assert.equal(recordedOrderColumn, 'updated_at');
    assert.equal(recordedOrderAscending, false);
    assert.equal(eqCalled, false, 'Global query must NOT filter by user_id');
    assert.equal(result.authenticatedEmail, superAdminEmail);
    assert.equal(result.authenticatedUserId, superAdminId);
    assert.equal(result.rows.length, 3);

    // Fallback a data.schools y data.currentUser cuando nombre_centro / usuario_email están vacíos
    assert.equal(extractCloudRowSchoolNames(result.rows[0]), 'CEIP Tincer');
    assert.equal(extractCloudRowSchoolNames(result.rows[1]), 'CEIP La Laguna');
    assert.equal(extractCloudRowEmail(result.rows[1]), 'ceiplaguna@ceplus.app');
    const metaB = extractCloudRowSchoolMeta(result.rows[1]);
    assert.equal(metaB.schoolName, 'CEIP La Laguna');
    assert.equal(metaB.totalDiners, 120);
    assert.equal(metaB.city, 'San Cristóbal de La Laguna');

    // Identificación de la propia fila del Superadministrador
    assert.equal(
      isOwnCloudDirectoryRow(
        result.rows[2],
        { id: superAdminId, email: superAdminEmail },
        result.authenticatedEmail,
        result.authenticatedUserId
      ),
      true
    );
    assert.equal(
      isOwnCloudDirectoryRow(
        result.rows[0],
        { id: superAdminId, email: superAdminEmail },
        result.authenticatedEmail,
        result.authenticatedUserId
      ),
      false
    );

    // Diagnóstico cuando solo llega 1 fila (propia del Superadmin)
    mockRows = [mockRows[2]];
    const singleRowRes = await fetchAllCloudUserDataRows();
    assert.equal(singleRowRes.ok, true);
    assert.equal(singleRowRes.rows.length, 1);
    assert.equal(singleRowRes.authenticatedEmail, superAdminEmail);

    // Diagnóstico ante error explícito de Supabase (p. ej. RLS)
    simulateError = {
      code: '42501',
      message: 'permission denied for table user_data',
    };
    const errorRes = await fetchAllCloudUserDataRows();
    assert.equal(errorRes.ok, false);
    assert.equal(errorRes.error, 'permission denied for table user_data');
    assert.equal(errorRes.authenticatedEmail, superAdminEmail);
  } finally {
    setSupabaseDbClientForTests(null);
  }
});

test('Remote support mode ALWAYS saves upserts to client target_user_id (never Superadmin user_id), preserves client email, and strips employees per RGPD', async () => {
  const mem = createMemoryStorage();
  const superAdminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const superAdminEmail = 'pablorenzogil@gmail.com';
  const targetClientId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const targetClientEmail = 'ceiptincer@ceplus.app';

  const upsertedRows: Array<Record<string, unknown>> = [];

  const mockClient: SupabaseUserDataClientLike = {
    auth: {
      async getUser() {
        return {
          data: { user: { id: superAdminId, email: superAdminEmail } },
          error: null,
        };
      },
    },
    from() {
      return {
        select() {
          return {
            async order() {
              return { data: [], error: null };
            },
          };
        },
        async upsert(values) {
          upsertedRows.push(values as unknown as Record<string, unknown>);
          return { error: null };
        },
      };
    },
  };

  try {
    setSupabaseDbClientForTests(mockClient);

    const clientState = structuredClone(INITIAL_STATE);
    clientState.schools[0].name = 'CEIP Tincer Editado Remoto';
    clientState.schools[0].employees = [
      {
        id: 'emp-1',
        fullName: 'Persona Confidencial',
        dni: '12345678Z',
        phone: '600111222',
        hireDate: '2024-09-01',
        category: 'Cocinero/a',
        attachments: [],
        incidents: [],
      },
    ];

    const res = await saveCloudUserAppState(targetClientId, clientState, mem, {
      userEmail: targetClientEmail,
      fallbackSchoolName: 'CEIP Tincer Editado Remoto',
      isSupportMode: true,
    });

    assert.equal(res.ok, true);
    assert.equal(upsertedRows.length, 1);
    assert.equal(
      upsertedRows[0].user_id,
      targetClientId,
      'Must save under client target_user_id, NEVER Superadmin user_id'
    );
    assert.notEqual(upsertedRows[0].user_id, superAdminId);
    assert.equal(upsertedRows[0].usuario_email, targetClientEmail);
    assert.equal(upsertedRows[0].nombre_centro, 'CEIP Tincer Editado Remoto');

    // RGPD: empleados eliminados antes de guardar en public.user_data
    const serializedData = JSON.stringify(upsertedRows[0].data);
    assert.equal(serializedData.includes('Persona Confidencial'), false);
    assert.equal(serializedData.includes('12345678Z'), false);
  } finally {
    setSupabaseDbClientForTests(null);
  }
});


