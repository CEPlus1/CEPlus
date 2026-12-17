export type UserRole = 'admin' | 'user';

export type ModuleId =
  | 'planner'
  | 'schools'
  | 'employees'
  | 'recipes'
  | 'ingredients'
  | 'rules'
  | 'procurement'
  | 'resources'
  | 'admin';

export type NutritionalGroup =
  | 'Verdura'
  | 'Legumbre'
  | 'Pescado azul'
  | 'Pescado blanco'
  | 'Carne blanca'
  | 'Carne roja'
  | 'Cereal/Patata'
  | 'Fruta'
  | 'Lácteo'
  | 'Huevo'
  | 'Grasa';

export const NUTRITIONAL_GROUPS: NutritionalGroup[] = [
  'Verdura',
  'Legumbre',
  'Pescado azul',
  'Pescado blanco',
  'Carne blanca',
  'Carne roja',
  'Cereal/Patata',
  'Fruta',
  'Lácteo',
  'Huevo',
  'Grasa',
];

export type ProductType =
  | 'Carne'
  | 'Pescado'
  | 'Verdura'
  | 'Fruta'
  | 'Legumbre'
  | 'Cereal/Pasta'
  | 'Lácteo'
  | 'Huevo'
  | 'Especias'
  | 'Aceite/Condimento'
  | 'Otros';

export const PRODUCT_TYPES: ProductType[] = [
  'Carne',
  'Pescado',
  'Verdura',
  'Fruta',
  'Legumbre',
  'Cereal/Pasta',
  'Lácteo',
  'Huevo',
  'Especias',
  'Aceite/Condimento',
  'Otros',
];

export type Season =
  | 'Todo el año'
  | 'Otoño/Invierno'
  | 'Primavera/Verano';

export const SEASONS: Season[] = [
  'Todo el año',
  'Otoño/Invierno',
  'Primavera/Verano',
];

export type AllergenId =
  | 'gluten'
  | 'crustaceos'
  | 'huevos'
  | 'pescado'
  | 'cacahuetes'
  | 'soja'
  | 'lacteos'
  | 'frutos_cascara'
  | 'apio'
  | 'mostaza'
  | 'sesamo'
  | 'sulfitos'
  | 'altramuces'
  | 'moluscos';

export interface AllergenDefinition {
  id: AllergenId;
  label: string;
  shortCode: string;
}

export const ALLERGENS: AllergenDefinition[] = [
  { id: 'gluten', label: 'Cereales con gluten', shortCode: 'GLU' },
  { id: 'crustaceos', label: 'Crustáceos', shortCode: 'CRU' },
  { id: 'huevos', label: 'Huevos', shortCode: 'HUE' },
  { id: 'pescado', label: 'Pescado', shortCode: 'PES' },
  { id: 'cacahuetes', label: 'Cacahuetes', shortCode: 'CAC' },
  { id: 'soja', label: 'Soja', shortCode: 'SOJ' },
  { id: 'lacteos', label: 'Lácteos', shortCode: 'LAC' },
  { id: 'frutos_cascara', label: 'Frutos de cáscara', shortCode: 'FCA' },
  { id: 'apio', label: 'Apio', shortCode: 'API' },
  { id: 'mostaza', label: 'Mostaza', shortCode: 'MOS' },
  { id: 'sesamo', label: 'Granos de sésamo', shortCode: 'SES' },
  { id: 'sulfitos', label: 'Dióxido de azufre y sulfitos', shortCode: 'SUL' },
  { id: 'altramuces', label: 'Altramuces', shortCode: 'ALT' },
  { id: 'moluscos', label: 'Moluscos', shortCode: 'MOL' },
];

export type UnitMeasure = 'kg' | 'L';

export interface Ingredient {
  id: string;
  name: string;
  supplier: string;
  pricePerUnit: number; // €/kg o €/L bruto
  unit: UnitMeasure;
  wastePercent: number; // 0 - 95 (%)
  nutritionalGroup: NutritionalGroup;
  productType?: ProductType;
  season: Season;
  allergens: AllergenId[];
  isLocal?: boolean; // Producto Local / Proximidad (Km 0)
  isOrganic?: boolean; // Producto Ecológico certificado
  isEstimatedPrice?: boolean; // Precio orientativo generado automáticamente pendiente de revisión
}

export type CourseType = 'Primero' | 'Segundo' | 'Guarnición' | 'Postre';

export const COURSE_TYPES: CourseType[] = [
  'Primero',
  'Segundo',
  'Guarnición',
  'Postre',
];

export type CulinaryTechnique =
  | 'Horno'
  | 'Plancha'
  | 'Guiso'
  | 'Fritura'
  | 'Crudo';

export const CULINARY_TECHNIQUES: CulinaryTechnique[] = [
  'Horno',
  'Plancha',
  'Guiso',
  'Fritura',
  'Crudo',
];

export interface AgeGrams {
  infantil: number; // 3-5 años (g netos)
  primaria1: number; // 6-9 años (g netos)
  primaria2: number; // 10-12 años (g netos)
}

export interface RecipeIngredientLine {
  ingredientId: string;
  grams: AgeGrams;
}

export interface Recipe {
  id: string;
  name: string;
  course: CourseType;
  mainGroup: NutritionalGroup;
  technique: CulinaryTechnique;
  ingredients: RecipeIngredientLine[];
  steps: string;
  appccNotes: string;
}

export interface GeneratedIngredientProposal {
  name: string;
  matchedIngredientId?: string;
  grams: AgeGrams;
  unit: UnitMeasure;
  estimatedPricePerUnit: number;
  wastePercent: number;
  nutritionalGroup: NutritionalGroup;
  productType?: ProductType;
  season: Season;
  allergens: AllergenId[];
  isLocal?: boolean;
  isOrganic?: boolean;
}

export interface GeneratedRecipeDraft {
  tempId: string;
  sourceDishName: string;
  name: string;
  course: CourseType;
  mainGroup: NutritionalGroup;
  technique: CulinaryTechnique;
  steps: string;
  appccNotes: string;
  ingredients: GeneratedIngredientProposal[];
  selected: boolean;
  error?: string;
  technicalDetail?: string;
}

export interface TechnicalSheetTemplate {
  name: string;
  sourceFileName?: string;
  layoutSummary?: string;
  updatedAt: string; // ISO-8601
  html: string;
  isCustom?: boolean;
  useStandard?: boolean;
}

export interface SchoolMenuTemplate {
  name: string;
  sourceFileName?: string;
  layoutSummary?: string;
  updatedAt: string; // ISO-8601
  html: string;
  isCustom?: boolean;
}

export type DayOfWeek =
  | 'lunes'
  | 'martes'
  | 'miercoles'
  | 'jueves'
  | 'viernes';

export const DAYS_OF_WEEK: { id: DayOfWeek; label: string; short: string }[] = [
  { id: 'lunes', label: 'Lunes', short: 'Lun' },
  { id: 'martes', label: 'Martes', short: 'Mar' },
  { id: 'miercoles', label: 'Miércoles', short: 'Mié' },
  { id: 'jueves', label: 'Jueves', short: 'Jue' },
  { id: 'viernes', label: 'Viernes', short: 'Vie' },
];

export type HolidayType =
  | 'festivo'
  | 'no_lectivo'
  | 'festivo_nacional'
  | 'vacaciones';

export type HolidaySource = 'manual' | 'national_calendar';

export type VacationPeriodId = 'navidad' | 'semana_santa' | 'verano';

export interface HolidayEntry {
  type: HolidayType;
  reason?: string;
  source?: HolidaySource;
  period?: VacationPeriodId;
}

export interface SchoolCalendarConfig {
  /** Activa la precarga automática del Calendario Escolar Nacional de España (por defecto true). */
  spanishNationalEnabled: boolean;
  /** Incluye opcionalmente el Lunes de Pascua en las vacaciones de Semana Santa. */
  includeEasterMonday?: boolean;
  /** Primer día lectivo del curso en formato MM-DD (por defecto '09-08' -> verano hasta 09-07). */
  courseStartMonthDay?: string;
  /** Último día lectivo del curso en formato MM-DD (por defecto '06-22' -> verano desde 06-23). */
  courseEndMonthDay?: string;
  /** Fechas YYYY-MM-DD en las que el centro anuló manualmente un festivo/vacación automático para convertirlo en día lectivo. */
  workingDayOverrides?: string[];
}

export interface DayMenu {
  primeroId: string | null;
  segundoId: string | null;
  guarnicionId?: string | null;
  postreId: string | null;
}

export interface WeekMenu {
  weekIndex: number;
  label: string;
  days: Record<DayOfWeek, DayMenu>;
  holidayDays?: Partial<Record<DayOfWeek, HolidayEntry>>;
}

export type RulePeriod = 'semanal' | 'mensual';

export type SourcingMetric = 'local' | 'organic';

export type NormativeProfileId = 'base' | 'ecocomedores_canarias';

export type SeasonalWheelId = 'frio' | 'calor';

export type RuleCourseScope =
  | 'Primero'
  | 'Segundo'
  | 'Guarnición'
  | 'Postre'
  | 'Ambos';

export type CarbBaseType = 'pasta' | 'arroz' | 'papa' | 'batata';

export type RuleKind =
  | 'group_frequency'
  | 'fish_frequency'
  | 'technique_frequency'
  | 'dessert_group_frequency'
  | 'no_consecutive_group'
  | 'max_average_cost'
  | 'sourcing_percentage'
  | 'hygiene_guideline'
  | 'daily_vegetables'
  | 'carb_base_frequency'
  | 'processed_meat_limit'
  | 'no_same_day_duplicate';

export interface RegulatoryRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  period: RulePeriod;
  kind: RuleKind;
  courseScope?: RuleCourseScope;
  carbBase?: CarbBaseType;
  distinguishCarbBases?: boolean;
  targetGroups?: NutritionalGroup[];
  requiredSubGroup?: NutritionalGroup; // Ej: Pescado azul dentro de Pescado
  minSubGroupCount?: number;
  targetTechnique?: CulinaryTechnique;
  min?: number;
  max?: number;
  maxCostEuro?: number;
  sourcingMetric?: SourcingMetric; // 'local' (Km 0) | 'organic' (Ecológico)
  minPercent?: number; // 1 - 100 (%)
  guidelineNotes?: string; // Directriz APPCC / higiénico-sanitaria
  sourceDocument?: string; // Programa o pliego del que procede la regla
}

export interface RuleEvaluation {
  rule: RegulatoryRule;
  status: 'pass' | 'fail' | 'disabled';
  actualLabel: string;
  targetLabel: string;
  message: string;
  failingDays: DayOfWeek[];
  progressPercent?: number; // % real alcanzado (para reglas de proximidad/ecológico)
  targetPercent?: number; // % objetivo mínimo
}

export interface SourcingStats {
  totalCost: number;
  localCost: number;
  organicCost: number;
  localPercent: number;
  organicPercent: number;
  totalGrossKg: number;
  localGrossKg: number;
  organicGrossKg: number;
  localWeightPercent: number;
  organicWeightPercent: number;
  plannedDays: number;
}

export interface NormativeHygieneGuideline {
  title: string;
  category: string;
  detail: string;
}

export interface AnalyzedNormativeRuleDraft {
  tempId: string;
  name: string;
  description: string;
  period: RulePeriod;
  kind: RuleKind;
  courseScope?: RuleCourseScope;
  carbBase?: CarbBaseType;
  distinguishCarbBases?: boolean;
  targetGroups?: NutritionalGroup[];
  requiredSubGroup?: NutritionalGroup;
  minSubGroupCount?: number;
  targetTechnique?: CulinaryTechnique;
  min?: number;
  max?: number;
  maxCostEuro?: number;
  sourcingMetric?: SourcingMetric;
  minPercent?: number;
  guidelineNotes?: string;
}

export interface NormativeDocumentAnalysis {
  programName: string;
  summary: string;
  rules: AnalyzedNormativeRuleDraft[];
  hygieneGuidelines: NormativeHygieneGuideline[];
}

export interface NormativeDocumentRecord {
  id: string;
  fileName: string;
  programName: string;
  analyzedAt: string; // ISO-8601
  summary: string;
  appliedRulesCount: number;
  updatedRulesCount: number;
  newRulesCount: number;
  guidelines: NormativeHygieneGuideline[];
}

export interface DinersByAge {
  infantil: number;
  primaria1: number;
  primaria2: number;
}

export interface SupplierOrderItem {
  ingredient: Ingredient;
  totalNetGrams: number;
  totalGrossGrams: number;
  totalGrossUnits: number; // kg o L
  estimatedCost: number;
}

export interface SupplierOrderGroup {
  supplier: string;
  items: SupplierOrderItem[];
  subtotalCost: number;
}

export type DeliveryNoteUnit = 'kg' | 'L' | 'ud';

export interface DeliveryNoteItem {
  id: string;
  productName: string;
  quantity: number;
  unit: DeliveryNoteUnit;
  unitPrice: number;
  vatPercent?: number;
  totalAmount: number;
}

export interface DeliveryNoteData {
  supplierName: string;
  documentDate: string;
  documentNumber: string;
  notes?: string;
  items: DeliveryNoteItem[];
}

export type DeliveryNoteSortOrder =
  | 'date_desc'
  | 'date_asc'
  | 'amount_desc'
  | 'amount_asc';

export interface ArchivedDeliveryNote {
  id: string;
  schoolId: string;
  schoolName: string;
  savedAt: string;
  documentDate: string;
  supplierName: string;
  documentNumber: string;
  notes?: string;
  fileName?: string;
  imageDataUrl?: string;
  items: DeliveryNoteItem[];
  subtotalAmount: number;
  vatAmount: number;
  totalAmount: number;
  createdIngredientsCount: number;
  updatedIngredientsCount: number;
}

export interface DeliveryNoteSyncOverride {
  itemId: string;
  mode: 'update' | 'create' | 'skip';
  ingredientId?: string;
  targetPrice?: number;
}

export interface DeliveryNoteSyncResult {
  createdCount: number;
  updatedCount: number;
  createdNames: string[];
  updatedNames: string[];
  archivedNote: ArchivedDeliveryNote;
}

export interface IngredientPriceUpdate {
  ingredientId: string;
  newPricePerUnit: number;
  deliveryProductName: string;
}

export type AuditScope =
  | 'planner'
  | 'recipes'
  | 'ingredients'
  | 'rules'
  | 'employees'
  | 'admin';

export type EmployeeCategory =
  | 'Cocinero/a'
  | 'Ayudante de cocina'
  | 'Auxiliar de comedor';

export const EMPLOYEE_CATEGORIES: EmployeeCategory[] = [
  'Cocinero/a',
  'Ayudante de cocina',
  'Auxiliar de comedor',
];

export type IncidentType =
  | 'Falta justificada'
  | 'Falta no justificada'
  | 'Cita médica';

export const INCIDENT_TYPES: IncidentType[] = [
  'Falta justificada',
  'Falta no justificada',
  'Cita médica',
];

export interface EmployeeAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  uploadedAt: string; // ISO-8601
}

export interface EmployeeIncident {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD (opcional si dura varios días)
  type: IncidentType;
  notes: string;
  attachments: EmployeeAttachment[];
  createdAt: string; // ISO-8601
}

export interface Employee {
  id: string;
  fullName: string;
  dni?: string;
  phone: string;
  hireDate: string; // YYYY-MM-DD
  category: EmployeeCategory;
  attachments: EmployeeAttachment[];
  incidents: EmployeeIncident[];
}

export type AuditAction = 'create' | 'update' | 'delete' | 'generate' | 'clear';

export interface AuditLogEntry {
  id: string;
  timestamp: string; // ISO-8601
  author: string;
  schoolId: string;
  schoolName: string;
  scope: AuditScope;
  action: AuditAction;
  entityName: string;
  summary: string;
  details?: string[];
}

export interface School {
  id: string;
  name: string;
  code: string;
  city: string;
  logoDataUrl?: string; // Logotipo personalizado del centro en Base64 comprimido
  diners: DinersByAge;
  maxDailyBudget: number;
  usesCustomCatalog: boolean;
  menusByDate: Record<string, DayMenu>;
  holidaysByDate: Record<string, HolidayEntry>;
  calendarConfig?: SchoolCalendarConfig;
  rules: RegulatoryRule[];
  normativeProfileId?: NormativeProfileId;
  seasonalWheel?: SeasonalWheelId;
  normativeDocuments?: NormativeDocumentRecord[];
  technicalSheetTemplate?: TechnicalSheetTemplate;
  menuTemplate?: SchoolMenuTemplate;
  savedRecipientEmails?: string[];
  auditLogs: AuditLogEntry[];
  employees?: Employee[];
  schoolYearWorkingDays?: number;
  customIngredients?: Ingredient[];
  customRecipes?: Recipe[];
}

export interface AppStateData {
  version: number;
  activeSchoolId: string;
  currentUser: string;
  sharedIngredients: Ingredient[];
  sharedRecipes: Recipe[];
  schools: School[];
  deliveryNotesArchive?: ArchivedDeliveryNote[];
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  verified: boolean;
  active?: boolean;
  createdAt: string; // ISO-8601
  initialSchoolName?: string;
}

export type AnnouncementTone = 'info' | 'warning' | 'maintenance';

export interface GlobalBrandingConfig {
  platformName: string;
  subtitle: string;
  primaryColor: string;
  accentColor: string;
  logoDataUrl?: string;
  announcementEnabled: boolean;
  announcementMessage: string;
  announcementTone: AnnouncementTone;
}

export interface GlobalFeatureFlags {
  deliveryNoteAI: boolean;
  bulkRecipeImport: boolean;
  normativePdfAI: boolean;
  openRegistration: boolean;
}

export interface MasterCatalogConfig {
  ingredients: Ingredient[];
  recipes: Recipe[];
  rules: RegulatoryRule[];
  defaultTechnicalSheetHtml: string;
}

export interface ManagedSchoolSummary {
  id: string;
  name: string;
  code: string;
  city: string;
  totalDiners: number;
}

export interface ManagedUserRecord {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string; // ISO-8601
  lastLoginAt?: string; // ISO-8601
  schools: ManagedSchoolSummary[];
  passwordResetRequestedAt?: string; // ISO-8601
  isBaseAdmin?: boolean;
}

export interface GlobalAppConfig {
  version: number;
  updatedAt: string; // ISO-8601
  branding: GlobalBrandingConfig;
  featureFlags: GlobalFeatureFlags;
  masterCatalog: MasterCatalogConfig;
  users: ManagedUserRecord[];
  adminAuditLogs: AuditLogEntry[];
}

export interface GlobalAuditRow extends AuditLogEntry {
  userId: string;
  userEmail: string;
  userName: string;
}

export interface SupportSessionState {
  targetUserId: string;
  targetUserName: string;
  targetUserEmail: string;
  targetSchoolId: string;
  targetSchoolName?: string;
}

export interface CloudUserDataDirectoryRow {
  user_id: string;
  usuario_email: string;
  nombre_centro: string;
  data: unknown;
  updated_at: string;
}

export interface NovedadItem {
  id: string;
  titulo?: string;
  texto: string;
  created_at: string; // ISO-8601
}


