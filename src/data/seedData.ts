import {
  AppStateData,
  DAYS_OF_WEEK,
  DayMenu,
  DayOfWeek,
  Ingredient,
  Recipe,
  RegulatoryRule,
  WeekMenu,
} from '../types';
import { addDays, formatDateKey, getMondayOfWeek } from '../utils/calendarDates';
import { createDefaultSchoolCalendarConfig } from '../utils/spanishSchoolCalendar';

export const INITIAL_INGREDIENTS: Ingredient[] = [
  {
    id: 'ing-lenteja',
    name: 'Lenteja pardina seca',
    supplier: 'Legumbres y Cereales Ibérica',
    pricePerUnit: 2.35,
    unit: 'kg',
    wastePercent: 0,
    nutritionalGroup: 'Legumbre',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: true,
  },
  {
    id: 'ing-garbanzo',
    name: 'Garbanzo castellano seco',
    supplier: 'Legumbres y Cereales Ibérica',
    pricePerUnit: 2.5,
    unit: 'kg',
    wastePercent: 0,
    nutritionalGroup: 'Legumbre',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: true,
  },
  {
    id: 'ing-alubia',
    name: 'Alubia blanca riñón',
    supplier: 'Legumbres y Cereales Ibérica',
    pricePerUnit: 2.75,
    unit: 'kg',
    wastePercent: 0,
    nutritionalGroup: 'Legumbre',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: false,
  },
  {
    id: 'ing-arroz',
    name: 'Arroz redondo extra',
    supplier: 'Legumbres y Cereales Ibérica',
    pricePerUnit: 1.75,
    unit: 'kg',
    wastePercent: 0,
    nutritionalGroup: 'Cereal/Patata',
    season: 'Todo el año',
    allergens: [],
    isLocal: false,
    isOrganic: false,
  },
  {
    id: 'ing-macarrones',
    name: 'Macarrones integrales de trigo',
    supplier: 'Legumbres y Cereales Ibérica',
    pricePerUnit: 2.1,
    unit: 'kg',
    wastePercent: 0,
    nutritionalGroup: 'Cereal/Patata',
    season: 'Todo el año',
    allergens: ['gluten'],
    isLocal: false,
    isOrganic: true,
  },
  {
    id: 'ing-patata',
    name: 'Patata agria lavada',
    supplier: 'Huerta Mayorista del Sur',
    pricePerUnit: 1.15,
    unit: 'kg',
    wastePercent: 18,
    nutritionalGroup: 'Cereal/Patata',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: false,
  },
  {
    id: 'ing-zanahoria',
    name: 'Zanahoria fresca',
    supplier: 'Huerta Mayorista del Sur',
    pricePerUnit: 1.25,
    unit: 'kg',
    wastePercent: 18,
    nutritionalGroup: 'Verdura',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: true,
  },
  {
    id: 'ing-calabacin',
    name: 'Calabacín verde',
    supplier: 'Huerta Mayorista del Sur',
    pricePerUnit: 1.65,
    unit: 'kg',
    wastePercent: 14,
    nutritionalGroup: 'Verdura',
    season: 'Primavera/Verano',
    allergens: [],
    isLocal: true,
    isOrganic: true,
  },
  {
    id: 'ing-cebolla',
    name: 'Cebolla dulce nacional',
    supplier: 'Huerta Mayorista del Sur',
    pricePerUnit: 1.1,
    unit: 'kg',
    wastePercent: 15,
    nutritionalGroup: 'Verdura',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: false,
  },
  {
    id: 'ing-espinaca',
    name: 'Espinaca fresca hoja limpia',
    supplier: 'Huerta Mayorista del Sur',
    pricePerUnit: 3.1,
    unit: 'kg',
    wastePercent: 15,
    nutritionalGroup: 'Verdura',
    season: 'Otoño/Invierno',
    allergens: [],
    isLocal: true,
    isOrganic: true,
  },
  {
    id: 'ing-tomate-triturado',
    name: 'Tomate natural triturado',
    supplier: 'Conservas del Ebro',
    pricePerUnit: 1.6,
    unit: 'kg',
    wastePercent: 0,
    nutritionalGroup: 'Verdura',
    season: 'Todo el año',
    allergens: [],
    isLocal: false,
    isOrganic: false,
  },
  {
    id: 'ing-lechuga',
    name: 'Lechuga romana fresca',
    supplier: 'Huerta Mayorista del Sur',
    pricePerUnit: 1.8,
    unit: 'kg',
    wastePercent: 25,
    nutritionalGroup: 'Verdura',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: true,
  },
  {
    id: 'ing-salmon',
    name: 'Lomo de salmón fresco sin espina',
    supplier: 'Lonja del Norte Pescados',
    pricePerUnit: 11.4,
    unit: 'kg',
    wastePercent: 12,
    nutritionalGroup: 'Pescado azul',
    season: 'Todo el año',
    allergens: ['pescado'],
    isLocal: false,
    isOrganic: false,
  },
  {
    id: 'ing-caballa',
    name: 'Filete de caballa fresca',
    supplier: 'Lonja del Norte Pescados',
    pricePerUnit: 6.8,
    unit: 'kg',
    wastePercent: 18,
    nutritionalGroup: 'Pescado azul',
    season: 'Primavera/Verano',
    allergens: ['pescado'],
    isLocal: false,
    isOrganic: false,
  },
  {
    id: 'ing-merluza',
    name: 'Filete de merluza sin piel ni espina',
    supplier: 'Lonja del Norte Pescados',
    pricePerUnit: 8.6,
    unit: 'kg',
    wastePercent: 10,
    nutritionalGroup: 'Pescado blanco',
    season: 'Todo el año',
    allergens: ['pescado'],
    isLocal: false,
    isOrganic: false,
  },
  {
    id: 'ing-pollo',
    name: 'Pechuga de pollo entera',
    supplier: 'Cárnicas Sierra Alta',
    pricePerUnit: 6.4,
    unit: 'kg',
    wastePercent: 8,
    nutritionalGroup: 'Carne blanca',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: false,
  },
  {
    id: 'ing-ternera',
    name: 'Aguja de ternera para guisar',
    supplier: 'Cárnicas Sierra Alta',
    pricePerUnit: 10.2,
    unit: 'kg',
    wastePercent: 12,
    nutritionalGroup: 'Carne roja',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: false,
  },
  {
    id: 'ing-huevo',
    name: 'Huevo campero pasteurizado / fresco',
    supplier: 'Granja Avícola El Pinar',
    pricePerUnit: 3.4,
    unit: 'kg',
    wastePercent: 12,
    nutritionalGroup: 'Huevo',
    season: 'Todo el año',
    allergens: ['huevos'],
    isLocal: true,
    isOrganic: true,
  },
  {
    id: 'ing-aove',
    name: 'Aceite de oliva virgen extra',
    supplier: 'Cooperativa Olivarera Andaluza',
    pricePerUnit: 6.9,
    unit: 'L',
    wastePercent: 0,
    nutritionalGroup: 'Grasa',
    season: 'Todo el año',
    allergens: [],
    isLocal: true,
    isOrganic: true,
  },
  {
    id: 'ing-leche',
    name: 'Leche entera UHT',
    supplier: 'Lácteos del Valle',
    pricePerUnit: 1.05,
    unit: 'L',
    wastePercent: 0,
    nutritionalGroup: 'Lácteo',
    season: 'Todo el año',
    allergens: ['lacteos'],
    isLocal: true,
    isOrganic: false,
  },
  {
    id: 'ing-yogur',
    name: 'Yogur natural sin azúcar (125 g)',
    supplier: 'Lácteos del Valle',
    pricePerUnit: 2.3,
    unit: 'kg',
    wastePercent: 0,
    nutritionalGroup: 'Lácteo',
    season: 'Todo el año',
    allergens: ['lacteos'],
    isLocal: true,
    isOrganic: false,
  },
  {
    id: 'ing-harina',
    name: 'Harina de trigo y pan rallado',
    supplier: 'Legumbres y Cereales Ibérica',
    pricePerUnit: 1.35,
    unit: 'kg',
    wastePercent: 0,
    nutritionalGroup: 'Cereal/Patata',
    season: 'Todo el año',
    allergens: ['gluten'],
    isLocal: false,
    isOrganic: false,
  },
  {
    id: 'ing-manzana',
    name: 'Manzana Golden de temporada',
    supplier: 'Huerta Mayorista del Sur',
    pricePerUnit: 1.85,
    unit: 'kg',
    wastePercent: 12,
    nutritionalGroup: 'Fruta',
    season: 'Otoño/Invierno',
    allergens: [],
    isLocal: true,
    isOrganic: true,
  },
  {
    id: 'ing-platano',
    name: 'Plátano de Canarias',
    supplier: 'Huerta Mayorista del Sur',
    pricePerUnit: 2.15,
    unit: 'kg',
    wastePercent: 30,
    nutritionalGroup: 'Fruta',
    season: 'Todo el año',
    allergens: [],
    isLocal: false,
    isOrganic: false,
  },
  {
    id: 'ing-naranja',
    name: 'Naranja de mesa',
    supplier: 'Huerta Mayorista del Sur',
    pricePerUnit: 1.45,
    unit: 'kg',
    wastePercent: 28,
    nutritionalGroup: 'Fruta',
    season: 'Otoño/Invierno',
    allergens: [],
    isLocal: true,
    isOrganic: true,
  },
];

export const INITIAL_RECIPES: Recipe[] = [
  // PRIMEROS
  {
    id: 'rec-lentejas',
    name: 'Lentejas estofadas con verduras',
    course: 'Primero',
    mainGroup: 'Legumbre',
    technique: 'Guiso',
    ingredients: [
      { ingredientId: 'ing-lenteja', grams: { infantil: 45, primaria1: 60, primaria2: 75 } },
      { ingredientId: 'ing-patata', grams: { infantil: 35, primaria1: 50, primaria2: 65 } },
      { ingredientId: 'ing-zanahoria', grams: { infantil: 25, primaria1: 35, primaria2: 40 } },
      { ingredientId: 'ing-cebolla', grams: { infantil: 15, primaria1: 20, primaria2: 25 } },
      { ingredientId: 'ing-aove', grams: { infantil: 6, primaria1: 8, primaria2: 10 } },
    ],
    steps:
      '1. Lavar las lentejas bajo agua fría.\n2. Pelar y trocear en brunoise la zanahoria, la cebolla y la patata.\n3. Rehogar las verduras en AOVE a fuego suave 8 min.\n4. Incorporar las lentejas, cubrir con agua fría y cocer 45-50 min a fuego medio.',
    appccNotes:
      'Cocción mínima > 75 °C en el centro del producto. Mantenimiento en caliente >= 65 °C hasta servicio en línea.',
  },
  {
    id: 'rec-garbanzos',
    name: 'Garbanzos guisados con espinacas',
    course: 'Primero',
    mainGroup: 'Legumbre',
    technique: 'Guiso',
    ingredients: [
      { ingredientId: 'ing-garbanzo', grams: { infantil: 45, primaria1: 60, primaria2: 75 } },
      { ingredientId: 'ing-espinaca', grams: { infantil: 35, primaria1: 50, primaria2: 60 } },
      { ingredientId: 'ing-cebolla', grams: { infantil: 15, primaria1: 20, primaria2: 25 } },
      { ingredientId: 'ing-tomate-triturado', grams: { infantil: 20, primaria1: 30, primaria2: 35 } },
      { ingredientId: 'ing-aove', grams: { infantil: 6, primaria1: 8, primaria2: 10 } },
    ],
    steps:
      '1. Remojar los garbanzos 12 horas en cámara refrigerada.\n2. Cocer en agua caliente hasta que estén tiernos.\n3. Preparar sofrito de cebolla y tomate en AOVE y añadir las espinacas lavadas y desinfectadas.\n4. Integrar con el garbanzo y dar un hervor final de 10 minutos.',
    appccNotes:
      'Remojo en refrigeración <= 4 °C. Desinfección de espinaca con hipoclorito alimentario y aclarado abundante. Servicio >= 65 °C.',
  },
  {
    id: 'rec-alubias',
    name: 'Alubias blancas con zanahoria y patata',
    course: 'Primero',
    mainGroup: 'Legumbre',
    technique: 'Guiso',
    ingredients: [
      { ingredientId: 'ing-alubia', grams: { infantil: 45, primaria1: 60, primaria2: 75 } },
      { ingredientId: 'ing-patata', grams: { infantil: 35, primaria1: 45, primaria2: 60 } },
      { ingredientId: 'ing-zanahoria', grams: { infantil: 25, primaria1: 35, primaria2: 40 } },
      { ingredientId: 'ing-cebolla', grams: { infantil: 15, primaria1: 20, primaria2: 25 } },
      { ingredientId: 'ing-aove', grams: { infantil: 6, primaria1: 8, primaria2: 10 } },
    ],
    steps:
      '1. Remojar las alubias 12 h en refrigeración.\n2. Poner a cocer desde agua fría junto a la cebolla, la zanahoria y la patata chascada.\n3. Romper el hervor un par de veces y cocer a fuego lento 70 min hasta ligar el caldo.',
    appccNotes:
      'Control de temperatura de cocción > 85 °C y mantenimiento térmico >= 65 °C. Registrar lote de legumbre seca.',
  },
  {
    id: 'rec-crema-calabacin',
    name: 'Crema de calabacín y patata suave',
    course: 'Primero',
    mainGroup: 'Verdura',
    technique: 'Guiso',
    ingredients: [
      { ingredientId: 'ing-calabacin', grams: { infantil: 90, primaria1: 120, primaria2: 150 } },
      { ingredientId: 'ing-patata', grams: { infantil: 45, primaria1: 60, primaria2: 75 } },
      { ingredientId: 'ing-cebolla', grams: { infantil: 20, primaria1: 25, primaria2: 30 } },
      { ingredientId: 'ing-aove', grams: { infantil: 6, primaria1: 8, primaria2: 10 } },
    ],
    steps:
      '1. Lavar y trocear el calabacín, la patata y la cebolla.\n2. Rehogar suavemente en AOVE 6 minutos sin dorar.\n3. Cubrir con agua, cocer 25 minutos y triturar hasta obtener textura fina homogénea.',
    appccNotes:
      'Desinfección previa de triturador industrial. Verificar temperatura de servicio >= 65 °C y muestra testigo en refrigeración.',
  },
  {
    id: 'rec-macarrones',
    name: 'Macarrones integrales con salsa de tomate natural',
    course: 'Primero',
    mainGroup: 'Cereal/Patata',
    technique: 'Guiso',
    ingredients: [
      { ingredientId: 'ing-macarrones', grams: { infantil: 50, primaria1: 70, primaria2: 85 } },
      { ingredientId: 'ing-tomate-triturado', grams: { infantil: 55, primaria1: 70, primaria2: 85 } },
      { ingredientId: 'ing-cebolla', grams: { infantil: 15, primaria1: 20, primaria2: 25 } },
      { ingredientId: 'ing-aove', grams: { infantil: 6, primaria1: 8, primaria2: 10 } },
    ],
    steps:
      '1. Pochar la cebolla picada en AOVE y reducir el tomate natural triturado 25 minutos.\n2. Cocer los macarrones integrales al dente en abundante agua hirviendo.\n3. Escurrir y mezclar en gastro-norm con la salsa caliente.',
    appccNotes:
      'Control estricto de contaminación cruzada por gluten (utensilios y línea exclusiva para dietas sin gluten). Servicio >= 65 °C.',
  },
  {
    id: 'rec-arroz-verduras',
    name: 'Arroz caldoso con verduras de la huerta',
    course: 'Primero',
    mainGroup: 'Cereal/Patata',
    technique: 'Guiso',
    ingredients: [
      { ingredientId: 'ing-arroz', grams: { infantil: 45, primaria1: 65, primaria2: 80 } },
      { ingredientId: 'ing-calabacin', grams: { infantil: 30, primaria1: 40, primaria2: 50 } },
      { ingredientId: 'ing-zanahoria', grams: { infantil: 25, primaria1: 35, primaria2: 40 } },
      { ingredientId: 'ing-tomate-triturado', grams: { infantil: 25, primaria1: 35, primaria2: 40 } },
      { ingredientId: 'ing-aove', grams: { infantil: 6, primaria1: 8, primaria2: 10 } },
    ],
    steps:
      '1. Preparar sofrito de zanahoria, calabacín y tomate triturado en AOVE.\n2. Nacarar el arroz 2 minutos y añadir 3 partes de agua caliente.\n3. Cocer 16-18 minutos y reposar 3 minutos antes del pase.',
    appccNotes:
      'Evitar mantener arroz cocido a temperatura templada (riesgo Bacillus cereus). Mantener siempre >= 65 °C y desechar sobrantes.',
  },

  // SEGUNDOS
  {
    id: 'rec-salmon-horno',
    name: 'Salmón al horno con patata panadera',
    course: 'Segundo',
    mainGroup: 'Pescado azul',
    technique: 'Horno',
    ingredients: [
      { ingredientId: 'ing-salmon', grams: { infantil: 65, primaria1: 90, primaria2: 110 } },
      { ingredientId: 'ing-patata', grams: { infantil: 50, primaria1: 70, primaria2: 90 } },
      { ingredientId: 'ing-cebolla', grams: { infantil: 15, primaria1: 20, primaria2: 25 } },
      { ingredientId: 'ing-aove', grams: { infantil: 5, primaria1: 7, primaria2: 8 } },
    ],
    steps:
      '1. Cortar patata y cebolla en láminas finas y hornear en placa con AOVE 18 min a 180 °C.\n2. Colocar los lomos de salmón revisados sin espinas sobre la cama de patata.\n3. Hornear 10-12 min en horno mixto (vapor 30%) hasta alcanzar temperatura interior.',
    appccNotes:
      'Recepción de pescado <= 2 °C. Inspección visual y táctil de ausencia de espinas. Temperatura en corazón >= 70 °C durante 2 min.',
  },
  {
    id: 'rec-caballa-plancha',
    name: 'Caballa a la plancha con ensalada verde',
    course: 'Segundo',
    mainGroup: 'Pescado azul',
    technique: 'Plancha',
    ingredients: [
      { ingredientId: 'ing-caballa', grams: { infantil: 70, primaria1: 95, primaria2: 120 } },
      { ingredientId: 'ing-lechuga', grams: { infantil: 30, primaria1: 45, primaria2: 55 } },
      { ingredientId: 'ing-zanahoria', grams: { infantil: 15, primaria1: 20, primaria2: 25 } },
      { ingredientId: 'ing-aove', grams: { infantil: 6, primaria1: 8, primaria2: 10 } },
    ],
    steps:
      '1. Verificar filetes limpios sin espinas.\n2. Cocinar a la plancha a fuego medio-alto con pincelado de AOVE 3 min por lado.\n3. Acompañar con ensalada fresca de lechuga y zanahoria rallada aliñada al momento.',
    appccNotes:
      'Control de histamina en pescado azul (cadena de frío <= 2 °C). Desinfección de vegetales crudos y servicio en frío <= 8 °C para ensalada.',
  },
  {
    id: 'rec-merluza-horno',
    name: 'Merluza al horno con verduras asadas',
    course: 'Segundo',
    mainGroup: 'Pescado blanco',
    technique: 'Horno',
    ingredients: [
      { ingredientId: 'ing-merluza', grams: { infantil: 70, primaria1: 95, primaria2: 120 } },
      { ingredientId: 'ing-calabacin', grams: { infantil: 35, primaria1: 50, primaria2: 65 } },
      { ingredientId: 'ing-zanahoria', grams: { infantil: 25, primaria1: 35, primaria2: 45 } },
      { ingredientId: 'ing-aove', grams: { infantil: 5, primaria1: 7, primaria2: 8 } },
    ],
    steps:
      '1. Disponer el calabacín y la zanahoria en bastones en bandejas GN y pre-asar 12 min a 180 °C.\n2. Colocar los filetes de merluza encima, pincelar con AOVE y hornear 10 min a 175 °C.',
    appccNotes:
      'Pescado congelado/fresco con registro de trazabilidad. Temperatura corazón >= 70 °C. Verificación cero espinas.',
  },
  {
    id: 'rec-pollo-plancha',
    name: 'Pechuga de pollo a la plancha con zanahoria salteada',
    course: 'Segundo',
    mainGroup: 'Carne blanca',
    technique: 'Plancha',
    ingredients: [
      { ingredientId: 'ing-pollo', grams: { infantil: 65, primaria1: 90, primaria2: 115 } },
      { ingredientId: 'ing-zanahoria', grams: { infantil: 40, primaria1: 55, primaria2: 70 } },
      { ingredientId: 'ing-lechuga', grams: { infantil: 25, primaria1: 35, primaria2: 45 } },
      { ingredientId: 'ing-aove', grams: { infantil: 5, primaria1: 7, primaria2: 8 } },
    ],
    steps:
      '1. Filetear la pechuga en escalopines uniformes.\n2. Cocinar a la plancha hasta cocción completa evitando resecar.\n3. Servir junto a zanahoria salteada y bouquet de lechuga limpia.',
    appccNotes:
      'Carne de ave: temperatura obligatoria en centro >= 75 °C (control Salmonella/Campylobacter). Tablas y cuchillos exclusivos para ave cruda.',
  },
  {
    id: 'rec-tortilla-patata',
    name: 'Tortilla de patata al horno con ensalada',
    course: 'Segundo',
    mainGroup: 'Huevo',
    technique: 'Horno',
    ingredients: [
      { ingredientId: 'ing-huevo', grams: { infantil: 65, primaria1: 85, primaria2: 105 } },
      { ingredientId: 'ing-patata', grams: { infantil: 70, primaria1: 95, primaria2: 120 } },
      { ingredientId: 'ing-cebolla', grams: { infantil: 15, primaria1: 20, primaria2: 25 } },
      { ingredientId: 'ing-lechuga', grams: { infantil: 25, primaria1: 35, primaria2: 45 } },
      { ingredientId: 'ing-aove', grams: { infantil: 6, primaria1: 8, primaria2: 10 } },
    ],
    steps:
      '1. Asar la patata y cebolla laminadas al vapor/horno con AOVE hasta tiernas.\n2. Mezclar con huevo pasteurizado batido en bandejas GN.\n3. Cuajar en horno a 170 °C durante 18 minutos hasta coagulación completa.',
    appccNotes:
      'Uso obligatorio de ovoproducto pasteurizado en colectividades o cuajado >= 75 °C en el centro sin zonas líquidas.',
  },
  {
    id: 'rec-ternera-guisada',
    name: 'Ternera guisada con patatas y zanahoria',
    course: 'Segundo',
    mainGroup: 'Carne roja',
    technique: 'Guiso',
    ingredients: [
      { ingredientId: 'ing-ternera', grams: { infantil: 60, primaria1: 85, primaria2: 105 } },
      { ingredientId: 'ing-patata', grams: { infantil: 50, primaria1: 70, primaria2: 85 } },
      { ingredientId: 'ing-zanahoria', grams: { infantil: 25, primaria1: 35, primaria2: 45 } },
      { ingredientId: 'ing-cebolla', grams: { infantil: 15, primaria1: 20, primaria2: 25 } },
      { ingredientId: 'ing-aove', grams: { infantil: 5, primaria1: 7, primaria2: 8 } },
    ],
    steps:
      '1. Sellar los dados de ternera en marmita con AOVE.\n2. Añadir cebolla y zanahoria picada y rehogar 8 min.\n3. Cubrir con agua y cocer a fuego lento 60 min; añadir patata los últimos 20 min.',
    appccNotes:
      'Recepción de vacuno <= 4 °C. Cocción prolongada > 85 °C y conservación en caliente >= 65 °C.',
  },
  {
    id: 'rec-croquetas-merluza',
    name: 'Croquetas caseras de merluza con lechuga',
    course: 'Segundo',
    mainGroup: 'Pescado blanco',
    technique: 'Fritura',
    ingredients: [
      { ingredientId: 'ing-merluza', grams: { infantil: 45, primaria1: 60, primaria2: 75 } },
      { ingredientId: 'ing-leche', grams: { infantil: 55, primaria1: 75, primaria2: 90 } },
      { ingredientId: 'ing-harina', grams: { infantil: 20, primaria1: 28, primaria2: 35 } },
      { ingredientId: 'ing-huevo', grams: { infantil: 12, primaria1: 16, primaria2: 20 } },
      { ingredientId: 'ing-aove', grams: { infantil: 12, primaria1: 16, primaria2: 20 } },
      { ingredientId: 'ing-lechuga', grams: { infantil: 25, primaria1: 35, primaria2: 45 } },
    ],
    steps:
      '1. Elaborar bechamel ligera con leche, harina y merluza desmenuzada.\n2. Abatir la masa y bolear; empanar con huevo y pan rallado.\n3. Freír en AOVE limpio a 175 °C y escurrir sobre papel absorbente.',
    appccNotes:
      'Abatimiento de bechamel de 65 °C a < 10 °C en menos de 2 h. Control de compuestos polares del aceite (< 25%) y temperatura fritura <= 180 °C.',
  },

  // GUARNICIONES
  {
    id: 'rec-guarn-ensalada-variada',
    name: 'Ensalada variada de lechuga y zanahoria',
    course: 'Guarnición',
    mainGroup: 'Verdura',
    technique: 'Crudo',
    ingredients: [
      { ingredientId: 'ing-lechuga', grams: { infantil: 30, primaria1: 40, primaria2: 50 } },
      { ingredientId: 'ing-zanahoria', grams: { infantil: 20, primaria1: 25, primaria2: 30 } },
      { ingredientId: 'ing-aove', grams: { infantil: 4, primaria1: 5, primaria2: 6 } },
    ],
    steps:
      '1. Lavar y desinfectar las hojas de lechuga en pila exclusiva de vegetales con agua potable.\n2. Pelar y rallar la zanahoria fresca.\n3. Escurrir bien, mezclar y aliñar con AOVE momentos antes del servicio.',
    appccNotes:
      'Desinfección alimentaria de vegetales de consumo en crudo y aclarado abundante con agua potable. Mantener refrigerado <= 4 °C hasta el pase.',
  },
  {
    id: 'rec-guarn-ensalada-verde',
    name: 'Ensalada fresca de hojas verdes y cebolla tierna',
    course: 'Guarnición',
    mainGroup: 'Verdura',
    technique: 'Crudo',
    ingredients: [
      { ingredientId: 'ing-lechuga', grams: { infantil: 35, primaria1: 45, primaria2: 55 } },
      { ingredientId: 'ing-cebolla', grams: { infantil: 8, primaria1: 10, primaria2: 12 } },
      { ingredientId: 'ing-aove', grams: { infantil: 4, primaria1: 5, primaria2: 6 } },
    ],
    steps:
      '1. Lavar, higienizar y trocear la lechuga fresca.\n2. Cortar la cebolla tierna en juliana muy fina.\n3. Aliñar con aceite de oliva virgen extra justo antes de servir.',
    appccNotes:
      'Zona exclusiva de preparación en frío (<= 12 °C). Conservación en cámara <= 4 °C y servicio inmediato.',
  },
  {
    id: 'rec-guarn-verduras-salteadas',
    name: 'Verduras salteadas de temporada',
    course: 'Guarnición',
    mainGroup: 'Verdura',
    technique: 'Plancha',
    ingredients: [
      { ingredientId: 'ing-calabacin', grams: { infantil: 35, primaria1: 45, primaria2: 55 } },
      { ingredientId: 'ing-zanahoria', grams: { infantil: 25, primaria1: 35, primaria2: 40 } },
      { ingredientId: 'ing-aove', grams: { infantil: 4, primaria1: 5, primaria2: 6 } },
    ],
    steps:
      '1. Lavar y cortar el calabacín y la zanahoria en bastones o medias lunas homogéneas.\n2. Saltear a fuego medio con AOVE hasta lograr textura tierna y al dente.\n3. Servir caliente como guarnición de carnes, pescados o huevos.',
    appccNotes:
      'Temperatura de cocción >= 75 °C y mantenimiento en mesa caliente >= 65 °C hasta el servicio.',
  },
  {
    id: 'rec-guarn-papas-arrugadas',
    name: 'Papas arrugadas al horno',
    course: 'Guarnición',
    mainGroup: 'Cereal/Patata',
    technique: 'Horno',
    ingredients: [
      { ingredientId: 'ing-patata', grams: { infantil: 55, primaria1: 70, primaria2: 85 } },
      { ingredientId: 'ing-aove', grams: { infantil: 3, primaria1: 4, primaria2: 5 } },
    ],
    steps:
      '1. Lavar bien las papas pequeñas con piel cepillando restos de tierra.\n2. Cocer al vapor o asar al horno con un toque de AOVE y mínima sal yodada hasta que estén tiernas.\n3. Servir calientes acompañando pescados o carnes.',
    appccNotes:
      'Lavado exhaustivo previo a la cocción. Centro térmico >= 75 °C y mantenimiento en caliente >= 65 °C.',
  },
  {
    id: 'rec-guarn-arroz-blanco',
    name: 'Arroz blanco aromático',
    course: 'Guarnición',
    mainGroup: 'Cereal/Patata',
    technique: 'Guiso',
    ingredients: [
      { ingredientId: 'ing-arroz', grams: { infantil: 25, primaria1: 35, primaria2: 45 } },
      { ingredientId: 'ing-aove', grams: { infantil: 3, primaria1: 4, primaria2: 5 } },
    ],
    steps:
      '1. Enjuagar ligeramente el arroz y rehogar con AOVE.\n2. Cocer en agua hirviendo (proporción 1:2) durante 15-16 minutos hasta que quede suelto.\n3. Reposar 3 minutos tapado antes de emplatar como guarnición.',
    appccNotes:
      'Mantener a temperatura >= 65 °C tras la cocción. No conservar arroz cocido a temperatura ambiente (riesgo Bacillus cereus).',
  },

  // POSTRES
  {
    id: 'rec-manzana',
    name: 'Manzana fresca de temporada',
    course: 'Postre',
    mainGroup: 'Fruta',
    technique: 'Crudo',
    ingredients: [
      { ingredientId: 'ing-manzana', grams: { infantil: 100, primaria1: 130, primaria2: 150 } },
    ],
    steps:
      '1. Lavar y desinfectar las piezas en pila exclusiva de vegetales.\n2. Aclarar con agua potable y secar.\n3. Servir troceada sin corazón para Infantil y entera/gajos para Primaria.',
    appccNotes:
      'Lavado con agua potable; si se sirve pelada o cortada, proteger filmada a <= 4 °C y servir antes de 2 horas.',
  },
  {
    id: 'rec-platano',
    name: 'Plátano de Canarias',
    course: 'Postre',
    mainGroup: 'Fruta',
    technique: 'Crudo',
    ingredients: [
      { ingredientId: 'ing-platano', grams: { infantil: 90, primaria1: 110, primaria2: 130 } },
    ],
    steps:
      '1. Revisar grado de maduración óptimo.\n2. Lavar exterior de la cáscara antes de distribuir en bandejas de comedor.',
    appccNotes:
      'Conservación en despensa fresca y ventilada (12-16 °C), separado de productos de limpieza y materias primas crudas animales.',
  },
  {
    id: 'rec-naranja',
    name: 'Naranja natural en gajos',
    course: 'Postre',
    mainGroup: 'Fruta',
    technique: 'Crudo',
    ingredients: [
      { ingredientId: 'ing-naranja', grams: { infantil: 100, primaria1: 130, primaria2: 150 } },
    ],
    steps:
      '1. Lavar exteriormente las naranjas.\n2. Pelar a lo vivo y cortar en gajos limpios sin pepitas momentos antes del servicio.',
    appccNotes:
      'Manipulación en zona fría de cuartos fríos (<= 12 °C). Mantener refrigerado <= 4 °C hasta el momento exacto del pase.',
  },
  {
    id: 'rec-yogur',
    name: 'Yogur natural sin azúcar añadido',
    course: 'Postre',
    mainGroup: 'Lácteo',
    technique: 'Crudo',
    ingredients: [
      { ingredientId: 'ing-yogur', grams: { infantil: 125, primaria1: 125, primaria2: 125 } },
    ],
    steps:
      '1. Verificar fecha de caducidad e integridad de la tapa.\n2. Extraer de cámara de lácteos inmediatamente antes de repartir el postre.',
    appccNotes:
      'Cadena de frío estricta entre 1 °C y 4 °C. Revisar declaración de alérgeno Lácteos para dietas APLV / intolerancia a la lactosa.',
  },
];

export const INITIAL_RULES: RegulatoryRule[] = [
  {
    id: 'rule-legumbres',
    name: 'Frecuencia de legumbres',
    description: 'Garantiza aporte de proteína vegetal y fibra en primeros platos.',
    enabled: true,
    period: 'semanal',
    kind: 'group_frequency',
    targetGroups: ['Legumbre'],
    min: 2,
    max: 3,
  },
  {
    id: 'rule-pescado',
    name: 'Frecuencia de pescado (mín. 1 azul)',
    description: 'Mínimo 2 raciones semanales de pescado, con al menos 1 de pescado azul.',
    enabled: true,
    period: 'semanal',
    kind: 'fish_frequency',
    targetGroups: ['Pescado azul', 'Pescado blanco'],
    requiredSubGroup: 'Pescado azul',
    minSubGroupCount: 1,
    min: 2,
    max: 4,
  },
  {
    id: 'rule-frituras',
    name: 'Límite de frituras',
    description: 'Limita técnicas de fritura para reducir grasas saturadas.',
    enabled: true,
    period: 'semanal',
    kind: 'technique_frequency',
    targetTechnique: 'Fritura',
    min: 0,
    max: 1,
  },
  {
    id: 'rule-fruta',
    name: 'Fruta fresca de postre',
    description: 'Prioriza fruta fresca de temporada frente a postres lácteos o procesados.',
    enabled: true,
    period: 'semanal',
    kind: 'dessert_group_frequency',
    targetGroups: ['Fruta'],
    min: 4,
    max: 5,
  },
  {
    id: 'rule-no-consecutivos',
    name: 'No repetir grupo nutricional principal',
    description: 'Evita repetir el mismo grupo nutricional principal en dos días lectivos seguidos.',
    enabled: true,
    period: 'semanal',
    kind: 'no_consecutive_group',
  },
  {
    id: 'rule-coste-max',
    name: 'Coste máximo medio por menú/día',
    description: 'Control presupuestario del coste medio de materia prima por menú diario.',
    enabled: true,
    period: 'semanal',
    kind: 'max_average_cost',
    maxCostEuro: 2.5,
  },
];

function createEmptyDays(): Record<DayOfWeek, DayMenu> {
  return {
    lunes: { primeroId: null, segundoId: null, guarnicionId: null, postreId: null },
    martes: { primeroId: null, segundoId: null, guarnicionId: null, postreId: null },
    miercoles: { primeroId: null, segundoId: null, guarnicionId: null, postreId: null },
    jueves: { primeroId: null, segundoId: null, guarnicionId: null, postreId: null },
    viernes: { primeroId: null, segundoId: null, guarnicionId: null, postreId: null },
  };
}

export const INITIAL_WEEKS: WeekMenu[] = [
  {
    weekIndex: 0,
    label: 'Semana 1',
    days: {
      // Lunes: Legumbre + Carne blanca + Ensalada + Fruta
      lunes: {
        primeroId: 'rec-lentejas',
        segundoId: 'rec-pollo-plancha',
        guarnicionId: 'rec-guarn-ensalada-variada',
        postreId: 'rec-manzana',
      },
      // Martes: Verdura + Pescado azul (ya lleva ensalada) + Fruta
      martes: {
        primeroId: 'rec-crema-calabacin',
        segundoId: 'rec-caballa-plancha',
        guarnicionId: null,
        postreId: 'rec-naranja',
      },
      // Miércoles: Cereal/Patata + Huevo + Ensalada verde + Fruta
      miercoles: {
        primeroId: 'rec-macarrones',
        segundoId: 'rec-tortilla-patata',
        guarnicionId: 'rec-guarn-ensalada-verde',
        postreId: 'rec-platano',
      },
      // Jueves: Legumbre + Pescado blanco + Papas arrugadas + Yogur
      jueves: {
        primeroId: 'rec-garbanzos',
        segundoId: 'rec-merluza-horno',
        guarnicionId: 'rec-guarn-papas-arrugadas',
        postreId: 'rec-yogur',
      },
      // Viernes: Cereal/Patata + Carne roja + Verduras salteadas + Fruta
      viernes: {
        primeroId: 'rec-arroz-verduras',
        segundoId: 'rec-ternera-guisada',
        guarnicionId: 'rec-guarn-verduras-salteadas',
        postreId: 'rec-manzana',
      },
    },
  },
  {
    weekIndex: 1,
    label: 'Semana 2',
    days: createEmptyDays(),
  },
  {
    weekIndex: 2,
    label: 'Semana 3',
    days: createEmptyDays(),
  },
  {
    weekIndex: 3,
    label: 'Semana 4',
    days: createEmptyDays(),
  },
];

export function createSampleMenusForCurrentWeek(
  referenceDate: Date = new Date()
): Record<string, DayMenu> {
  const monday = getMondayOfWeek(referenceDate);
  const sampleWeek = INITIAL_WEEKS[0].days;
  const menusByDate: Record<string, DayMenu> = {};

  DAYS_OF_WEEK.forEach(({ id }, idx) => {
    const key = formatDateKey(addDays(monday, idx));
    menusByDate[key] = { ...sampleWeek[id] };
  });

  return menusByDate;
}

export const DEFAULT_SCHOOL_ID = 'school-ceip-1';
export const DEFAULT_SCHOOL_NAME = 'CEIP Ejemplo 1';

export function createInitialState(referenceDate: Date = new Date()): AppStateData {
  const monday = getMondayOfWeek(referenceDate);
  const friday = addDays(monday, 4);
  const monKey = formatDateKey(monday);
  const friKey = formatDateKey(friday);

  return {
    version: 3,
    activeSchoolId: DEFAULT_SCHOOL_ID,
    currentUser: 'Laura Méndez (Nutricionista)',
    sharedIngredients: structuredClone(INITIAL_INGREDIENTS),
    sharedRecipes: structuredClone(INITIAL_RECIPES),
    schools: [
      {
        id: DEFAULT_SCHOOL_ID,
        name: DEFAULT_SCHOOL_NAME,
        code: '28001234',
        city: 'Madrid',
        diners: {
          infantil: 50,
          primaria1: 80,
          primaria2: 70,
        },
        maxDailyBudget: 2.5,
        usesCustomCatalog: false,
        menusByDate: createSampleMenusForCurrentWeek(referenceDate),
        holidaysByDate: {},
        calendarConfig: createDefaultSchoolCalendarConfig(),
        rules: structuredClone(INITIAL_RULES),
        normativeDocuments: [],
        schoolYearWorkingDays: 175,
        employees: [
          {
            id: '11111111-1111-4111-8111-111111111101',
            fullName: 'Carlos Ruiz Navarro',
            dni: '48291034K',
            phone: '612 345 890',
            hireDate: `${referenceDate.getFullYear() - 2}-09-01`,
            category: 'Cocinero/a',
            attachments: [],
            incidents: [
              {
                id: 'inc-demo-1',
                startDate: formatDateKey(addDays(monday, -14)),
                type: 'Cita médica',
                notes: 'Revisión anual de salud laboral (turno de mañana)',
                attachments: [],
                createdAt: referenceDate.toISOString(),
              },
            ],
          },
          {
            id: '11111111-1111-4111-8111-111111111102',
            fullName: 'Lucía Fernández Ortega',
            dni: '51904412M',
            phone: '644 820 115',
            hireDate: `${referenceDate.getFullYear() - 1}-09-05`,
            category: 'Ayudante de cocina',
            attachments: [],
            incidents: [
              {
                id: 'inc-demo-2',
                startDate: formatDateKey(addDays(monday, -21)),
                endDate: formatDateKey(addDays(monday, -20)),
                type: 'Falta justificada',
                notes: 'Reposo médico con parte oficial de asistencia',
                attachments: [],
                createdAt: referenceDate.toISOString(),
              },
            ],
          },
          {
            id: '11111111-1111-4111-8111-111111111103',
            fullName: 'Javier Morales Peña',
            dni: '72819305P',
            phone: '678 519 402',
            hireDate: `${referenceDate.getFullYear()}-09-02`,
            category: 'Auxiliar de comedor',
            attachments: [],
            incidents: [
              {
                id: 'inc-demo-3',
                startDate: formatDateKey(addDays(monday, -7)),
                type: 'Falta no justificada',
                notes: 'Ausencia al turno de comedor sin justificante entregado',
                attachments: [],
                createdAt: referenceDate.toISOString(),
              },
              {
                id: 'inc-demo-4',
                startDate: formatDateKey(addDays(monday, -2)),
                type: 'Cita médica',
                notes: 'Consulta especialista ambulatorio',
                attachments: [],
                createdAt: referenceDate.toISOString(),
              },
            ],
          },
        ],
        auditLogs: [
          {
            id: 'aud-init-1',
            timestamp: new Date(
              referenceDate.getFullYear(),
              referenceDate.getMonth(),
              referenceDate.getDate(),
              9,
              15
            ).toISOString(),
            author: 'Laura Méndez (Nutricionista)',
            schoolId: DEFAULT_SCHOOL_ID,
            schoolName: DEFAULT_SCHOOL_NAME,
            scope: 'planner',
            action: 'update',
            entityName: `Semana actual (${monKey} a ${friKey})`,
            summary:
              'Publicación inicial del menú base de la semana actual validado según normativa escolar.',
            details: [
              '5 días lectivos asignados (Lunes a Viernes)',
              'Cumplimiento normativo verificado: 2 legumbres, 2 pescados (1 azul), 4 frutas frescas',
            ],
          },
          {
            id: 'aud-init-2',
            timestamp: new Date(
              referenceDate.getFullYear(),
              referenceDate.getMonth(),
              referenceDate.getDate() - 1,
              16,
              40
            ).toISOString(),
            author: 'Carlos Ruiz (Jefe de Cocina)',
            schoolId: DEFAULT_SCHOOL_ID,
            schoolName: DEFAULT_SCHOOL_NAME,
            scope: 'recipes',
            action: 'update',
            entityName: 'Salmón al horno con patata panadera',
            summary:
              'Revisión de gramajes por tramo y protocolo APPCC de control de espinas.',
            details: [
              'Gramaje Lomo de salmón fresco: 65/90/110 g (Infantil / Prim. 1 / Prim. 2)',
              'Notas APPCC: Recepción <= 2 °C y corazón >= 70 °C durante 2 min',
            ],
          },
        ],
      },
    ],
  };
}

export const INITIAL_STATE: AppStateData = createInitialState();
