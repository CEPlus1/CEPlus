import {
  AnalyzedNormativeRuleDraft,
  CourseType,
  CulinaryTechnique,
  DeliveryNoteData,
  DeliveryNoteItem,
  DeliveryNoteUnit,
  GeneratedIngredientProposal,
  NormativeDocumentAnalysis,
  NormativeHygieneGuideline,
  NutritionalGroup,
  RulePeriod,
  Season,
  SourcingMetric,
} from '../types';
import {
  cleanBase64Payload,
  parseGeminiJsonResponse,
} from '../utils/geminiJsonUtils';
import { inferProductType } from '../utils/recipeImportUtils';
import { isSideDishName, splitMainAndSideDish } from '../utils/sideDishUtils';
import { sanitizeTemplateHtml } from '../utils/technicalSheetTemplate';
import { sanitizeMenuTemplateHtml } from '../utils/menuTemplate';
import {
  MENU_SEASON_LABELS,
  MenuSeason,
  sanitizeAiFoodBannerSvg,
} from '../utils/menuVisuals';
import {
  ExtractedInitialMenuDocument,
  ExtractedMenuDay,
  isValidIsoDateKey,
  normalizeDayOfWeekLabel,
} from '../utils/schoolInitialMenuImport';

export const GEMINI_PROXY_ENDPOINT = '/api/gemini';
export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const VALID_GROUPS = new Set<NutritionalGroup>([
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
]);

const VALID_TECHNIQUES = new Set<CulinaryTechnique>([
  'Horno',
  'Plancha',
  'Guiso',
  'Fritura',
  'Crudo',
]);

const VALID_COURSES = new Set<CourseType>([
  'Primero',
  'Segundo',
  'Guarnición',
  'Postre',
]);

function normalizeSeason(raw: unknown): Season {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.includes('otoño') || s.includes('invierno')) return 'Otoño/Invierno';
  if (s.includes('primavera') || s.includes('verano')) return 'Primavera/Verano';
  return 'Todo el año';
}

const VALID_ALLERGENS = new Set([
  'gluten',
  'crustaceos',
  'huevos',
  'pescado',
  'cacahuetes',
  'soja',
  'lacteos',
  'frutos_cascara',
  'apio',
  'mostaza',
  'sesamo',
  'sulfitos',
  'altramuces',
  'moluscos',
]);

const VALID_RULE_KINDS = new Set([
  'group_frequency',
  'fish_frequency',
  'technique_frequency',
  'dessert_group_frequency',
  'no_consecutive_group',
  'max_average_cost',
  'sourcing_percentage',
  'hygiene_guideline',
]);

const MAX_DOCX_XML_UNCOMPRESSED_BYTES = 512 * 1024;

export class GeminiServiceError extends Error {
  public readonly userMessage: string;
  public readonly technicalDetail?: string;
  public readonly httpStatus?: number;

  constructor(userMessage: string, technicalDetail?: string, httpStatus?: number) {
    super(userMessage);
    this.name = 'GeminiServiceError';
    this.userMessage = userMessage;
    this.technicalDetail = technicalDetail;
    this.httpStatus = httpStatus;
  }
}

interface GeminiProxyResponse {
  text: string;
  model?: string;
}

interface GeminiProxyRequest {
  model?: string;
  contents:
    | string
    | { parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> };
  config?: Record<string, unknown>;
  signal?: AbortSignal;
}

interface GeminiServiceTestOverrides {
  fetchImpl?: typeof fetch;
  isPreview?: boolean;
}

let testOverrides: GeminiServiceTestOverrides | null = null;

export function setGeminiServiceTestOverrides(
  overrides: GeminiServiceTestOverrides | null
): void {
  testOverrides = overrides;
}

function getFetchImpl(): typeof fetch {
  return testOverrides?.fetchImpl ?? fetch;
}

/**
 * Detecta si la aplicación se está ejecutando en la vista previa local de AI Studio
 * (Cloud Run preview o localhost de desarrollo) frente a un despliegue de producción en Vercel.
 */
export function isAiStudioPreviewEnvironment(): boolean {
  if (typeof testOverrides?.isPreview === 'boolean') {
    return testOverrides.isPreview;
  }

  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
    if (metaEnv?.DEV === true) {
      return true;
    }
  } catch {
    // Entorno Node/test sin import.meta.env
  }

  if (typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app') ||
      host.endsWith('.aistudio.google.com')
    );
  }

  return false;
}

async function parseJsonFetchResponse(
  response: Response,
  fallbackMessage: string
): Promise<Record<string, unknown>> {
  const rawResponseText = await response.text();
  let body: Record<string, unknown> = {};
  let jsonParseError: string | null = null;

  if (rawResponseText.trim()) {
    try {
      body = JSON.parse(rawResponseText) as Record<string, unknown>;
    } catch (parseErr) {
      jsonParseError = parseErr instanceof Error ? parseErr.message : String(parseErr);
    }
  }

  if (!response.ok) {
    const friendly =
      typeof body?.error === 'string' && body.error.trim()
        ? body.error
        : `${fallbackMessage} (HTTP ${response.status}).`;
    const technical =
      typeof body?.technicalDetail === 'string' && body.technicalDetail.trim()
        ? body.technicalDetail
        : jsonParseError
          ? `HTTP ${response.status} ${response.statusText} — Respuesta no JSON: ${rawResponseText.slice(0, 220).replace(/\s+/g, ' ')}`
          : `HTTP ${response.status} ${response.statusText}`;
    throw new GeminiServiceError(friendly, technical, response.status);
  }

  if (jsonParseError) {
    throw new GeminiServiceError(
      'El servidor respondió correctamente, pero la respuesta JSON no se pudo interpretar.',
      `JSON.parse error (HTTP ${response.status}): ${jsonParseError} — Fragmento: ${rawResponseText.slice(0, 180)}`,
      502
    );
  }

  return body;
}

/**
 * Envía una petición centralizada al endpoint serverless `/api/gemini` (Vercel y servidor Express).
 * La clave secreta GEMINI_API_KEY nunca se expone ni se lee en el navegador.
 */
export async function callGeminiProxy(
  request: GeminiProxyRequest
): Promise<GeminiProxyResponse> {
  const fetchFn = getFetchImpl();
  const response = await fetchFn(GEMINI_PROXY_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: request.model ?? DEFAULT_GEMINI_MODEL,
      contents: request.contents,
      config: request.config,
    }),
    signal: request.signal,
  });

  const body = await parseJsonFetchResponse(
    response,
    'No se pudo completar el análisis del documento'
  );

  const text = typeof body.text === 'string' ? body.text : '';
  if (!text.trim()) {
    throw new GeminiServiceError(
      'El servicio de análisis devolvió una respuesta vacía.',
      `Respuesta sin campo "text" desde ${GEMINI_PROXY_ENDPOINT}.`,
      502
    );
  }

  return {
    text,
    model: typeof body.model === 'string' ? body.model : request.model ?? DEFAULT_GEMINI_MODEL,
  };
}

/**
 * Ejecuta una operación contra `/api/gemini` y, únicamente en la vista previa local de AI Studio
 * si el endpoint `/api/gemini` no estuviera disponible (HTTP 404/405), recurre al endpoint Express
 * equivalente del entorno local sin usar jamás claves en el navegador.
 */
async function runWithAiStudioPreviewFallback<T>(
  primaryProxyCall: () => Promise<T>,
  previewFallbackRoute: string,
  previewFallbackBody: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  try {
    return await primaryProxyCall();
  } catch (err) {
    const canFallbackInPreview =
      isAiStudioPreviewEnvironment() &&
      err instanceof GeminiServiceError &&
      (err.httpStatus === 404 || err.httpStatus === 405);

    if (!canFallbackInPreview) {
      throw err;
    }

    const fetchFn = getFetchImpl();
    const fallbackResponse = await fetchFn(previewFallbackRoute, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(previewFallbackBody),
      signal,
    });
    const fallbackJson = await parseJsonFetchResponse(
      fallbackResponse,
      'No se pudo completar el análisis automático en vista previa'
    );
    return fallbackJson as unknown as T;
  }
}

function normalizeUnit(raw: unknown): DeliveryNoteUnit {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'l' || s === 'lt' || s === 'litro' || s === 'litros') return 'L';
  if (
    s === 'ud' ||
    s === 'u' ||
    s === 'uds' ||
    s === 'unidad' ||
    s === 'unidades' ||
    s === 'caja' ||
    s === 'pack'
  ) {
    return 'ud';
  }
  return 'kg';
}

function toSafeNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Number(raw.toFixed(4)));
  }
  if (typeof raw === 'string') {
    const parsed = parseFloat(raw.replace(',', '.').replace(/[^0-9.-]/g, ''));
    if (Number.isFinite(parsed)) {
      return Math.max(0, Number(parsed.toFixed(4)));
    }
  }
  return 0;
}

function toOptionalInt(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const n = typeof val === 'number' ? val : Number(String(val).replace(',', '.'));
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : undefined;
}

function toOptionalFloat(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const n = typeof val === 'number' ? val : Number(String(val).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : undefined;
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const cleaned = cleanBase64Payload(base64).base64;
  if (typeof atob === 'function') {
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  // Entorno Node (pruebas unitarias)
  const buf = Buffer.from(cleaned, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function inflateRawBytesCapped(
  compressed: Uint8Array,
  maxBytes: number
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') {
    throw new GeminiServiceError(
      'Tu navegador no soporta la descompresión directa de archivos Word (.docx). Guárdalo como PDF o HTML e inténtalo de nuevo.',
      'DecompressionStream API no disponible en este navegador.',
      400
    );
  }

  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const safeCopy = new Uint8Array(compressed.byteLength);
  safeCopy.set(compressed);
  void writer.write(safeCopy).then(() => writer.close());

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new GeminiServiceError(
          'El archivo Word (.docx) supera el límite seguro de estructura interna (512 KB).',
          'DOCX_LIMIT_EXCEEDED',
          400
        );
      }
      chunks.push(value);
    }
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Extrae de forma segura la estructura de tablas y párrafos de word/document.xml
 * dentro de un archivo .docx (ZIP) directamente en cliente/runtime sin dependencias externas.
 */
export async function extractDocxStructureTextFromBase64(
  fileBase64: string
): Promise<string> {
  const bytes = decodeBase64ToBytes(fileBase64);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');

  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  let xmlText = '';

  if (eocdOffset !== -1) {
    const centralDirSize = view.getUint32(eocdOffset + 12, true);
    const centralDirOffset = view.getUint32(eocdOffset + 16, true);
    let cursor = centralDirOffset;
    const limit = Math.min(bytes.length, centralDirOffset + centralDirSize);

    while (cursor + 46 <= limit) {
      if (view.getUint32(cursor, true) !== 0x02014b50) break;
      const compressionMethod = view.getUint16(cursor + 10, true);
      const compressedSize = view.getUint32(cursor + 20, true);
      const uncompressedSize = view.getUint32(cursor + 24, true);
      const nameLen = view.getUint16(cursor + 28, true);
      const extraLen = view.getUint16(cursor + 30, true);
      const commentLen = view.getUint16(cursor + 32, true);
      const localHeaderOffset = view.getUint32(cursor + 42, true);
      const entryName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));

      if (entryName === 'word/document.xml') {
        if (localHeaderOffset < 0 || localHeaderOffset + 30 > bytes.length) break;
        if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) break;
        if (uncompressedSize > MAX_DOCX_XML_UNCOMPRESSED_BYTES) {
          throw new GeminiServiceError(
            'El XML interno del archivo .docx supera el límite seguro de 512 KB.',
            'HTTP 400: DOCX XML > 512 KB',
            400
          );
        }
        const localNameLen = view.getUint16(localHeaderOffset + 26, true);
        const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const dataEnd = dataStart + compressedSize;
        if (dataEnd > bytes.length) break;

        const slice = bytes.subarray(dataStart, dataEnd);
        if (compressionMethod === 0) {
          xmlText = decoder.decode(slice);
        } else if (compressionMethod === 8) {
          const inflated = await inflateRawBytesCapped(
            slice,
            MAX_DOCX_XML_UNCOMPRESSED_BYTES
          );
          xmlText = decoder.decode(inflated);
        }
        break;
      }

      cursor += 46 + nameLen + extraLen + commentLen;
    }
  }

  if (!xmlText) {
    throw new GeminiServiceError(
      'No se encontró el documento interno (word/document.xml) en el archivo Word (.docx) subido.',
      'HTTP 400: Archivo .docx sin word/document.xml.',
      400
    );
  }

  const structured = xmlText
    .replace(/<w:tbl\b[^>]*>/gi, '\n[INICIO TABLA]\n')
    .replace(/<\/w:tbl>/gi, '\n[FIN TABLA]\n')
    .replace(/<w:tr\b[^>]*>/gi, '\nFILA: | ')
    .replace(/<\/w:tr>/gi, '')
    .replace(/<\/w:tc>/gi, ' | ')
    .replace(/<w:br\b[^>]*\/?>/gi, ' ')
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return decodeXmlEntities(structured).slice(0, 45000);
}

// ============================================================================
// 1. DIGITALIZACIÓN DE ALBARANES (DeliveryNoteDigitizer)
// ============================================================================

export async function analyzeDeliveryNoteImage(params: {
  imageBase64: string;
  mimeType: string;
}): Promise<DeliveryNoteData> {
  const cleaned = cleanBase64Payload(params.imageBase64);
  if (cleaned.base64.length < 20) {
    throw new GeminiServiceError(
      'No se ha recibido una imagen válida del albarán para analizar.',
      'HTTP 400: imageBase64 vacío o incompleto tras limpiar el prefijo Base64.',
      400
    );
  }

  const rawMime =
    (params.mimeType?.trim().toLowerCase() || cleaned.detectedMimeType || 'image/jpeg');
  const normalizedMime = ALLOWED_IMAGE_MIME_TYPES.has(rawMime)
    ? rawMime === 'image/jpg'
      ? 'image/jpeg'
      : rawMime
    : 'image/jpeg';

  const prompt = [
    'Eres un sistema experto de digitalización de albaranes de compra para comedores escolares en España.',
    'Analiza la imagen del albarán de entrega y extrae TODOS los datos visibles con máxima precisión.',
    'Instrucciones:',
    '- Extrae el nombre del proveedor (supplierName), la fecha del albarán en formato YYYY-MM-DD si es posible (documentDate) y el número de albarán o documento (documentNumber).',
    '- Extrae cada línea de producto con: nombre del artículo limpio en español (productName), cantidad numérica (quantity), unidad normalizada estrictamente a "kg", "L" o "ud" (unit), precio unitario en euros sin símbolo € (unitPrice) e importe total de la línea en euros (totalAmount).',
    '- Si el importe total no aparece explícito en una línea pero sí cantidad y precio unitario, calcúlalo (quantity * unitPrice). Si falta el precio unitario pero aparecen cantidad e importe total, calcúlalo (totalAmount / quantity).',
    '- Si algún campo de cabecera no es legible, devuélvelo como cadena vacía "".',
    '- Devuelve únicamente JSON válido conforme al esquema, sin bloques markdown.',
  ].join('\n');

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      supplierName: {
        type: 'STRING',
        description: 'Nombre del proveedor o distribuidor que emite el albarán.',
      },
      documentDate: {
        type: 'STRING',
        description: 'Fecha del albarán en formato YYYY-MM-DD si está visible.',
      },
      documentNumber: {
        type: 'STRING',
        description: 'Número de documento o referencia del albarán.',
      },
      notes: {
        type: 'STRING',
        description: 'Observaciones relevantes o incidencias detectadas en el albarán.',
      },
      items: {
        type: 'ARRAY',
        description: 'Listado de artículos detectados en el albarán.',
        items: {
          type: 'OBJECT',
          properties: {
            productName: { type: 'STRING', description: 'Nombre del producto o ingrediente.' },
            quantity: { type: 'NUMBER', description: 'Cantidad entregada.' },
            unit: { type: 'STRING', description: 'Unidad de medida: kg, L o ud.' },
            unitPrice: { type: 'NUMBER', description: 'Precio unitario en euros (€).' },
            vatPercent: { type: 'NUMBER', description: 'Porcentaje de IVA aplicable si aparece (ej. 4, 10, 21). Opcional.' },
            totalAmount: { type: 'NUMBER', description: 'Importe total de la línea en euros (€).' },
          },
          required: ['productName', 'quantity', 'unit', 'unitPrice', 'totalAmount'],
        },
      },
    },
    required: ['supplierName', 'documentDate', 'documentNumber', 'items'],
  };

  return runWithAiStudioPreviewFallback(
    async () => {
      const proxyResult = await callGeminiProxy({
        model: DEFAULT_GEMINI_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: cleaned.base64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: 'LOW' },
        },
      });

      const parsed = parseGeminiJsonResponse<{
        supplierName?: string;
        documentDate?: string;
        documentNumber?: string;
        notes?: string;
        items?: Array<{
          productName?: string;
          quantity?: number;
          unit?: string;
          unitPrice?: number;
          vatPercent?: number;
          totalAmount?: number;
        }>;
      }>(proxyResult.text);

      const normalizedItems: DeliveryNoteItem[] = Array.isArray(parsed.items)
        ? parsed.items
            .filter((it) => it && String(it.productName ?? '').trim().length > 0)
            .map((it, idx) => {
              const quantity = toSafeNumber(it.quantity);
              let unitPrice = toSafeNumber(it.unitPrice);
              let totalAmount = toSafeNumber(it.totalAmount);
              const vatPercent = toSafeNumber(it.vatPercent);

              if (totalAmount === 0 && quantity > 0 && unitPrice > 0) {
                totalAmount = Number((quantity * unitPrice).toFixed(2));
              } else if (unitPrice === 0 && quantity > 0 && totalAmount > 0) {
                unitPrice = Number((totalAmount / quantity).toFixed(2));
              }

              return {
                id: `alb-item-${Date.now()}-${idx}`,
                productName: String(it.productName ?? '').trim(),
                quantity,
                unit: normalizeUnit(it.unit),
                unitPrice: Number(unitPrice.toFixed(2)),
                vatPercent: vatPercent > 0 ? Number(vatPercent.toFixed(2)) : 0,
                totalAmount: Number(totalAmount.toFixed(2)),
              };
            })
        : [];

      return {
        supplierName: String(parsed.supplierName ?? '').trim(),
        documentDate: String(parsed.documentDate ?? '').trim(),
        documentNumber: String(parsed.documentNumber ?? '').trim(),
        notes: String(parsed.notes ?? '').trim(),
        items: normalizedItems,
      };
    },
    '/api/delivery-notes/analyze',
    {
      imageBase64: cleaned.base64,
      mimeType: normalizedMime,
    }
  );
}

// ============================================================================
// 2. ANÁLISIS DOCUMENTAL DE NORMATIVA (NormativeDocumentImporter)
// ============================================================================

export async function analyzeNormativeDocument(params: {
  fileName: string;
  schoolName: string;
  mimeType?: string;
  fileBase64?: string;
  textContent?: string;
}): Promise<NormativeDocumentAnalysis> {
  const safeFileName = params.fileName.trim() || 'documento-normativo';
  const cleanedBinary = cleanBase64Payload(params.fileBase64 ?? '');
  const normalizedMime =
    (params.mimeType?.trim().toLowerCase() || cleanedBinary.detectedMimeType || '');

  const hasText = typeof params.textContent === 'string' && params.textContent.trim().length >= 15;
  const hasBinary = cleanedBinary.base64.length >= 20;

  if (!hasText && !hasBinary) {
    throw new GeminiServiceError(
      'Adjunta un documento PDF, imagen (JPG/PNG) o archivo de texto con contenido normativo válido.',
      'HTTP 400: No se recibió texto legible ni contenido Base64 válido.',
      400
    );
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (hasText) {
    parts.push({
      text: `CONTENIDO DEL DOCUMENTO (${safeFileName}):\n\n${String(params.textContent).slice(0, 60000)}`,
    });
  } else if (hasBinary) {
    let safeMime = 'application/pdf';
    if (
      normalizedMime === 'application/pdf' ||
      (!normalizedMime && safeFileName.toLowerCase().endsWith('.pdf'))
    ) {
      safeMime = 'application/pdf';
    } else if (ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
      safeMime = normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime;
    } else {
      throw new GeminiServiceError(
        'Formato de archivo no soportado. Usa PDF, JPG, PNG, WebP o texto (.txt).',
        `HTTP 400: mimeType no soportado ("${normalizedMime || 'vacío'}").`,
        400
      );
    }

    parts.push({
      inlineData: {
        mimeType: safeMime,
        data: cleanedBinary.base64,
      },
    });
  }

  const prompt = [
    'Eres un auditor especialista en nutrición escolar, seguridad alimentaria APPCC, pliegos de colectividades y programas como Ecocomedores en España.',
    `Analiza el documento adjunto ("${safeFileName}") y extrae TODAS las reglas normativas, objetivos de compra sostenible/local y directrices higiénico-sanitarias en JSON estructurado.`,
    'Reglas estrictas para mapear cada norma extraída al Motor Normativo de CEPlus:',
    '1. programName: Nombre claro del programa, decreto, pliego o guía detectada (ej. "Programa Ecocomedores Escolares", "Normativa Nutricional Autonómica").',
    '2. summary: Resumen ejecutivo en 1-2 frases en español de lo que exige el documento.',
    '3. rules: Lista de reglas accionables. Usa EXACTAMENTE uno de estos valores en "kind":',
    '   - "group_frequency": frecuencia semanal o mensual de uno o varios grupos nutricionales. Usa "targetGroups" solo con valores exactos de: ["Verdura","Legumbre","Pescado azul","Pescado blanco","Carne blanca","Carne roja","Cereal/Patata","Fruta","Lácteo","Huevo","Grasa"], y rellena "min" y/o "max".',
    '   - "fish_frequency": frecuencia de pescado (targetGroups: ["Pescado azul","Pescado blanco"]), "min", "max", y "minSubGroupCount" para mínimo de pescado azul.',
    '   - "technique_frequency": límite o mínimo de una técnica culinaria. Usa "targetTechnique" solo con: "Horno", "Plancha", "Guiso", "Fritura" o "Crudo", y rellena "min" y/o "max".',
    '   - "dessert_group_frequency": frecuencia de fruta fresca o lácteo en el postre ("targetGroups": ["Fruta"] o ["Lácteo"]), "min" y "max".',
    '   - "no_consecutive_group": prohibición de repetir el mismo grupo nutricional en días lectivos consecutivos.',
    '   - "max_average_cost": techo presupuestario o coste máximo diario por menú en euros ("maxCostEuro").',
    '   - "sourcing_percentage": porcentaje mínimo de compra/uso de producto local/proximidad Km 0 o producto ecológico. Usa "sourcingMetric": "local" o "organic", y "minPercent" (número de 1 a 100, ej. 45 para 45%).',
    '   - "hygiene_guideline": directriz higiénico-sanitaria, nota APPCC obligatoria, control de temperaturas críticas, restricción de sal/azúcares añadidos o aceites obligatorios. Rellena "guidelineNotes" con la instrucción operativa clara.',
    '4. period: usa "semanal" o "mensual" (por defecto "semanal" para frecuencias semanales y reglas de sostenibilidad).',
    '5. hygieneGuidelines: además, resume las directrices higiénico-sanitarias / APPCC clave del documento con title, category ("APPCC", "Nutrición", "Sostenibilidad", "Técnica culinaria") y detail.',
    'Devuelve únicamente JSON válido conforme al esquema.',
  ].join('\n');

  parts.push({ text: prompt });

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      programName: {
        type: 'STRING',
        description: 'Nombre del programa, normativa o pliego detectado.',
      },
      summary: {
        type: 'STRING',
        description: 'Resumen breve en español del alcance del documento.',
      },
      rules: {
        type: 'ARRAY',
        description: 'Reglas normativas extraídas del documento.',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            description: { type: 'STRING' },
            period: { type: 'STRING', description: '"semanal" o "mensual"' },
            kind: {
              type: 'STRING',
              description:
                'Uno de: group_frequency, fish_frequency, technique_frequency, dessert_group_frequency, no_consecutive_group, max_average_cost, sourcing_percentage, hygiene_guideline',
            },
            targetGroups: { type: 'ARRAY', items: { type: 'STRING' } },
            minSubGroupCount: { type: 'NUMBER' },
            targetTechnique: { type: 'STRING' },
            min: { type: 'NUMBER' },
            max: { type: 'NUMBER' },
            maxCostEuro: { type: 'NUMBER' },
            sourcingMetric: {
              type: 'STRING',
              description: '"local" para producto local/proximidad Km 0 o "organic" para ecológico',
            },
            minPercent: { type: 'NUMBER' },
            guidelineNotes: { type: 'STRING' },
          },
          required: ['name', 'description', 'period', 'kind'],
        },
      },
      hygieneGuidelines: {
        type: 'ARRAY',
        description: 'Directrices higiénico-sanitarias, APPCC o técnicas destacadas.',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            category: { type: 'STRING' },
            detail: { type: 'STRING' },
          },
          required: ['title', 'category', 'detail'],
        },
      },
    },
    required: ['programName', 'summary', 'rules', 'hygieneGuidelines'],
  };

  return runWithAiStudioPreviewFallback(
    async () => {
      const proxyResult = await callGeminiProxy({
        model: DEFAULT_GEMINI_MODEL,
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: 'LOW' },
        },
      });

      const parsed = parseGeminiJsonResponse<{
        programName?: string;
        summary?: string;
        rules?: Array<Record<string, unknown>>;
        hygieneGuidelines?: Array<Record<string, unknown>>;
      }>(proxyResult.text);

      const normalizedRules: AnalyzedNormativeRuleDraft[] = Array.isArray(parsed.rules)
        ? parsed.rules
            .filter((r) => r && String(r.name ?? '').trim().length > 0)
            .map((r, idx) => {
              const rawKind = String(r.kind ?? '').trim();
              const kind = (
                VALID_RULE_KINDS.has(rawKind) ? rawKind : 'hygiene_guideline'
              ) as AnalyzedNormativeRuleDraft['kind'];
              const period: RulePeriod =
                String(r.period ?? '').toLowerCase() === 'mensual' ? 'mensual' : 'semanal';

              const rawGroups = Array.isArray(r.targetGroups)
                ? r.targetGroups
                    .map((g) => String(g).trim() as NutritionalGroup)
                    .filter((g) => VALID_GROUPS.has(g))
                : [];

              const rawTech = String(r.targetTechnique ?? '').trim() as CulinaryTechnique;
              const targetTechnique = VALID_TECHNIQUES.has(rawTech) ? rawTech : undefined;

              const rawMetric = String(r.sourcingMetric ?? '').trim().toLowerCase();
              const sourcingMetric: SourcingMetric | undefined =
                kind === 'sourcing_percentage'
                  ? rawMetric === 'organic' || rawMetric.includes('eco')
                    ? 'organic'
                    : 'local'
                  : undefined;

              const minNum = toOptionalInt(r.min);
              const maxNum = toOptionalInt(r.max);
              const minSub = toOptionalInt(r.minSubGroupCount);
              const maxCost = toOptionalFloat(r.maxCostEuro);
              const rawPercent = toOptionalInt(r.minPercent);
              const minPercent =
                rawPercent !== undefined
                  ? Math.min(100, Math.max(1, rawPercent))
                  : kind === 'sourcing_percentage'
                    ? 45
                    : undefined;

              return {
                tempId: `draft-rule-${Date.now()}-${idx}`,
                name: String(r.name ?? '').trim(),
                description:
                  String(r.description ?? '').trim() ||
                  'Regla extraída de normativa documental.',
                period,
                kind,
                targetGroups:
                  kind === 'fish_frequency'
                    ? ['Pescado azul', 'Pescado blanco']
                    : rawGroups.length > 0
                      ? rawGroups
                      : kind === 'dessert_group_frequency'
                        ? ['Fruta']
                        : kind === 'group_frequency'
                          ? ['Verdura']
                          : undefined,
                requiredSubGroup: kind === 'fish_frequency' ? 'Pescado azul' : undefined,
                minSubGroupCount: kind === 'fish_frequency' ? (minSub ?? 1) : undefined,
                targetTechnique:
                  kind === 'technique_frequency' ? (targetTechnique ?? 'Fritura') : undefined,
                min:
                  kind === 'group_frequency' ||
                  kind === 'fish_frequency' ||
                  kind === 'technique_frequency' ||
                  kind === 'dessert_group_frequency'
                    ? minNum
                    : undefined,
                max:
                  kind === 'group_frequency' ||
                  kind === 'fish_frequency' ||
                  kind === 'technique_frequency' ||
                  kind === 'dessert_group_frequency'
                    ? maxNum
                    : undefined,
                maxCostEuro: kind === 'max_average_cost' ? (maxCost ?? 2.5) : undefined,
                sourcingMetric,
                minPercent,
                guidelineNotes:
                  kind === 'hygiene_guideline'
                    ? String(r.guidelineNotes ?? r.description ?? '').trim()
                    : undefined,
              };
            })
        : [];

      const normalizedGuidelines: NormativeHygieneGuideline[] = Array.isArray(
        parsed.hygieneGuidelines
      )
        ? parsed.hygieneGuidelines
            .filter((g) => g && String(g.title ?? '').trim().length > 0)
            .map((g) => ({
              title: String(g.title ?? '').trim(),
              category: String(g.category ?? 'APPCC').trim(),
              detail: String(g.detail ?? '').trim(),
            }))
        : [];

      return {
        programName: String(parsed.programName ?? safeFileName).trim() || safeFileName,
        summary:
          String(parsed.summary ?? '').trim() ||
          'Documento analizado correctamente con reglas extraídas para revisión.',
        rules: normalizedRules,
        hygieneGuidelines: normalizedGuidelines,
      };
    },
    '/api/rules/analyze-document',
    {
      fileName: safeFileName,
      schoolName: params.schoolName,
      ...(params.mimeType ? { mimeType: params.mimeType } : {}),
      ...(hasBinary ? { fileBase64: cleanedBinary.base64 } : {}),
      ...(hasText ? { textContent: params.textContent } : {}),
    }
  );
}

// ============================================================================
// 3. IMPORTACIÓN MASIVA Y GENERACIÓN DE FICHAS TÉCNICAS (BulkRecipeImportModal)
// ============================================================================

export interface GeneratedRecipeSheetResult {
  name: string;
  course: CourseType;
  mainGroup: NutritionalGroup;
  technique: CulinaryTechnique;
  steps: string;
  appccNotes: string;
  ingredients: GeneratedIngredientProposal[];
}

export async function generateRecipeSheet(params: {
  dishName: string;
  courseHint?: CourseType;
  existingIngredients: Array<{
    id: string;
    name: string;
    unit: string;
    nutritionalGroup: string;
  }>;
  signal?: AbortSignal;
}): Promise<GeneratedRecipeSheetResult> {
  const cleanDishName = params.dishName.trim();
  if (cleanDishName.length < 2 || cleanDishName.length > 160) {
    throw new GeminiServiceError(
      'Introduce un nombre de plato válido (entre 2 y 160 caracteres).',
      'HTTP 400: dishName vacío o fuera de rango.',
      400
    );
  }

  const catalogList = params.existingIngredients
    .slice(0, 150)
    .map((ing) => ({
      id: String(ing.id ?? '').trim(),
      name: String(ing.name ?? '').trim(),
      unit: String(ing.unit ?? 'kg').trim(),
      nutritionalGroup: String(ing.nutritionalGroup ?? 'Verdura').trim(),
    }))
    .filter((i) => i.id && i.name);

  const catalogText =
    catalogList.length > 0
      ? catalogList
          .map((i) => `- [${i.id}] ${i.name} (${i.unit}, ${i.nutritionalGroup})`)
          .join('\n')
      : '(Catálogo vacío)';

  const prompt = [
    'Eres un nutricionista y jefe de cocina experto en colectividades escolares en España (guías AESAN / NAOS y control APPCC).',
    `Elabora la ficha técnica profesional completa para el plato escolar: "${cleanDishName}".`,
    params.courseHint
      ? `Posición detectada en el menú del centro: ${params.courseHint}.`
      : '',
    '',
    'BASE DE DATOS DE INGREDIENTES DISPONIBLES EN EL COLEGIO:',
    catalogText,
    '',
    'INSTRUCCIONES ESTRICTAS:',
    '1. Clasificación automática:',
    '   - course: exactamente uno de "Primero", "Segundo", "Guarnición" o "Postre". Usa "Guarnición" siempre que el plato sea un acompañamiento (ensaladas de acompañamiento, papas arrugadas/panadera/asadas/guisadas, batata, verduras salteadas, pisto de guarnición, arroz blanco de acompañamiento, puré de patata/batata, etc.).',
    '   - technique: exactamente uno de "Horno", "Plancha", "Guiso", "Fritura" o "Crudo".',
    '   - mainGroup: exactamente uno de ["Verdura","Legumbre","Pescado azul","Pescado blanco","Carne blanca","Carne roja","Cereal/Patata","Fruta","Lácteo","Huevo","Grasa"].',
    '2. Ingredientes (entre 2 y 9 ingredientes realistas para cocina escolar colectiva):',
    '   - SIEMPRE que un ingrediente coincida o sea equivalente a uno de la lista disponible arriba, pon su "matchedIngredientId" EXACTO y usa su mismo nombre.',
    '   - Si el ingrediente NO existe en la base de datos del colegio, deja "matchedIngredientId" vacío "" y proporciona un nombre limpio en español, precio estimado realista de mercado mayorista en España (€/kg o €/L), unidad ("kg" o "L"), merma estimada (0-60%), grupo nutricional, temporada y sus alérgenos UE 1169/2011.',
    '   - Gramajes netos realistas por ración escolar (en gramos o mililitros) cumpliendo Infantil (3–5 años) <= Primaria 1 (6–9 años) <= Primaria 2 (10–12 años).',
    '3. Alérgenos permitidos exclusivamente: ["gluten","crustaceos","huevos","pescado","cacahuetes","soja","lacteos","frutos_cascara","apio","mostaza","sesamo","sulfitos","altramuces","moluscos"].',
    '4. steps: Elaboración paso a paso clara y numerada pensada para cocina de colectividades escolares.',
    '5. appccNotes: Puntos críticos APPCC concretos (temperaturas de cocción en centro >= 75 °C, mantenimiento en caliente >= 65 °C o frío <= 4 °C, higiene y control de contaminación cruzada de alérgenos).',
    'Devuelve únicamente JSON válido conforme al esquema.',
  ].join('\n');

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      name: { type: 'STRING' },
      course: { type: 'STRING', description: 'Primero, Segundo, Guarnición o Postre' },
      mainGroup: { type: 'STRING' },
      technique: {
        type: 'STRING',
        description: 'Horno, Plancha, Guiso, Fritura o Crudo',
      },
      steps: { type: 'STRING' },
      appccNotes: { type: 'STRING' },
      ingredients: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            matchedIngredientId: { type: 'STRING' },
            gramsInfantil: { type: 'NUMBER' },
            gramsPrimaria1: { type: 'NUMBER' },
            gramsPrimaria2: { type: 'NUMBER' },
            estimatedPricePerUnit: { type: 'NUMBER' },
            unit: { type: 'STRING', description: 'kg o L' },
            wastePercent: { type: 'NUMBER' },
            nutritionalGroup: { type: 'STRING' },
            productType: {
              type: 'STRING',
              description:
                'Carne, Pescado, Verdura, Fruta, Legumbre, Cereal/Pasta, Lácteo, Huevo, Especias, Aceite/Condimento u Otros',
            },
            season: { type: 'STRING' },
            allergens: { type: 'ARRAY', items: { type: 'STRING' } },
            isLocal: { type: 'BOOLEAN' },
            isOrganic: { type: 'BOOLEAN' },
          },
          required: [
            'name',
            'gramsInfantil',
            'gramsPrimaria1',
            'gramsPrimaria2',
            'estimatedPricePerUnit',
            'unit',
            'wastePercent',
            'nutritionalGroup',
            'season',
            'allergens',
          ],
        },
      },
    },
    required: [
      'name',
      'course',
      'mainGroup',
      'technique',
      'steps',
      'appccNotes',
      'ingredients',
    ],
  };

  return runWithAiStudioPreviewFallback(
    async () => {
      const proxyResult = await callGeminiProxy({
        model: DEFAULT_GEMINI_MODEL,
        contents: { parts: [{ text: prompt }] },
        config: {
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: 'LOW' },
        },
        signal: params.signal,
      });

      const parsed = parseGeminiJsonResponse<{
        name?: string;
        course?: string;
        mainGroup?: string;
        technique?: string;
        steps?: string;
        appccNotes?: string;
        ingredients?: Array<Record<string, unknown>>;
      }>(proxyResult.text);

      const catalogIdSet = new Set(catalogList.map((i) => i.id));

      const rawCourse = String(parsed.course ?? '').trim() as CourseType;
      const course: CourseType =
        params.courseHint === 'Guarnición'
          ? 'Guarnición'
          : VALID_COURSES.has(rawCourse)
            ? rawCourse
            : isSideDishName(cleanDishName)
              ? 'Guarnición'
              : params.courseHint ?? 'Primero';

      const rawTech = String(parsed.technique ?? '').trim() as CulinaryTechnique;
      const technique: CulinaryTechnique = VALID_TECHNIQUES.has(rawTech) ? rawTech : 'Guiso';

      const rawMainGroup = String(parsed.mainGroup ?? '').trim() as NutritionalGroup;
      const mainGroup: NutritionalGroup = VALID_GROUPS.has(rawMainGroup)
        ? rawMainGroup
        : 'Verdura';

      const normalizedIngredients: GeneratedIngredientProposal[] = Array.isArray(
        parsed.ingredients
      )
        ? parsed.ingredients
            .filter((item) => item && String(item.name ?? '').trim().length > 0)
            .slice(0, 14)
            .map((item) => {
              const gInf = Math.max(1, Math.round(toSafeNumber(item.gramsInfantil) || 30));
              const gP1 = Math.max(
                gInf,
                Math.round(toSafeNumber(item.gramsPrimaria1) || Math.round(gInf * 1.25))
              );
              const gP2 = Math.max(
                gP1,
                Math.round(toSafeNumber(item.gramsPrimaria2) || Math.round(gP1 * 1.25))
              );

              const rawMatchedId = String(item.matchedIngredientId ?? '').trim();
              const matchedIngredientId =
                rawMatchedId && catalogIdSet.has(rawMatchedId) ? rawMatchedId : undefined;

              const rawIngGroup = String(item.nutritionalGroup ?? '').trim() as NutritionalGroup;
              const nutritionalGroup: NutritionalGroup = VALID_GROUPS.has(rawIngGroup)
                ? rawIngGroup
                : mainGroup;

              const season: Season = normalizeSeason(item.season);

              const rawAllergens = Array.isArray(item.allergens)
                ? item.allergens
                    .map((a) => String(a).trim().toLowerCase())
                    .filter((a) => VALID_ALLERGENS.has(a))
                : [];
              const allergens = Array.from(new Set(rawAllergens)) as GeneratedIngredientProposal['allergens'];

              const unitRaw = String(item.unit ?? 'kg').trim().toLowerCase();
              const unit: 'kg' | 'L' =
                unitRaw === 'l' || unitRaw === 'litro' || unitRaw === 'litros' ? 'L' : 'kg';

              const price = Math.max(
                0.3,
                Number((toSafeNumber(item.estimatedPricePerUnit) || 2.5).toFixed(2))
              );
              const waste = Math.min(70, Math.max(0, Math.round(toSafeNumber(item.wastePercent))));

              const rawName = String(item.name ?? '').trim();
              const productType = inferProductType(
                rawName,
                nutritionalGroup,
                typeof item.productType === 'string' ? item.productType : undefined
              );

              return {
                name: rawName,
                matchedIngredientId,
                grams: {
                  infantil: gInf,
                  primaria1: gP1,
                  primaria2: gP2,
                },
                estimatedPricePerUnit: price,
                unit,
                wastePercent: waste,
                nutritionalGroup,
                productType,
                season,
                allergens,
                isLocal: Boolean(item.isLocal),
                isOrganic: Boolean(item.isOrganic),
              };
            })
        : [];

      if (normalizedIngredients.length === 0) {
        throw new GeminiServiceError(
          'No se pudieron obtener ingredientes válidos para la ficha técnica.',
          'JSON_INVALID: Lista de ingredientes vacía.',
          502
        );
      }

      return {
        name: String(parsed.name ?? cleanDishName).trim() || cleanDishName,
        course,
        mainGroup,
        technique,
        steps:
          String(parsed.steps ?? '').trim() ||
          '1. Higienizar y preparar los ingredientes según protocolo de cocina.\n2. Cocinar hasta alcanzar temperatura de seguridad y servir.',
        appccNotes:
          String(parsed.appccNotes ?? '').trim() ||
          'Temperatura en centro de producto >= 75 °C. Mantenimiento en caliente >= 65 °C.',
        ingredients: normalizedIngredients,
      };
    },
    '/api/recipes/generate-sheet',
    {
      dishName: cleanDishName,
      existingIngredients: catalogList,
    },
    params.signal
  );
}

// ============================================================================
// 4. ANÁLISIS Y GENERACIÓN DE PLANTILLA DE FICHA TÉCNICA (TemplateConfiguratorModal)
// ============================================================================

export interface AnalyzedTemplateResult {
  templateName: string;
  layoutSummary: string;
  detectedSections: string[];
  html: string;
}

export async function analyzeTemplateDocument(params: {
  fileName: string;
  schoolName: string;
  mimeType?: string;
  fileBase64?: string;
  textContent?: string;
}): Promise<AnalyzedTemplateResult> {
  const safeFileName = params.fileName.trim() || 'modelo-ficha-tecnica';
  const lowerName = safeFileName.toLowerCase();
  const cleanedBinary = cleanBase64Payload(params.fileBase64 ?? '');
  const normalizedMime =
    (params.mimeType?.trim().toLowerCase() || cleanedBinary.detectedMimeType || '');

  const hasText = typeof params.textContent === 'string' && params.textContent.trim().length >= 15;
  const hasBinary = cleanedBinary.base64.length >= 20;

  if (!hasText && !hasBinary) {
    throw new GeminiServiceError(
      'Adjunta un documento modelo válido en formato PDF, imagen (JPG/PNG/WebP), Word (.docx/.doc) o HTML.',
      'HTTP 400: No se recibió archivo ni contenido legible para extraer la plantilla.',
      400
    );
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  const isDocx =
    normalizedMime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx');

  if (hasText && !isDocx) {
    parts.push({
      text: `CÓDIGO / TEXTO DEL DOCUMENTO MODELO (${safeFileName}):\n\n${String(params.textContent).slice(0, 50000)}`,
    });
  } else if (isDocx && hasBinary) {
    const extractedDocx = await extractDocxStructureTextFromBase64(cleanedBinary.base64);
    parts.push({
      text: `ESTRUCTURA EXTRAÍDA DEL DOCUMENTO WORD (.docx) "${safeFileName}":\n\n${extractedDocx}`,
    });
  } else if (hasBinary) {
    let safeMime = '';
    if (normalizedMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      safeMime = 'application/pdf';
    } else if (ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
      safeMime = normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime;
    } else if (lowerName.endsWith('.doc')) {
      const bytes = decodeBase64ToBytes(cleanedBinary.base64);
      const decodedText = new TextDecoder('utf-8', { fatal: false })
        .decode(bytes)
        .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, ' ')
        .replace(/\s{3,}/g, '\n')
        .trim();
      if (decodedText.length >= 20) {
        parts.push({
          text: `CONTENIDO EXTRAÍDO DEL DOCUMENTO "${safeFileName}":\n\n${decodedText.slice(0, 45000)}`,
        });
      } else {
        throw new GeminiServiceError(
          'El archivo .doc antiguo en binario no es legible directamente. Guárdalo como .docx o PDF e inténtalo de nuevo.',
          'HTTP 400: Archivo .doc binario heredado sin contenido XML/HTML legible.',
          400
        );
      }
    } else {
      throw new GeminiServiceError(
        'Formato de modelo no soportado. Usa PDF, imagen (JPG/PNG/WebP), Word (.docx) o HTML.',
        `HTTP 400: mimeType no soportado ("${normalizedMime || 'vacío'}") para "${safeFileName}".`,
        400
      );
    }

    if (safeMime) {
      parts.push({
        inlineData: {
          mimeType: safeMime,
          data: cleanedBinary.base64,
        },
      });
    }
  }

  const prompt = [
    'Eres un maquetador experto en documentos técnicos imprimibles (A4) y fichas técnicas de cocina escolar.',
    `Analiza el documento modelo oficial adjunto ("${safeFileName}") del centro "${params.schoolName.trim() || 'CEPlus'}" y replica con máxima fidelidad su diseño visual, estructura de tablas, encabezados, bordes, colores corporativos, bloques y disposición de celdas.`,
    '',
    'REGLAS OBLIGATORIAS PARA LA PLANTILLA HTML/CSS GENERADA:',
    '1. Devuelve un documento HTML completo (`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>...</style></head><body>...</body></html>`) con CSS embebido limpio, compatible con impresión A4 (`@page { size: A4; margin: 12mm; }`) y exportación a Word (usa tablas HTML clásicas para rejillas multi-columna).',
    '2. NO incluyas etiquetas `<script>`, `<iframe>`, `@import`, fuentes externas ni manejadores `on*`.',
    '3. Sustituye todos los datos de ejemplo del documento modelo por estos marcadores dinámicos EXACTOS de CEPlus donde corresponda:',
    '   - {{logo_colegio}} (logotipo del colegio: encuádralo SIEMPRE fijo en la esquina superior izquierda de la cabecera en un recuadro proporcionado de 64x64px sin desbordarse)',
    '   - {{nombre_colegio}} (nombre del colegio)',
    '   - {{codigo_colegio}} (código y localidad del centro)',
    '   - {{comensales_centro}} (número total de comensales/raciones del centro: muéstralo visible en la cabecera)',
    '   - {{fecha_emision}} (fecha de emisión)',
    '   - {{nombre_plato}} (nombre del plato)',
    '   - {{tipo_plato}} (Primero, Segundo o Postre)',
    '   - {{grupo_nutricional}} (grupo nutricional)',
    '   - {{tecnica_culinaria}} (técnica culinaria)',
    '   - {{tabla_ingredientes}} (tabla HTML completa de ingredientes con doble gramaje —1 ración y total del centro— y merma, SIN costes; estiliza `table.ceplus-ing-table` para que encaje con el modelo)',
    '   - {{gramajes}} (peso neto total por ración)',
    '   - {{gramajes_total_centro}} (peso neto total para todos los comensales del centro)',
    '   - {{alergenos}} (alérgenos presentes en el plato)',
    '   - {{elaboracion}} (pasos de elaboración)',
    '   - {{appcc}} (control APPCC y temperaturas críticas)',
    '4. NO incluyas ningún bloque ni columna de costes o precios en la ficha técnica de cocina. Asegúrate de incluir al menos {{logo_colegio}} (siempre arriba a la izquierda), {{nombre_colegio}}, {{comensales_centro}}, {{nombre_plato}}, {{tabla_ingredientes}}, {{alergenos}}, {{elaboracion}} y {{appcc}} respetando el orden, estética y títulos del modelo subido.',
    'Devuelve únicamente JSON válido conforme al esquema.',
  ].join('\n');

  parts.push({ text: prompt });

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      templateName: {
        type: 'STRING',
        description: 'Nombre descriptivo detectado para la plantilla (ej. "Ficha Oficial Junta / Comedor").',
      },
      layoutSummary: {
        type: 'STRING',
        description: 'Resumen en 1-2 frases en español de la estructura y colores replicados del documento.',
      },
      detectedSections: {
        type: 'ARRAY',
        items: { type: 'STRING' },
        description: 'Lista de bloques o secciones detectadas en el modelo.',
      },
      html: {
        type: 'STRING',
        description: 'Documento HTML+CSS completo con los marcadores dinámicos {{...}}.',
      },
    },
    required: ['templateName', 'layoutSummary', 'detectedSections', 'html'],
  };

  return runWithAiStudioPreviewFallback(
    async () => {
      const proxyResult = await callGeminiProxy({
        model: DEFAULT_GEMINI_MODEL,
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: 'LOW' },
        },
      });

      const parsed = parseGeminiJsonResponse<{
        templateName?: string;
        layoutSummary?: string;
        detectedSections?: string[];
        html?: string;
      }>(proxyResult.text);

      const rawHtml = String(parsed.html ?? '').trim();
      if (rawHtml.length < 40) {
        throw new GeminiServiceError(
          'No se pudo generar una plantilla válida a partir del documento adjuntado.',
          'JSON_INVALID: Plantilla HTML insuficiente.',
          502
        );
      }

      const sanitizedHtml = sanitizeTemplateHtml(rawHtml);

      return {
        templateName:
          String(parsed.templateName ?? '').trim() ||
          `Plantilla · ${safeFileName.replace(/\.[^.]+$/, '')}`,
        layoutSummary:
          String(parsed.layoutSummary ?? '').trim() ||
          'Estructura de tabla y estilos replicados desde el documento modelo.',
        detectedSections: Array.isArray(parsed.detectedSections)
          ? parsed.detectedSections
              .map((s) => String(s).trim())
              .filter(Boolean)
              .slice(0, 15)
          : [],
        html: sanitizedHtml,
      };
    },
    '/api/recipes/analyze-template',
    {
      fileName: safeFileName,
      schoolName: params.schoolName,
      ...(params.mimeType ? { mimeType: params.mimeType } : {}),
      ...(hasBinary ? { fileBase64: cleanedBinary.base64 } : {}),
      ...(hasText ? { textContent: params.textContent } : {}),
    }
  );
}

// ============================================================================
// 5. ANÁLISIS MULTIMODAL DE FORMATO BASE DE MENÚ POR COLEGIO
// ============================================================================

export interface AnalyzedMenuBaseTemplateResult {
  templateName: string;
  layoutSummary: string;
  detectedFeatures: string[];
  html: string;
}

export async function analyzeMenuBaseTemplate(params: {
  fileName: string;
  schoolName: string;
  mimeType?: string;
  fileBase64?: string;
  textContent?: string;
}): Promise<AnalyzedMenuBaseTemplateResult> {
  const safeFileName = params.fileName.trim() || 'modelo-menu-colegio';
  const lowerName = safeFileName.toLowerCase();
  const cleanedBinary = cleanBase64Payload(params.fileBase64 ?? '');
  const normalizedMime = (
    params.mimeType?.trim().toLowerCase() ||
    cleanedBinary.detectedMimeType ||
    ''
  );

  const hasText =
    typeof params.textContent === 'string' && params.textContent.trim().length >= 20;
  const hasBinary = cleanedBinary.base64.length >= 20;

  if (!hasText && !hasBinary) {
    throw new GeminiServiceError(
      'Adjunta un archivo PDF, imagen (JPG/PNG/WebP) o HTML con el modelo de menú del colegio.',
      'HTTP 400: Archivo de modelo de menú vacío.',
      400
    );
  }

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (hasText) {
    parts.push({
      text: `CÓDIGO HTML DEL MODELO DE MENÚ ACTUAL DEL COLEGIO ("${safeFileName}"):\n\n${String(params.textContent).slice(0, 50000)}`,
    });
  } else if (hasBinary) {
    let safeMime = '';
    if (normalizedMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      safeMime = 'application/pdf';
    } else if (ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
      safeMime = normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime;
    } else {
      throw new GeminiServiceError(
        'Formato no soportado para el menú base. Usa PDF, imagen (JPG/PNG/WebP) o HTML.',
        `HTTP 400: mimeType no soportado ("${normalizedMime || 'vacío'}").`,
        400
      );
    }

    parts.push({
      inlineData: {
        mimeType: safeMime,
        data: cleanedBinary.base64,
      },
    });
  }

  const prompt = [
    'Eres un maquetador gráfico y especialista en menús escolares imprimibles en formato A4 Horizontal (Landscape).',
    `Analiza el modelo de menú adjunto ("${safeFileName}") del colegio "${params.schoolName.trim() || 'CEPlus'}" y replica con máxima fidelidad su diseño visual en una plantilla HTML/CSS limpia y lista para imprimir.`,
    'Respeta sus colores corporativos, bordes, tipografía limpia (sans-serif de sistema), encabezados, filas de Primero/Segundo/Postre, espacio para el logotipo del colegio, leyenda de alérgenos y notas al pie.',
    '',
    'REGLAS ESTRICTAS E INNEGOCIABLES DE MAQUETACIÓN:',
    '1. UNA SOLA HOJA A4 HORIZONTAL: Configura `@page { size: A4 landscape; margin: 0; }` y diseña el contenedor principal `<div id="ceplus-a4-sheet">` con dimensiones exactas `width: 1123px; height: 794px; overflow: hidden; box-sizing: border-box;` escalando tamaños de fuente y paddings para que TODO el menú quepa SIEMPRE en una sola hoja A4 horizontal sin cortes ni saltos de página.',
    '2. 5 COLUMNAS DE DÍAS EXACTAMENTE IGUALES: La tabla principal de Lunes a Viernes DEBE usar `table-layout: fixed; width: 100%;` con `<colgroup>` asignando exactamente el mismo ancho a las 5 columnas de días (por ejemplo `width: 20%` cada una, o si lleva columna izquierda de etiquetas de 10%, exactamente `width: 18%` cada una de Lunes a Viernes).',
    '3. SEGURIDAD: NO incluyas `<script>`, `<iframe>`, `@import`, fuentes remotas externas ni manejadores `on*`.',
    '4. MARCADORES DINÁMICOS OBLIGATORIOS (reemplaza el texto de ejemplo del modelo por estos tokens EXACTOS):',
    '   - Cabecera limpia (NO incluyas código del centro ni ciudad/localidad): `{{logo_colegio}}`, `{{nombre_colegio}}`, `{{ilustracion_alimentos}}`, `{{leyenda_alergenos_visual}}`, `{{mini_calendario}}` (y opcionalmente `{{rango_fechas_corto}}` o `{{rango_fechas}}`).',
    '   - Fechas de cada columna: `{{lunes_fecha}}`, `{{martes_fecha}}`, `{{miercoles_fecha}}`, `{{jueves_fecha}}`, `{{viernes_fecha}}`',
    '   - Clases dinámicas de cada columna (para resaltar automáticamente días festivos): pon `class="{{lunes_clase}}"` (y martes/miercoles/jueves/viernes) en el `<td>` de cada día.',
    '   - Platos y alérgenos: puedes usar `{{filas_menu_semanal}}` (tabla moderna de Primero/Segundo/Postre con iconos de alérgenos SVG y festivos combinados), `{{lunes_contenido}}`..`{{viernes_contenido}}` O filas separadas `{{lunes_primero}}`..`{{viernes_primero}}`, `{{lunes_segundo}}`..`{{viernes_segundo}}`, `{{lunes_postre}}`..`{{viernes_postre}}`.',
    '   - Pie de página limpio: únicamente `{{notas_pie}}` (la leyenda visual de alérgenos va en la cabecera con `{{leyenda_alergenos_visual}}`).',
    '5. SOPORTE PARA FESTIVOS: Incluye estilos CSS para `.ceplus-holiday-cell` (fondo suave diferenciado `#fffbeb` o tono coherente con el diseño) para que cuando un día sea FESTIVO / NO LECTIVO destaque visualmente.',
    'Devuelve únicamente JSON válido conforme al esquema.',
  ].join('\n');

  parts.push({ text: prompt });

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      templateName: {
        type: 'STRING',
        description: 'Nombre descriptivo detectado para el formato de menú del colegio.',
      },
      layoutSummary: {
        type: 'STRING',
        description: 'Resumen breve en español de la paleta, estructura y secciones replicadas.',
      },
      detectedFeatures: {
        type: 'ARRAY',
        items: { type: 'STRING' },
        description: 'Elementos replicados (encabezado, paleta, leyenda alérgenos, notas, etc.).',
      },
      html: {
        type: 'STRING',
        description:
          'Documento HTML+CSS completo A4 horizontal con 5 columnas iguales y marcadores {{...}}.',
      },
    },
    required: ['templateName', 'layoutSummary', 'detectedFeatures', 'html'],
  };

  const proxyResult = await callGeminiProxy({
    model: DEFAULT_GEMINI_MODEL,
    contents: { parts },
    config: {
      responseMimeType: 'application/json',
      responseSchema,
      thinkingConfig: { thinkingLevel: 'LOW' },
    },
  });

  const parsed = parseGeminiJsonResponse<{
    templateName?: string;
    layoutSummary?: string;
    detectedFeatures?: string[];
    html?: string;
  }>(proxyResult.text);

  const rawHtml = String(parsed.html ?? '').trim();
  if (rawHtml.length < 40) {
    throw new GeminiServiceError(
      'La IA devolvió una plantilla de menú vacía o incompleta. Inténtalo de nuevo.',
      'JSON_INVALID: Plantilla HTML de menú insuficiente.',
      502
    );
  }

  return {
    templateName:
      String(parsed.templateName ?? '').trim() ||
      `Formato menú · ${safeFileName.replace(/\.[^.]+$/, '')}`,
    layoutSummary:
      String(parsed.layoutSummary ?? '').trim() ||
      'Diseño de menú escolar replicado en hoja A4 horizontal con 5 columnas iguales.',
    detectedFeatures: Array.isArray(parsed.detectedFeatures)
      ? parsed.detectedFeatures
          .map((item) => String(item).trim())
          .filter(Boolean)
          .slice(0, 12)
      : [],
    html: sanitizeMenuTemplateHtml(rawHtml),
  };
}

/**
 * Genera con IA una ilustración vectorial SVG limpia, alegre y colorida de alimentos saludables
 * adaptada a la estación elegida para la cabecera del menú escolar exportable (PDF y JPG).
 */
export async function generateSeasonalMenuIllustration(params: {
  season: MenuSeason;
  schoolName: string;
  dishesSample?: string[];
}): Promise<{ title: string; svgMarkup: string }> {
  const seasonLabel = MENU_SEASON_LABELS[params.season] ?? 'Temporada';
  const dishesList = (params.dishesSample ?? [])
    .map((d) => d.trim())
    .filter(Boolean)
    .slice(0, 6);

  const seasonalHints: Record<MenuSeason, string> = {
    primavera:
      'fresas rojas, guisantes verdes, zanahorias tiernas, pescado azul alegre, cuenco de ensalada y cubiertos de colores vivos',
    verano:
      'rodaja de sandía roja y verde, melocotón, tomate fresco, pescado mediterráneo azul, ensalada fresca y cubiertos alegres',
    otono:
      'calabaza naranja simpática, manzana roja brillante, cuenco humeante de lentejas/legumbres, brócoli verde, pescado y cubiertos',
    invierno:
      'mandarina/naranja vitaminada, brócoli y zanahoria, plato caliente de cuchara con legumbres, pescado al horno y cubiertos alegres',
  };

  const prompt = [
    'Eres un ilustrador infantil y diseñador vectorial SVG especialista en alimentación saludable para comedores escolares.',
    `Crea una ilustración panorámica SVG limpia, alegre, colorida y de estilo animado plano (flat vector friendly) para la cabecera del menú escolar de "${params.schoolName.trim() || 'Colegio'}" en temporada de ${seasonLabel}.`,
    `Elementos principales obligatorios a dibujar de forma equilibrada de izquierda a derecha: ${seasonalHints[params.season]}.`,
    dishesList.length > 0
      ? `Platos reales de esta semana para inspirar los alimentos (sin escribir texto dentro del SVG): ${dishesList.join(', ')}.`
      : '',
    '',
    'REGLAS ESTRICTAS DEL SVG:',
    '1. Usa exactamente `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 84" width="330" height="84" role="img" aria-label="...">`.',
    '2. Fondo transparente o una cápsula muy suave pastel (`rx="16"`) que armonice sobre cabecera clara; NUNCA pongas texto (`<text>`) dentro del SVG.',
    '3. Dibuja 5-6 figuras bien espaciadas y reconocibles (frutas, verduras, legumbres, pescado, cubiertos) usando formas geométricas limpias (`<path>`, `<circle>`, `<ellipse>`, `<rect>`, `<polygon>`), colores alegres saturados pero armónicos (esmeralda, coral, naranja, amarillo cálido, azul mediterráneo) y pequeños brillos/caritas simpáticas sutiles.',
    '4. NO uses `<script>`, `<foreignObject>`, `<image>`, `<style>`, enlaces externos ni filtros complejos incompatibles con html2canvas.',
    '5. Devuelve únicamente JSON válido conforme al esquema.',
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      title: {
        type: 'STRING',
        description: 'Título breve en español describiendo la escena ilustrada (máx. 60 caracteres).',
      },
      svgMarkup: {
        type: 'STRING',
        description: 'Código SVG completo comenzando en <svg ... viewBox="0 0 330 84" ...> y terminando en </svg>.',
      },
    },
    required: ['title', 'svgMarkup'],
  };

  const proxyResult = await callGeminiProxy({
    model: DEFAULT_GEMINI_MODEL,
    contents: {
      parts: [{ text: prompt }],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema,
      thinkingConfig: { thinkingLevel: 'LOW' },
    },
  });

  const parsed = parseGeminiJsonResponse<{
    title?: string;
    svgMarkup?: string;
  }>(proxyResult.text);

  const sanitized = sanitizeAiFoodBannerSvg(String(parsed.svgMarkup ?? ''));
  if (!sanitized) {
    throw new GeminiServiceError(
      'La IA no devolvió una ilustración SVG válida. Puedes volver a intentarlo o usar las ilustraciones de temporada integradas.',
      'SVG_INVALID: La respuesta de IA no contenía un bloque <svg> seguro y renderizable.',
      502
    );
  }

  return {
    title:
      String(parsed.title ?? '').trim() ||
      `Ilustración saludable de ${seasonLabel.toLowerCase()}`,
    svgMarkup: sanitized,
  };
}

// ============================================================================
// 6. EXTRACCIÓN DE MENÚ INICIAL AL CREAR / EDITAR UN COLEGIO (FECHAS + PLATOS)
// ============================================================================

export async function extractSchoolMenuFromDocument(params: {
  fileName: string;
  schoolName?: string;
  mimeType?: string;
  fileBase64?: string;
  textContent?: string;
  referenceYear?: number;
  signal?: AbortSignal;
}): Promise<ExtractedInitialMenuDocument> {
  const safeFileName = params.fileName.trim() || 'menu-inicial';
  const lowerName = safeFileName.toLowerCase();
  const cleanedBinary = cleanBase64Payload(params.fileBase64 ?? '');
  const normalizedMime = (
    params.mimeType?.trim().toLowerCase() ||
    cleanedBinary.detectedMimeType ||
    ''
  );

  const hasText =
    typeof params.textContent === 'string' && params.textContent.trim().length >= 10;
  const hasBinary = cleanedBinary.base64.length >= 20;

  if (!hasText && !hasBinary) {
    throw new GeminiServiceError(
      'Adjunta un archivo de menú válido en formato PDF, imagen (JPG/PNG/WebP), Word (.docx), HTML, CSV o texto.',
      'HTTP 400: Archivo de menú inicial vacío.',
      400
    );
  }

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  const isDocx =
    normalizedMime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx');

  if (hasText && !isDocx) {
    parts.push({
      text: `CONTENIDO DEL DOCUMENTO DE MENÚ ("${safeFileName}"):\n\n${String(params.textContent).slice(0, 50000)}`,
    });
  } else if (isDocx && hasBinary) {
    const extractedDocx = await extractDocxStructureTextFromBase64(cleanedBinary.base64);
    parts.push({
      text: `CONTENIDO EXTRAÍDO DEL DOCUMENTO WORD ("${safeFileName}"):\n\n${extractedDocx}`,
    });
  } else if (hasBinary) {
    let safeMime = '';
    if (normalizedMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      safeMime = 'application/pdf';
    } else if (ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
      safeMime = normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime;
    } else if (lowerName.endsWith('.doc')) {
      const bytes = decodeBase64ToBytes(cleanedBinary.base64);
      const decodedText = new TextDecoder('utf-8', { fatal: false })
        .decode(bytes)
        .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, ' ')
        .replace(/\s{3,}/g, '\n')
        .trim();
      if (decodedText.length >= 15) {
        parts.push({
          text: `CONTENIDO EXTRAÍDO DEL DOCUMENTO ("${safeFileName}"):\n\n${decodedText.slice(0, 45000)}`,
        });
      } else {
        throw new GeminiServiceError(
          'El archivo .doc binario antiguo no se puede leer directamente. Guárdalo en PDF o .docx e inténtalo de nuevo.',
          'HTTP 400: Archivo .doc binario sin texto legible.',
          400
        );
      }
    } else {
      throw new GeminiServiceError(
        'Formato de archivo no soportado. Usa PDF, imagen (JPG/PNG/WebP), Word (.docx), HTML, CSV o texto.',
        `HTTP 400: mimeType no soportado ("${normalizedMime || 'vacío'}").`,
        400
      );
    }

    if (safeMime) {
      parts.push({
        inlineData: {
          mimeType: safeMime,
          data: cleanedBinary.base64,
        },
      });
    }
  }

  const refYear = params.referenceYear ?? new Date().getFullYear();

  const prompt = [
    'Eres un especialista en digitalización de menús de comedores escolares en España.',
    `Analiza el documento adjunto ("${safeFileName}") para el centro "${params.schoolName?.trim() || 'Colegio'}" y extrae TODOS los días del menú con sus platos de Primero, Segundo, Guarnición (si existe) y Postre.`,
    '',
    'REGLAS ESTRICTAS DE EXTRACCIÓN:',
    `1. FECHAS: Si el documento indica fechas concretas (pasadas o futuras, ej. "Lunes 9 de noviembre", "14/10/2026", calendario mensual de un mes concreto), pon "hasExplicitDates": true y devuelve cada día con su fecha exacta "date" en formato ISO YYYY-MM-DD (si el documento indica mes y día pero omite el año, usa ${refYear}).`,
    '2. SIN FECHAS: Si el documento NO contiene fechas de calendario (por ejemplo, solo indica "Lunes, Martes, Miércoles, Jueves, Viernes" o "Semana 1 / Día 1..."), pon "hasExplicitDates": false y deja "date" vacío "".',
    '3. DÍA DE LA SEMANA: Cuando aparezca el día de la semana, rellena "dayOfWeek" con exactamente uno de: "lunes", "martes", "miercoles", "jueves", "viernes". Si hay varias semanas sin fechas, usa "weekIndex" (0, 1, 2, ...).',
    '4. PLATOS Y GUARNICIONES: Limpia viñetas y alérgenos entre paréntesis para obtener nombres limpios en español en "primero", "segundo", "guarnicion" y "postre". SEPARA SIEMPRE la guarnición del segundo plato en el campo "guarnicion" (por ejemplo, si pone "Pollo al horno con ensalada variada" o "Abadejo a la plancha con papas arrugadas", pon "segundo": "Pollo al horno" y "guarnicion": "Ensalada variada"; o "segundo": "Abadejo a la plancha" y "guarnicion": "Papas arrugadas"). Si un día no tiene guarnición aparte, deja "guarnicion" vacío "".',
    '5. FESTIVOS: Si un día está marcado como festivo o no lectivo en el documento, pon "isHoliday": true y "holidayReason" con el motivo.',
    'Devuelve únicamente JSON válido conforme al esquema.',
  ].join('\n');

  parts.push({ text: prompt });

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      summary: {
        type: 'STRING',
        description:
          'Resumen corto en español del menú detectado (ej. "Menú escolar de noviembre (4 semanas)" o "Menú semanal de 5 días").',
      },
      hasExplicitDates: {
        type: 'BOOLEAN',
        description:
          'true solo si el documento contiene fechas concretas de calendario; false si no indica fechas.',
      },
      days: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            date: {
              type: 'STRING',
              description: 'Fecha exacta YYYY-MM-DD si aparece en el documento; vacío "" si no hay fechas.',
            },
            dayOfWeek: {
              type: 'STRING',
              description: 'lunes, martes, miercoles, jueves o viernes',
            },
            weekIndex: {
              type: 'INTEGER',
              description: 'Índice de semana (0, 1, 2...) para menús multi-semana sin fechas.',
            },
            primero: { type: 'STRING' },
            segundo: { type: 'STRING' },
            guarnicion: {
              type: 'STRING',
              description:
                'Guarnición independiente del segundo plato (ensalada, papas arrugadas, verduras salteadas, etc.) o vacío "" si no aplica.',
            },
            postre: { type: 'STRING' },
            isHoliday: { type: 'BOOLEAN' },
            holidayReason: { type: 'STRING' },
          },
        },
      },
    },
    required: ['summary', 'hasExplicitDates', 'days'],
  };

  const proxyResult = await callGeminiProxy({
    model: DEFAULT_GEMINI_MODEL,
    contents: { parts },
    config: {
      responseMimeType: 'application/json',
      responseSchema,
      thinkingConfig: { thinkingLevel: 'LOW' },
    },
    signal: params.signal,
  });

  const parsed = parseGeminiJsonResponse<{
    summary?: string;
    hasExplicitDates?: boolean;
    days?: Array<{
      date?: unknown;
      dayOfWeek?: unknown;
      weekIndex?: unknown;
      primero?: unknown;
      segundo?: unknown;
      guarnicion?: unknown;
      postre?: unknown;
      isHoliday?: unknown;
      holidayReason?: unknown;
    }>;
  }>(proxyResult.text);

  const rawDays = Array.isArray(parsed.days) ? parsed.days : [];
  const normalizedDays: ExtractedMenuDay[] = rawDays
    .map((item): ExtractedMenuDay | null => {
      if (!item || typeof item !== 'object') return null;
      const isHoliday = Boolean(item.isHoliday);
      const primero = String(item.primero ?? '').trim() || undefined;
      let segundo = String(item.segundo ?? '').trim() || undefined;
      let guarnicion = String(item.guarnicion ?? '').trim() || undefined;
      const postre = String(item.postre ?? '').trim() || undefined;

      if (segundo && !guarnicion) {
        const split = splitMainAndSideDish(segundo);
        if (split.sideDish) {
          segundo = split.mainDish;
          guarnicion = split.sideDish;
        }
      }

      if (!isHoliday && !primero && !segundo && !guarnicion && !postre) return null;

      const rawDate = String(item.date ?? '').trim();
      const validDate = isValidIsoDateKey(rawDate) ? rawDate : undefined;
      const dayOfWeek = normalizeDayOfWeekLabel(item.dayOfWeek);
      const weekIndex =
        typeof item.weekIndex === 'number' && Number.isFinite(item.weekIndex)
          ? Math.max(0, Math.floor(item.weekIndex))
          : undefined;

      return {
        ...(validDate ? { date: validDate } : {}),
        ...(dayOfWeek ? { dayOfWeek } : {}),
        ...(weekIndex !== undefined ? { weekIndex } : {}),
        ...(primero ? { primero } : {}),
        ...(segundo ? { segundo } : {}),
        ...(guarnicion ? { guarnicion } : {}),
        ...(postre ? { postre } : {}),
        ...(isHoliday
          ? {
              isHoliday: true,
              holidayReason: String(item.holidayReason ?? '').trim() || 'Festivo',
            }
          : {}),
      };
    })
    .filter((d): d is ExtractedMenuDay => d !== null);

  if (normalizedDays.length === 0) {
    throw new GeminiServiceError(
      'No se detectaron días ni platos en el archivo adjunto. Comprueba que el menú sea legible e inténtalo de nuevo.',
      'JSON_INVALID: Lista de días vacía en el menú inicial.',
      502
    );
  }

  const anyValidDate = normalizedDays.some((d) => Boolean(d.date));

  return {
    fileName: safeFileName,
    summary:
      String(parsed.summary ?? '').trim() ||
      `Menú inicial detectado (${normalizedDays.length} ${normalizedDays.length === 1 ? 'día' : 'días'})`,
    hasExplicitDates: Boolean(parsed.hasExplicitDates) && anyValidDate,
    days: normalizedDays,
  };
}
