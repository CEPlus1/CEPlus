import { Ingredient, Recipe } from '../types';

export type SideDishKind =
  | 'ensalada'
  | 'hortaliza'
  | 'papa_batata'
  | 'cereal'
  | 'otro';

function normalizeCompare(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function capitalizeFirst(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Combina de forma natural el nombre del segundo plato con su guarnición para vistas resumen,
 * pedidos e impresión para familias, evitando redundancias si el segundo plato ya incluye "con..."
 * o ya menciona la propia guarnición.
 *
 * Ejemplos:
 * - ("Pollo al horno", "Ensalada variada") -> "Pollo al horno con Ensalada variada"
 * - ("Abadejo a la plancha", "Papas arrugadas") -> "Abadejo a la plancha con Papas arrugadas"
 * - ("Pollo en salsa con champiñones", "Ensalada variada") -> "Pollo en salsa con champiñones y Ensalada variada"
 * - ("Pollo al horno con ensalada variada", "Ensalada variada") -> "Pollo al horno con ensalada variada"
 */
export function formatSecondWithSideDish(
  segundoName?: string | null,
  guarnicionName?: string | null
): string {
  const main = String(segundoName ?? '').trim();
  const side = String(guarnicionName ?? '').trim();

  if (!main && !side) return '';
  if (!main) return side;
  if (!side) return main;

  const normMain = normalizeCompare(main);
  const normSide = normalizeCompare(side);

  if (!normSide) return main;
  if (normMain.includes(normSide)) {
    return main;
  }

  // Evitar redundancia cuando el segundo ya termina en "con ensalada" y la guarnición empieza por "ensalada"
  const mainHasCon = /\bcon\b/.test(normMain);
  if (mainHasCon) {
    const afterCon = normMain.split(/\bcon\b/).slice(1).join(' ').trim();
    const sideTokens = normSide.split(' ').filter((t) => t.length >= 4);
    if (
      sideTokens.length > 0 &&
      sideTokens.every((tok) => afterCon.includes(tok))
    ) {
      return main;
    }
    if (
      afterCon.includes('ensalada') &&
      normSide.startsWith('ensalada')
    ) {
      return main;
    }
    return `${main} y ${side}`;
  }

  return `${main} con ${side}`;
}

const MAIN_DISH_EXCLUDE_REGEX =
  /\b(lentejas?|garbanzos?|alubias?|habichuelas?|judias blancas|potaje|cocido|fabada|sopa|crema de|consome|gazpacho|salmorejo|macarrones|espaguetis|tallarines|fideos|lasana|canelones|paella|risotto|arroz caldoso|arroz a la cubana|arroz con pollo|arroz con verduras|pollo|pavo|ternera|cerdo|lomo|conejo|cordero|albondigas|hamburguesa|filete|pechuga|muslo|contramuslo|merluza|salmon|caballa|abadejo|bacalao|atun|bonito|dorada|lubina|sardina|boqueron|pescadilla|rape|lenguado|croquetas?|tortilla|huevos? rotos|huevos? rellenos|revuelto de|yogur|manzana fresca|platano|naranja|pera|mandarina|sandia|melon|kiwi|fresa|fruta)\b/;

const SIDE_DISH_POSITIVE_PATTERNS: RegExp[] = [
  /^guarnicion\b/,
  /^ensalada\b/,
  /^ensaladilla\b/,
  /^(papas?|patatas?)\s+(arrugadas?|guisadas?|asadas?|al horno|panadera|panaderas|al vapor|cocidas?|sancochadas?|fritas?|a lo pobre|con mojo|en gajos|salteadas?|del pais)\b/,
  /^(papas?|patatas?)\s+y\s+(batata|boniato|verduras?)\b/,
  /^(batata|batatas|boniato|boniatos)\s+(asada|asadas|asado|asados|guisada|guisadas|sancochada|sancochadas|al horno|al vapor|cocida|cocidas|salteada|salteadas)\b/,
  /^(batata|boniato)$/,
  /^pure\s+de\s+(patata|patatas|papa|papas|batata|boniato|zanahoria|calabaza|manzana)\b/,
  /^(verduras?|hortalizas?)\s+(salteadas?|asadas?|al vapor|a la plancha|rehogadas?|a la parrilla|al horno|de temporada|cocidas?)\b/,
  /^(salteado|parrillada|menestra|guarnicion)\s+de\s+(verduras?|hortalizas?|setas|champinones|calabacin|brocoli|judias)\b/,
  /^pisto(\s+(de\s+verduras?|manchego|casero|natural))?$/,
  /^(arroz)\s+(blanco|pilaf|basmati|hervido|vapor|al vapor|integral|aromatico)(\b|$)/,
  /^cuscus(\s+(de\s+verduras?|salteado|aromatico|al\s+vapor))?$/,
  /^(brocoli|coliflor|judias verdes|espinacas|acelgas|calabacin|berenjena|zanahorias?|champinones|setas|guisantes|esparragos|pimientos?)\s+(al vapor|saltead[oa]s?|a la plancha|asad[oa]s?|rehogad[oa]s?|rallad[oa]s?|al horno|con aceite|alinad[oa]s?)\b/,
  /^(tomate|tomates)\s+(alinad[oa]s?|en rodajas|con oregano|con aove|y pepino|con atun|natural)\b/,
  /^patatas?\s+y\s+verduras?\b/,
];

/**
 * Determina si un nombre de plato independiente corresponde a una Guarnición
 * (ensaladas, papas/patatas, batata, verduras salteadas/asadas, pisto, arroz blanco, etc.).
 */
export function isSideDishName(rawName: string): boolean {
  const norm = normalizeCompare(rawName);
  if (!norm || norm.length < 3) return false;

  // Rechazar claramente platos principales con proteína o primeros completos
  if (MAIN_DISH_EXCLUDE_REGEX.test(norm)) {
    // Excepción: "Guarnición de ..." explícito
    if (!norm.startsWith('guarnicion ')) {
      return false;
    }
  }

  return SIDE_DISH_POSITIVE_PATTERNS.some((pattern) => pattern.test(norm));
}

const INTEGRAL_FIRST_COURSE_LEFT_REGEX =
  /^(arroz|lentejas?|garbanzos?|alubias?|habichuelas?|potaje|sopa|crema|pure|macarrones|espaguetis|fideos|pasta|tallarines|paella|guiso|estofado|ensalada|yogur|fruta|manzana|platano|naranja)(\s+(integral|caldoso|estofad[oa]s?|cocid[oa]s?|en\s+salsa|natural))?$/;

/**
 * Separa automáticamente un plato compuesto importado (ej. "Pollo al horno con ensalada variada"
 * o "Abadejo a la plancha con papas arrugadas") en plato principal y guarnición independiente.
 * No divide platos donde "con" es parte intrínseca del primer plato (ej. "Arroz con verduras",
 * "Lentejas con verduras", "Macarrones con tomate").
 */
export function splitMainAndSideDish(rawDishName: string): {
  mainDish: string;
  sideDish: string | null;
} {
  const clean = String(rawDishName ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return { mainDish: '', sideDish: null };
  }

  // Si ya es una guarnición independiente, no dividir
  if (isSideDishName(clean)) {
    return { mainDish: clean, sideDish: null };
  }

  // 1. Separadores explícitos (" + ", " / ", " acompañado/a de ", " con guarnición de ")
  const explicitPatterns: RegExp[] = [
    /^(.+?)\s+(?:con\s+guarnici[oó]n\s+de|y\s+guarnici[oó]n\s+de|acompa[nñ]ad[oa]\s+de)\s+(.+)$/i,
    /^(.+?)\s+[+/]\s+(.+)$/,
  ];

  for (const rx of explicitPatterns) {
    const match = rx.exec(clean);
    if (match) {
      const left = match[1].trim();
      const right = match[2].trim();
      if (left.length >= 3 && right.length >= 3 && (isSideDishName(right) || /guarnici[oó]n/i.test(clean))) {
        return {
          mainDish: left,
          sideDish: capitalizeFirst(right.replace(/^guarnici[oó]n\s+de\s+/i, '')),
        };
      }
    }
  }

  // 2. Separador natural " con " (evaluar desde el último " con " hacia atrás para respetar "Pollo en salsa con ...")
  const conMatches = Array.from(clean.matchAll(/\s+con\s+/gi));
  for (let i = conMatches.length - 1; i >= 0; i--) {
    const m = conMatches[i];
    if (m.index === undefined) continue;
    const left = clean.slice(0, m.index).trim();
    const right = clean.slice(m.index + m[0].length).trim();
    if (left.length < 4 || right.length < 4) continue;

    // No dividir primeros platos integrales como "Arroz con verduras" o "Lentejas con patatas"
    if (INTEGRAL_FIRST_COURSE_LEFT_REGEX.test(normalizeCompare(left))) {
      continue;
    }

    if (isSideDishName(right)) {
      return {
        mainDish: left,
        sideDish: capitalizeFirst(right),
      };
    }
  }

  // 3. Separador " y " solo cuando la parte derecha es una guarnición inequívoca
  const yMatches = Array.from(clean.matchAll(/\s+y\s+/gi));
  for (let i = yMatches.length - 1; i >= 0; i--) {
    const m = yMatches[i];
    if (m.index === undefined) continue;
    const left = clean.slice(0, m.index).trim();
    const right = clean.slice(m.index + m[0].length).trim();
    if (left.length < 5 || right.length < 6) continue;
    if (INTEGRAL_FIRST_COURSE_LEFT_REGEX.test(normalizeCompare(left))) {
      continue;
    }
    if (isSideDishName(right)) {
      return {
        mainDish: left,
        sideDish: capitalizeFirst(right),
      };
    }
  }

  return { mainDish: clean, sideDish: null };
}

/**
 * Clasifica una guarnición por su naturaleza culinaria/nutricional para análisis normativo
 * y asignación coherente en el generador automático.
 */
export function classifySideDishKind(
  recipe: Recipe,
  ingredientsMap: Map<string, Ingredient>
): SideDishKind {
  const normName = normalizeCompare(recipe.name);

  if (
    /\b(ensalada|ensaladilla|tomate alinado|zanahoria rallada|lechuga|canonigos|rucula)\b/.test(
      normName
    ) ||
    (recipe.technique === 'Crudo' && recipe.mainGroup === 'Verdura')
  ) {
    return 'ensalada';
  }

  if (/\b(papa|papas|patata|patatas|batata|batatas|boniato|boniatos)\b/.test(normName)) {
    return 'papa_batata';
  }

  if (/\b(arroz|cuscus|quinoa|pasta|fideos|polenta)\b/.test(normName)) {
    return 'cereal';
  }

  if (recipe.mainGroup === 'Verdura') {
    return 'hortaliza';
  }

  // Inspeccionar ingredientes principales por peso
  let rawVegGrams = 0;
  let vegGrams = 0;
  let potatoGrams = 0;
  let cerealGrams = 0;

  for (const line of recipe.ingredients) {
    const ing = ingredientsMap.get(line.ingredientId);
    if (!ing) continue;
    const g = line.grams.primaria1;
    const ingNorm = normalizeCompare(ing.name);

    if (/\b(papa|patata|batata|boniato)\b/.test(ingNorm)) {
      potatoGrams += g;
    } else if (/\b(arroz|cuscus|quinoa|pasta|macarron|espagueti|trigo)\b/.test(ingNorm)) {
      cerealGrams += g;
    } else if (ing.nutritionalGroup === 'Verdura') {
      vegGrams += g;
      if (/\b(lechuga|tomate|pepino|canonigo|rucula|escarola|repollo|col|zanahoria)\b/.test(ingNorm)) {
        rawVegGrams += g;
      }
    }
  }

  if (potatoGrams >= Math.max(vegGrams, cerealGrams, 30)) return 'papa_batata';
  if (cerealGrams >= Math.max(vegGrams, potatoGrams, 25)) return 'cereal';
  if (recipe.technique === 'Crudo' && rawVegGrams >= 30) return 'ensalada';
  if (vegGrams >= 30) return 'hortaliza';

  return 'otro';
}

export function isVegetableOrSaladSideDish(
  recipe: Recipe,
  ingredientsMap: Map<string, Ingredient>
): boolean {
  const kind = classifySideDishKind(recipe, ingredientsMap);
  return kind === 'ensalada' || kind === 'hortaliza';
}
