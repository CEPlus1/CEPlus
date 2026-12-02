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
  DEFAULT_MENU_TEMPLATE_HTML,
  buildWeeklyMenuPlainTextSummary,
  formatSpanishWeekDateRange,
  renderWeeklyMenuHtml,
  sanitizeMenuTemplateHtml,
} from './menuTemplate';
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
  calculateGrossGrams,
  calculateMonthSourcingStats,
  calculateNetRealPrice,
  calculateProcurementExplosion,
  calculateRecipeCostByAge,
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
  matchGeneratedIngredient,
  parseDishNamesInput,
} from './recipeImportUtils';
import { generateViableWeekMenu, validateWeekMenu } from './ruleEngine';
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
  SupabaseAuthLike,
  authService,
  formatUserAuditLabel,
  isUserAccountDeactivated,
  resolveUserRole,
  setAdminEmailForTests,
  setLocalAuthStorageForTests,
  setSupabaseAuthClientForTests,
  translateSupabaseAuthError,
} from '../services/authService';
import {
  calculateEmployeeAttendance,
  countIncidentWorkingDays,
  getElapsedSchoolYearWorkingDays,
  isSafeAttachmentDataUrl,
  normalizeEmployeesList,
} from './employeeUtils';
import {
  SupabaseUserDataClientLike,
  createDebouncedCloudSaver,
  loadCloudUserAppState,
  saveCloudUserAppState,
  setSupabaseDbClientForTests,
} from '../services/cloudStorageService';
import {
  SupabaseAppConfigClientLike,
  collectGlobalAuditEntries,
  createDefaultGlobalConfig,
  exportGlobalConfigJson,
  filterGlobalAuditEntries,
  loadGlobalConfig,
  parseAndValidateGlobalConfigImport,
  sanitizeHexColor,
  saveGlobalConfig,
  setSupabaseAppConfigClientForTests,
  syncUserIntoGlobalConfig,
} from '../services/globalConfigService';
import { createAdminAuthController } from '../server/adminAuth';
import {
  buildWordDocumentHtml,
  renderTechnicalSheetHtml,
  sanitizeTemplateHtml,
} from './technicalSheetTemplate';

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
  assert.ok(rendered.includes('ceplus-cost-table'));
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

      // El espacio de trabajo del superadmin precargado arranca con los datos de prueba (colegio + empleados + recetas)
      const loaded = await loadCloudUserAppState(loginRes.user, mem);
      assert.equal(loaded.state.schools.length, 1);
      assert.equal(loaded.state.schools[0].name, DEFAULT_SCHOOL_NAME);
      assert.ok((loaded.state.schools[0].employees?.length ?? 0) >= 3);
      assert.ok(loaded.state.sharedRecipes.length >= 10);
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

test('renderWeeklyMenuHtml omits school code and city while embedding food SVG banner and mini-calendar', () => {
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
    customFoodBannerSvg: customBanner,
  });

  // Nombre y logo presentes
  assert.ok(renderedDefault.includes(schoolWithCodeAndCity.name));
  assert.ok(renderedDefault.includes('data:image/png;base64,'));
  // Código y ciudad completamente eliminados
  assert.ok(!renderedDefault.includes('28009999'));
  assert.ok(!renderedDefault.includes('Alcobendas'));
  // Mini-calendario y banner SVG personalizado presentes
  assert.ok(renderedDefault.includes('data-testid="menu-mini-calendar"'));
  assert.ok(renderedDefault.includes('fill="#f97316"'));
  assert.ok(renderedDefault.includes('width: 20%'));

  // Incluso en una plantilla heredada con {{codigo_colegio}} y {{localidad_colegio}}, no se emiten código ni ciudad
  const legacyRendered = renderWeeklyMenuHtml({
    templateHtml:
      '<!DOCTYPE html><html><body><h1>{{nombre_colegio}}</h1><span>{{codigo_colegio}}</span><span>{{localidad_colegio}}</span></body></html>',
    school: schoolWithCodeAndCity,
    weekInfo,
    weekMenu: INITIAL_WEEKS[0],
    holidaysByDate: {},
    recipesMap: recMap,
    ingredientsMap: ingMap,
  });
  assert.ok(!legacyRendered.includes('28009999'));
  assert.ok(!legacyRendered.includes('Alcobendas'));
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






