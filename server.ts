import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import {
  cleanBase64Payload,
  formatGeminiTechnicalError,
  parseGeminiJsonResponse,
} from './src/utils/geminiJsonUtils';
import { sanitizeTemplateHtml } from './src/utils/technicalSheetTemplate';
import { createAdminAuthController } from './src/server/adminAuth';
import geminiHandler from './api/gemini.js';
import sendEmailHandler from './api/send-email.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeUnit(raw: unknown): 'kg' | 'L' | 'ud' {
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

const MAX_DOCX_XML_UNCOMPRESSED_BYTES = 512 * 1024;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Extrae de forma segura el contenido estructurado (párrafos y tablas) de word/document.xml
 * dentro de un archivo .docx (ZIP) usando únicamente node:zlib, limitando el tamaño descomprimido.
 */
function extractDocxStructureText(zipBuffer: Buffer): string {
  // Buscar End of Central Directory (EOCD: 0x06054b50) desde el final
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  let xmlText = '';

  const readEntryPayload = (
    localHeaderOffset: number,
    compressionMethod: number,
    compressedSize: number,
    uncompressedSize: number
  ): string | null => {
    if (localHeaderOffset < 0 || localHeaderOffset + 30 > zipBuffer.length) return null;
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;
    if (uncompressedSize > MAX_DOCX_XML_UNCOMPRESSED_BYTES) {
      throw new Error('El XML interno del archivo .docx supera el límite seguro de 512 KB.');
    }
    const nameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const extraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) return null;
    const slice = zipBuffer.subarray(dataStart, dataEnd);
    if (compressionMethod === 0) {
      return slice.toString('utf8');
    }
    if (compressionMethod === 8) {
      const inflated = zlib.inflateRawSync(slice, {
        maxOutputLength: MAX_DOCX_XML_UNCOMPRESSED_BYTES,
      });
      return inflated.toString('utf8');
    }
    return null;
  };

  if (eocdOffset !== -1) {
    const centralDirSize = zipBuffer.readUInt32LE(eocdOffset + 12);
    const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
    let cursor = centralDirOffset;
    const limit = Math.min(zipBuffer.length, centralDirOffset + centralDirSize);

    while (cursor + 46 <= limit) {
      if (zipBuffer.readUInt32LE(cursor) !== 0x02014b50) break;
      const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
      const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
      const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
      const nameLen = zipBuffer.readUInt16LE(cursor + 28);
      const extraLen = zipBuffer.readUInt16LE(cursor + 30);
      const commentLen = zipBuffer.readUInt16LE(cursor + 32);
      const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);
      const entryName = zipBuffer
        .subarray(cursor + 46, cursor + 46 + nameLen)
        .toString('utf8');

      if (entryName === 'word/document.xml') {
        const extracted = readEntryPayload(
          localHeaderOffset,
          compressionMethod,
          compressedSize,
          uncompressedSize
        );
        if (extracted) {
          xmlText = extracted;
          break;
        }
      }
      cursor += 46 + nameLen + extraLen + commentLen;
    }
  }

  if (!xmlText) {
    throw new Error('No se encontró word/document.xml en el archivo Word (.docx) subido.');
  }

  // Convertir tablas y párrafos de WordprocessingML a un esquema legible con filas/celdas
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

function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toUpperCase();
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QUOTA') ||
    msg.includes('TOO MANY REQUESTS')
  );
}

function isTransientGeminiError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toUpperCase();
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('504') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('HIGH DEMAND') ||
    msg.includes('OVERLOADED') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('INTERNAL') ||
    msg.includes('ECONNRESET') ||
    msg.includes('FETCH FAILED')
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateStructuredJsonWithFallback(params: {
  ai: GoogleGenAI;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  responseSchema: Schema;
}): Promise<{ rawText: string; modelUsed: string }> {
  const attempts: Array<{
    model: string;
    thinkingLevel?: ThinkingLevel;
    waitBeforeMs?: number;
  }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, waitBeforeMs: 1200 },
    { model: 'gemini-3.1-flash-lite', waitBeforeMs: 300 },
  ];

  let lastError: unknown;
  let lastModel = attempts[0].model;
  const quotaExhaustedModels = new Set<string>();

  for (const attempt of attempts) {
    if (quotaExhaustedModels.has(attempt.model)) {
      continue;
    }
    if (attempt.waitBeforeMs) {
      await delay(attempt.waitBeforeMs);
    }
    lastModel = attempt.model;
    try {
      const response = await params.ai.models.generateContent({
        model: attempt.model,
        contents: { parts: params.parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
          ...(attempt.thinkingLevel
            ? { thinkingConfig: { thinkingLevel: attempt.thinkingLevel } }
            : {}),
        },
      });
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error(`JSON_EMPTY: El modelo ${attempt.model} devolvió una respuesta vacía.`);
      }
      return { rawText, modelUsed: attempt.model };
    } catch (err) {
      lastError = err;
      if (isQuotaOrRateLimitError(err)) {
        quotaExhaustedModels.add(attempt.model);
        continue;
      }
      if (!isTransientGeminiError(err)) {
        const wrapped = err instanceof Error ? err : new Error(String(err));
        (wrapped as Error & { geminiModel?: string }).geminiModel = lastModel;
        throw wrapped;
      }
    }
  }

  const finalErr =
    lastError instanceof Error
      ? lastError
      : new Error(String(lastError ?? 'Error transitorio en Gemini API'));
  (finalErr as Error & { geminiModel?: string }).geminiModel = lastModel;
  throw finalErr;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '30mb' }));

  // Capturar errores de tamaño o JSON mal formado de express.json en formato JSON limpio
  app.use(
    (
      err: Error & { status?: number; type?: string },
      _req: Request,
      res: Response,
      next: (e?: unknown) => void
    ) => {
      if (err && (err.type === 'entity.too.large' || err.status === 413)) {
        res.status(413).json({
          error:
            'El archivo enviado supera el límite máximo permitido por el servidor (máx. 15 MB aprox.). Comprime el PDF o reduce su resolución.',
          technicalDetail: `HTTP 413 PayloadTooLargeError: ${err.message}`,
        });
        return;
      }
      if (err instanceof SyntaxError && 'body' in err) {
        res.status(400).json({
          error: 'La petición enviada al servidor no contiene un JSON válido.',
          technicalDetail: `HTTP 400 SyntaxError: ${err.message}`,
        });
        return;
      }
      next(err);
    }
  );

  // Endpoint serverless unificado compatible con Vercel (/api/gemini.js)
  app.all('/api/gemini', (req: Request, res: Response) => {
    void geminiHandler(req, res);
  });

  // Endpoint serverless de correo compatible con Vercel (/api/send-email.js)
  app.all('/api/send-email', (req: Request, res: Response) => {
    void sendEmailHandler(req, res);
  });

  // Endpoints de autenticación segura en servidor para cuenta base de Superadministrador
  const adminAuth = createAdminAuthController();

  app.get('/api/admin-auth/status', (req: Request, res: Response) => {
    const token = req.header('authorization');
    const activeUser = adminAuth.verifyToken(token);
    res.json({
      configuredEmail: adminAuth.getConfiguredEmail(),
      needsInitialSetup: adminAuth.needsInitialSetup(),
      authenticated: Boolean(activeUser),
    });
  });

  app.post('/api/admin-auth/claim', (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    const result = adminAuth.claimInitialPassword(
      typeof email === 'string' ? email : '',
      typeof password === 'string' ? password : ''
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      token: result.token,
      user: result.user,
    });
  });

  app.post('/api/admin-auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    const result = adminAuth.login(
      typeof email === 'string' ? email : '',
      typeof password === 'string' ? password : ''
    );
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        needsInitialSetup: Boolean(result.needsInitialSetup),
      });
      return;
    }
    res.json({
      token: result.token,
      user: result.user,
    });
  });

  app.get('/api/admin-auth/verify', (req: Request, res: Response) => {
    const user = adminAuth.verifyToken(req.header('authorization'));
    if (!user) {
      res.status(401).json({ error: 'Sesión de superadministrador no válida o caducada.' });
      return;
    }
    res.json({ user });
  });

  app.post('/api/admin-auth/logout', (req: Request, res: Response) => {
    adminAuth.logout(req.header('authorization'));
    res.json({ ok: true });
  });

  // Endpoint multimodal Gemini para digitalización de albaranes de entrega
  app.post('/api/delivery-notes/analyze', async (req: Request, res: Response) => {
    let modelUsed = 'gemini-4-hydrogen';
    try {
      const { imageBase64, mimeType } = req.body ?? {};
      const cleaned = cleanBase64Payload(typeof imageBase64 === 'string' ? imageBase64 : '');

      if (cleaned.base64.length < 20) {
        res.status(400).json({
          error: 'No se ha recibido una imagen válida del albarán para analizar.',
          technicalDetail: 'HTTP 400: imageBase64 vacío o incompleto tras limpiar el prefijo Base64.',
        });
        return;
      }

      const rawMime =
        (typeof mimeType === 'string' && mimeType.trim().toLowerCase()) ||
        cleaned.detectedMimeType ||
        'image/jpeg';
      const normalizedMime = ALLOWED_IMAGE_MIME_TYPES.has(rawMime)
        ? rawMime === 'image/jpg'
          ? 'image/jpeg'
          : rawMime
        : 'image/jpeg';

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'La clave GEMINI_API_KEY no está configurada en el entorno del servidor. Configúrala en el panel Settings > Secrets para digitalizar albaranes con IA.',
          technicalDetail: 'HTTP 503: Variable de entorno GEMINI_API_KEY ausente o sin configurar.',
        });
        return;
      }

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

      const generation = await generateStructuredJsonWithFallback({
        ai,
        parts: [
          {
            inlineData: {
              mimeType: normalizedMime,
              data: cleaned.base64,
            },
          },
          { text: prompt },
        ],
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            supplierName: {
              type: Type.STRING,
              description: 'Nombre del proveedor o distribuidor que emite el albarán.',
            },
            documentDate: {
              type: Type.STRING,
              description: 'Fecha del albarán en formato YYYY-MM-DD si está visible.',
            },
            documentNumber: {
              type: Type.STRING,
              description: 'Número de documento o referencia del albarán.',
            },
            notes: {
              type: Type.STRING,
              description: 'Observaciones relevantes o incidencias detectadas en el albarán.',
            },
            items: {
              type: Type.ARRAY,
              description: 'Listado de artículos detectados en el albarán.',
              items: {
                type: Type.OBJECT,
                properties: {
                  productName: {
                    type: Type.STRING,
                    description: 'Nombre del producto o ingrediente.',
                  },
                  quantity: {
                    type: Type.NUMBER,
                    description: 'Cantidad entregada.',
                  },
                  unit: {
                    type: Type.STRING,
                    description: 'Unidad de medida: kg, L o ud.',
                  },
                  unitPrice: {
                    type: Type.NUMBER,
                    description: 'Precio unitario en euros (€).',
                  },
                  totalAmount: {
                    type: Type.NUMBER,
                    description: 'Importe total de la línea en euros (€).',
                  },
                },
                required: ['productName', 'quantity', 'unit', 'unitPrice', 'totalAmount'],
              },
            },
          },
          required: ['supplierName', 'documentDate', 'documentNumber', 'items'],
        },
      });
      modelUsed = generation.modelUsed;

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
          totalAmount?: number;
        }>;
      }>(generation.rawText);

      const normalizedItems = Array.isArray(parsed.items)
        ? parsed.items
            .filter((it) => it && String(it.productName ?? '').trim().length > 0)
            .map((it, idx) => {
              const quantity = toSafeNumber(it.quantity);
              let unitPrice = toSafeNumber(it.unitPrice);
              let totalAmount = toSafeNumber(it.totalAmount);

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
                totalAmount: Number(totalAmount.toFixed(2)),
              };
            })
        : [];

      res.json({
        supplierName: String(parsed.supplierName ?? '').trim(),
        documentDate: String(parsed.documentDate ?? '').trim(),
        documentNumber: String(parsed.documentNumber ?? '').trim(),
        notes: String(parsed.notes ?? '').trim(),
        items: normalizedItems,
      });
    } catch (err: unknown) {
      const errModel = (err as { geminiModel?: string } | null)?.geminiModel ?? modelUsed;
      const formatted = formatGeminiTechnicalError(err, {
        contextLabel: 'el análisis del albarán',
        model: errModel,
      });
      console.warn('Aviso al analizar albarán con Gemini:', formatted.technicalDetail);
      res.status(formatted.httpStatus).json({
        error: formatted.userMessage,
        technicalDetail: formatted.technicalDetail,
      });
    }
  });

  // Endpoint multimodal Gemini para análisis documental de normativas, pliegos y programas (PDF, imagen o texto)
  app.post('/api/rules/analyze-document', async (req: Request, res: Response) => {
    let modelUsed = 'gemini-4-hydrogen';
    try {
      const { fileName, mimeType, fileBase64, textContent } = req.body ?? {};
      const safeFileName = typeof fileName === 'string' && fileName.trim() ? fileName.trim() : 'documento-normativo';
      const cleanedBinary = cleanBase64Payload(typeof fileBase64 === 'string' ? fileBase64 : '');
      const normalizedMime =
        (typeof mimeType === 'string' && mimeType.trim().toLowerCase()) ||
        cleanedBinary.detectedMimeType ||
        '';

      const hasText = typeof textContent === 'string' && textContent.trim().length >= 15;
      const hasBinary = cleanedBinary.base64.length >= 20;

      if (!hasText && !hasBinary) {
        res.status(400).json({
          error: 'Adjunta un documento PDF, imagen (JPG/PNG) o archivo de texto con contenido normativo válido.',
          technicalDetail: 'HTTP 400: No se recibió texto legible ni contenido Base64 válido.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'La clave GEMINI_API_KEY no está configurada en el entorno del servidor. Configúrala en Settings > Secrets para analizar documentos normativos con IA.',
          technicalDetail: 'HTTP 503: Variable de entorno GEMINI_API_KEY ausente o sin configurar.',
        });
        return;
      }

      const VALID_GROUPS = new Set([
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
      const VALID_TECHNIQUES = new Set(['Horno', 'Plancha', 'Guiso', 'Fritura', 'Crudo']);
      const VALID_KINDS = new Set([
        'group_frequency',
        'fish_frequency',
        'technique_frequency',
        'dessert_group_frequency',
        'no_consecutive_group',
        'max_average_cost',
        'sourcing_percentage',
        'hygiene_guideline',
      ]);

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

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (hasText) {
        parts.push({
          text: `CONTENIDO DEL DOCUMENTO (${safeFileName}):\n\n${String(textContent).slice(0, 60000)}`,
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
          res.status(400).json({
            error: 'Formato de archivo no soportado. Usa PDF, JPG, PNG, WebP o texto (.txt).',
            technicalDetail: `HTTP 400: mimeType no soportado ("${normalizedMime || 'vacío'}").`,
          });
          return;
        }
        parts.push({
          inlineData: {
            mimeType: safeMime,
            data: cleanedBinary.base64,
          },
        });
      }

      parts.push({ text: prompt });

      const generation = await generateStructuredJsonWithFallback({
        ai,
        parts,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            programName: {
              type: Type.STRING,
              description: 'Nombre del programa, normativa o pliego detectado.',
            },
            summary: {
              type: Type.STRING,
              description: 'Resumen breve en español del alcance del documento.',
            },
            rules: {
              type: Type.ARRAY,
              description: 'Reglas normativas extraídas del documento.',
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  description: { type: Type.STRING },
                  period: { type: Type.STRING, description: '"semanal" o "mensual"' },
                  kind: {
                    type: Type.STRING,
                    description:
                      'Uno de: group_frequency, fish_frequency, technique_frequency, dessert_group_frequency, no_consecutive_group, max_average_cost, sourcing_percentage, hygiene_guideline',
                  },
                  targetGroups: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  minSubGroupCount: { type: Type.NUMBER },
                  targetTechnique: { type: Type.STRING },
                  min: { type: Type.NUMBER },
                  max: { type: Type.NUMBER },
                  maxCostEuro: { type: Type.NUMBER },
                  sourcingMetric: {
                    type: Type.STRING,
                    description: '"local" para producto local/proximidad Km 0 o "organic" para ecológico',
                  },
                  minPercent: { type: Type.NUMBER },
                  guidelineNotes: { type: Type.STRING },
                },
                required: ['name', 'description', 'period', 'kind'],
              },
            },
            hygieneGuidelines: {
              type: Type.ARRAY,
              description: 'Directrices higiénico-sanitarias, APPCC o técnicas destacadas.',
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  category: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
                required: ['title', 'category', 'detail'],
              },
            },
          },
          required: ['programName', 'summary', 'rules', 'hygieneGuidelines'],
        },
      });
      modelUsed = generation.modelUsed;

      const parsed = parseGeminiJsonResponse<{
        programName?: string;
        summary?: string;
        rules?: Array<Record<string, unknown>>;
        hygieneGuidelines?: Array<Record<string, unknown>>;
      }>(generation.rawText);

      const toOptionalInt = (val: unknown): number | undefined => {
        if (val === null || val === undefined || val === '') return undefined;
        const n = typeof val === 'number' ? val : Number(String(val).replace(',', '.'));
        return Number.isFinite(n) ? Math.max(0, Math.round(n)) : undefined;
      };
      const toOptionalFloat = (val: unknown): number | undefined => {
        if (val === null || val === undefined || val === '') return undefined;
        const n = typeof val === 'number' ? val : Number(String(val).replace(',', '.'));
        return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : undefined;
      };

      const normalizedRules = Array.isArray(parsed.rules)
        ? parsed.rules
            .filter((r) => r && String(r.name ?? '').trim().length > 0)
            .map((r, idx) => {
              const rawKind = String(r.kind ?? '').trim();
              const kind = VALID_KINDS.has(rawKind) ? rawKind : 'hygiene_guideline';
              const period = String(r.period ?? '').toLowerCase() === 'mensual' ? 'mensual' : 'semanal';

              const rawGroups = Array.isArray(r.targetGroups)
                ? r.targetGroups
                    .map((g) => String(g).trim())
                    .filter((g) => VALID_GROUPS.has(g))
                : [];

              const rawTech = String(r.targetTechnique ?? '').trim();
              const targetTechnique = VALID_TECHNIQUES.has(rawTech) ? rawTech : undefined;

              const rawMetric = String(r.sourcingMetric ?? '').trim().toLowerCase();
              const sourcingMetric =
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
                description: String(r.description ?? '').trim() || 'Regla extraída de normativa documental.',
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

      const normalizedGuidelines = Array.isArray(parsed.hygieneGuidelines)
        ? parsed.hygieneGuidelines
            .filter((g) => g && String(g.title ?? '').trim().length > 0)
            .map((g) => ({
              title: String(g.title ?? '').trim(),
              category: String(g.category ?? 'APPCC').trim(),
              detail: String(g.detail ?? '').trim(),
            }))
        : [];

      res.json({
        programName: String(parsed.programName ?? safeFileName).trim() || safeFileName,
        summary:
          String(parsed.summary ?? '').trim() ||
          'Documento analizado correctamente con reglas extraídas para revisión.',
        rules: normalizedRules,
        hygieneGuidelines: normalizedGuidelines,
      });
    } catch (err: unknown) {
      const errModel = (err as { geminiModel?: string } | null)?.geminiModel ?? modelUsed;
      const formatted = formatGeminiTechnicalError(err, {
        contextLabel: 'el análisis del documento normativo',
        model: errModel,
      });
      console.warn('Aviso al analizar documento normativo con Gemini:', formatted.technicalDetail);
      res.status(formatted.httpStatus).json({
        error: formatted.userMessage,
        technicalDetail: formatted.technicalDetail,
      });
    }
  });

  // Endpoint Gemini para generación automática de ficha técnica escolar por plato
  app.post('/api/recipes/generate-sheet', async (req: Request, res: Response) => {
    let modelUsed = 'gemini-4-hydrogen';
    try {
      const { dishName, existingIngredients } = req.body ?? {};
      const cleanDishName = typeof dishName === 'string' ? dishName.trim() : '';

      if (cleanDishName.length < 2 || cleanDishName.length > 160) {
        res.status(400).json({
          error: 'Introduce un nombre de plato válido (entre 2 y 160 caracteres).',
          technicalDetail: 'HTTP 400: dishName vacío o fuera de rango.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'La clave GEMINI_API_KEY no está configurada en el entorno del servidor. Configúrala en Settings > Secrets para generar fichas técnicas con IA.',
          technicalDetail: 'HTTP 503: Variable de entorno GEMINI_API_KEY ausente o sin configurar.',
        });
        return;
      }

      const catalogList = Array.isArray(existingIngredients)
        ? existingIngredients
            .slice(0, 150)
            .map((ing: Record<string, unknown>) => ({
              id: String(ing.id ?? '').trim(),
              name: String(ing.name ?? '').trim(),
              unit: String(ing.unit ?? 'kg').trim(),
              nutritionalGroup: String(ing.nutritionalGroup ?? 'Verdura').trim(),
            }))
            .filter((i) => i.id && i.name)
        : [];

      const VALID_COURSES = new Set(['Primero', 'Segundo', 'Postre']);
      const VALID_TECHNIQUES = new Set(['Horno', 'Plancha', 'Guiso', 'Fritura', 'Crudo']);
      const VALID_GROUPS = new Set([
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
      const VALID_SEASONS = new Set([
        'Todo el año',
        'Primavera',
        'Verano',
        'Otoño',
        'Invierno',
      ]);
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

      const catalogText =
        catalogList.length > 0
          ? catalogList
              .map((i) => `- [${i.id}] ${i.name} (${i.unit}, ${i.nutritionalGroup})`)
              .join('\n')
          : '(Catálogo vacío)';

      const prompt = [
        'Eres un nutricionista y jefe de cocina experto en colectividades escolares en España (guías AESAN / NAOS y control APPCC).',
        `Elabora la ficha técnica profesional completa para el plato escolar: "${cleanDishName}".`,
        '',
        'BASE DE DATOS DE INGREDIENTES DISPONIBLES EN EL COLEGIO:',
        catalogText,
        '',
        'INSTRUCCIONES ESTRICTAS:',
        '1. Clasificación automática:',
        '   - course: exactamente uno de "Primero", "Segundo" o "Postre".',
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

      const generation = await generateStructuredJsonWithFallback({
        ai,
        parts: [{ text: prompt }],
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            course: { type: Type.STRING, description: 'Primero, Segundo o Postre' },
            mainGroup: { type: Type.STRING },
            technique: {
              type: Type.STRING,
              description: 'Horno, Plancha, Guiso, Fritura o Crudo',
            },
            steps: { type: Type.STRING },
            appccNotes: { type: Type.STRING },
            ingredients: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  matchedIngredientId: { type: Type.STRING },
                  gramsInfantil: { type: Type.NUMBER },
                  gramsPrimaria1: { type: Type.NUMBER },
                  gramsPrimaria2: { type: Type.NUMBER },
                  estimatedPricePerUnit: { type: Type.NUMBER },
                  unit: { type: Type.STRING, description: 'kg o L' },
                  wastePercent: { type: Type.NUMBER },
                  nutritionalGroup: { type: Type.STRING },
                  season: { type: Type.STRING },
                  allergens: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  isLocal: { type: Type.BOOLEAN },
                  isOrganic: { type: Type.BOOLEAN },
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
        },
      });
      modelUsed = generation.modelUsed;

      const parsed = parseGeminiJsonResponse<{
        name?: string;
        course?: string;
        mainGroup?: string;
        technique?: string;
        steps?: string;
        appccNotes?: string;
        ingredients?: Array<Record<string, unknown>>;
      }>(generation.rawText);

      const catalogIdSet = new Set(catalogList.map((i) => i.id));

      const rawCourse = String(parsed.course ?? '').trim();
      const course = VALID_COURSES.has(rawCourse) ? rawCourse : 'Primero';

      const rawTech = String(parsed.technique ?? '').trim();
      const technique = VALID_TECHNIQUES.has(rawTech) ? rawTech : 'Guiso';

      const rawMainGroup = String(parsed.mainGroup ?? '').trim();
      const mainGroup = VALID_GROUPS.has(rawMainGroup) ? rawMainGroup : 'Verdura';

      const normalizedIngredients = Array.isArray(parsed.ingredients)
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
                rawMatchedId && catalogIdSet.has(rawMatchedId)
                  ? rawMatchedId
                  : undefined;

              const rawIngGroup = String(item.nutritionalGroup ?? '').trim();
              const nutritionalGroup = VALID_GROUPS.has(rawIngGroup)
                ? rawIngGroup
                : mainGroup;

              const rawSeason = String(item.season ?? '').trim();
              const season = VALID_SEASONS.has(rawSeason) ? rawSeason : 'Todo el año';

              const rawAllergens = Array.isArray(item.allergens)
                ? item.allergens
                    .map((a) => String(a).trim().toLowerCase())
                    .filter((a) => VALID_ALLERGENS.has(a))
                : [];
              const allergens = Array.from(new Set(rawAllergens));

              const unitRaw = String(item.unit ?? 'kg').trim().toLowerCase();
              const unit: 'kg' | 'L' =
                unitRaw === 'l' || unitRaw === 'litro' || unitRaw === 'litros'
                  ? 'L'
                  : 'kg';

              const price = Math.max(
                0.3,
                Number((toSafeNumber(item.estimatedPricePerUnit) || 2.5).toFixed(2))
              );
              const waste = Math.min(70, Math.max(0, Math.round(toSafeNumber(item.wastePercent))));

              return {
                name: String(item.name ?? '').trim(),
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
                season,
                allergens,
                isLocal: Boolean(item.isLocal),
                isOrganic: Boolean(item.isOrganic),
              };
            })
        : [];

      if (normalizedIngredients.length === 0) {
        throw new Error(
          'JSON_INVALID: La IA no devolvió ingredientes válidos para la ficha técnica.'
        );
      }

      res.json({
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
      });
    } catch (err: unknown) {
      const errModel = (err as { geminiModel?: string } | null)?.geminiModel ?? modelUsed;
      const formatted = formatGeminiTechnicalError(err, {
        contextLabel: 'la generación de la ficha técnica',
        model: errModel,
      });
      console.warn('Aviso al generar ficha técnica con Gemini:', formatted.technicalDetail);
      res.status(formatted.httpStatus).json({
        error: formatted.userMessage,
        technicalDetail: formatted.technicalDetail,
      });
    }
  });

  // Endpoint multimodal Gemini para analizar un documento modelo oficial y generar una plantilla HTML/CSS fiel
  app.post('/api/recipes/analyze-template', async (req: Request, res: Response) => {
    let modelUsed = 'gemini-4-hydrogen';
    try {
      const { fileName, mimeType, fileBase64, textContent, schoolName } = req.body ?? {};
      const safeFileName =
        typeof fileName === 'string' && fileName.trim()
          ? fileName.trim()
          : 'modelo-ficha-tecnica';
      const lowerName = safeFileName.toLowerCase();
      const cleanedBinary = cleanBase64Payload(typeof fileBase64 === 'string' ? fileBase64 : '');
      const normalizedMime =
        (typeof mimeType === 'string' && mimeType.trim().toLowerCase()) ||
        cleanedBinary.detectedMimeType ||
        '';

      const hasText = typeof textContent === 'string' && textContent.trim().length >= 15;
      const hasBinary = cleanedBinary.base64.length >= 20;

      if (!hasText && !hasBinary) {
        res.status(400).json({
          error:
            'Adjunta un documento modelo válido en formato PDF, imagen (JPG/PNG/WebP), Word (.docx/.doc) o HTML.',
          technicalDetail: 'HTTP 400: No se recibió archivo ni contenido legible para extraer la plantilla.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'La clave GEMINI_API_KEY no está configurada en el entorno del servidor. Configúrala en Settings > Secrets para analizar plantillas con IA.',
          technicalDetail: 'HTTP 503: Variable de entorno GEMINI_API_KEY ausente o sin configurar.',
        });
        return;
      }

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> =
        [];

      const isDocx =
        normalizedMime ===
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        lowerName.endsWith('.docx');

      if (hasText && !isDocx) {
        parts.push({
          text: `CÓDIGO / TEXTO DEL DOCUMENTO MODELO (${safeFileName}):\n\n${String(textContent).slice(0, 50000)}`,
        });
      } else if (isDocx && hasBinary) {
        const buffer = Buffer.from(cleanedBinary.base64, 'base64');
        const extractedDocx = extractDocxStructureText(buffer);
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
          // Intentar extraer texto legible de archivos .doc HTML/RTF o texto plano
          const decodedText = Buffer.from(cleanedBinary.base64, 'base64')
            .toString('utf8')
            .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, ' ')
            .replace(/\s{3,}/g, '\n')
            .trim();
          if (decodedText.length >= 20) {
            parts.push({
              text: `CONTENIDO EXTRAÍDO DEL DOCUMENTO "${safeFileName}":\n\n${decodedText.slice(0, 45000)}`,
            });
          } else {
            res.status(400).json({
              error:
                'El archivo .doc antiguo en binario no es legible directamente. Guárdalo como .docx o PDF e inténtalo de nuevo.',
              technicalDetail: 'HTTP 400: Archivo .doc binario heredado sin contenido XML/HTML legible.',
            });
            return;
          }
        } else {
          res.status(400).json({
            error:
              'Formato de modelo no soportado. Usa PDF, imagen (JPG/PNG/WebP), Word (.docx) o HTML.',
            technicalDetail: `HTTP 400: mimeType no soportado ("${normalizedMime || 'vacío'}") para "${safeFileName}".`,
          });
          return;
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
        `Analiza el documento modelo oficial adjunto ("${safeFileName}") del centro "${String(schoolName ?? 'CEPlus').trim()}" y replica con máxima fidelidad su diseño visual, estructura de tablas, encabezados, bordes, colores corporativos, bloques y disposición de celdas.`,
        '',
        'REGLAS OBLIGATORIAS PARA LA PLANTILLA HTML/CSS GENERADA:',
        '1. Devuelve un documento HTML completo (`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>...</style></head><body>...</body></html>`) con CSS embebido limpio, compatible con impresión A4 (`@page { size: A4; margin: 12mm; }`) y exportación a Word (usa tablas HTML clásicas para rejillas multi-columna).',
        '2. NO incluyas etiquetas `<script>`, `<iframe>`, `@import`, fuentes externas ni manejadores `on*`.',
        '3. Sustituye todos los datos de ejemplo del documento modelo por estos marcadores dinámicos EXACTOS de CEPlus donde corresponda:',
        '   - {{logo_colegio}} (logotipo del colegio)',
        '   - {{nombre_colegio}} (nombre del colegio)',
        '   - {{codigo_colegio}} (código y localidad del centro)',
        '   - {{fecha_emision}} (fecha de emisión)',
        '   - {{nombre_plato}} (nombre del plato)',
        '   - {{tipo_plato}} (Primero, Segundo o Postre)',
        '   - {{grupo_nutricional}} (grupo nutricional)',
        '   - {{tecnica_culinaria}} (técnica culinaria)',
        '   - {{tabla_ingredientes}} (tabla HTML completa de ingredientes, gramajes, merma y coste; estiliza `table.ceplus-ing-table` para que encaje con el modelo)',
        '   - {{gramajes}} (resumen de pesos netos por tramo de edad)',
        '   - {{coste_racion}} (tabla HTML de coste por ración en 3 tramos; estiliza `table.ceplus-cost-table`)',
        '   - {{alergenos}} (declaración de alérgenos obligatorios)',
        '   - {{elaboracion}} (pasos de elaboración)',
        '   - {{appcc}} (control APPCC y temperaturas críticas)',
        '4. Asegúrate de incluir al menos {{logo_colegio}}, {{nombre_colegio}}, {{nombre_plato}}, {{tabla_ingredientes}}, {{coste_racion}}, {{alergenos}}, {{elaboracion}} y {{appcc}} respetando el orden, estética y títulos exactos del modelo subido.',
        'Devuelve únicamente JSON válido conforme al esquema.',
      ].join('\n');

      parts.push({ text: prompt });

      const generation = await generateStructuredJsonWithFallback({
        ai,
        parts,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            templateName: {
              type: Type.STRING,
              description: 'Nombre descriptivo detectado para la plantilla (ej. "Ficha Oficial Junta / Comedor").',
            },
            layoutSummary: {
              type: Type.STRING,
              description: 'Resumen en 1-2 frases en español de la estructura y colores replicados del documento.',
            },
            detectedSections: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Lista de bloques o secciones detectadas en el modelo.',
            },
            html: {
              type: Type.STRING,
              description: 'Documento HTML+CSS completo con los marcadores dinámicos {{...}}.',
            },
          },
          required: ['templateName', 'layoutSummary', 'detectedSections', 'html'],
        },
      });
      modelUsed = generation.modelUsed;

      const parsed = parseGeminiJsonResponse<{
        templateName?: string;
        layoutSummary?: string;
        detectedSections?: string[];
        html?: string;
      }>(generation.rawText);

      const rawHtml = String(parsed.html ?? '').trim();
      if (rawHtml.length < 40) {
        throw new Error(
          'JSON_INVALID: La IA devolvió una plantilla HTML vacía o incompleta.'
        );
      }

      const sanitizedHtml = sanitizeTemplateHtml(rawHtml);

      res.json({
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
      });
    } catch (err: unknown) {
      const errModel = (err as { geminiModel?: string } | null)?.geminiModel ?? modelUsed;
      const formatted = formatGeminiTechnicalError(err, {
        contextLabel: 'el análisis de la plantilla de ficha técnica',
        model: errModel,
      });
      console.warn('Aviso al analizar plantilla de ficha técnica con Gemini:', formatted.technicalDetail);
      res.status(formatted.httpStatus).json({
        error: formatted.userMessage,
        technicalDetail: formatted.technicalDetail,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CEPlus server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
