import { GoogleGenAI } from '@google/genai';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '25mb',
    },
  },
};

export const maxDuration = 60;

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';
export const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

const MAX_BODY_BYTES = 25 * 1024 * 1024;
const VALID_THINKING_LEVELS = new Set(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH']);

function getHeader(req, name) {
  const headers = req?.headers;
  if (!headers) return '';
  const direct = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(direct)) return String(direct[0] ?? '').trim();
  return typeof direct === 'string' ? direct.trim() : '';
}

function isAllowedOrigin(req) {
  const originHeader = getHeader(req, 'origin');
  if (!originHeader) return true;

  const forwardedHost = getHeader(req, 'x-forwarded-host')
    .split(',')[0]
    ?.trim()
    .toLowerCase();
  const hostHeader = getHeader(req, 'host').toLowerCase();
  const allowedHosts = new Set([forwardedHost, hostHeader].filter(Boolean));
  if (allowedHosts.size === 0) return true;

  try {
    const parsedOrigin = new URL(originHeader);
    const originHost = parsedOrigin.host.toLowerCase();
    const originHostname = parsedOrigin.hostname.toLowerCase();

    if (allowedHosts.has(originHost)) return true;

    const isLocalOrigin =
      originHostname === 'localhost' || originHostname === '127.0.0.1';
    if (isLocalOrigin) {
      for (const h of allowedHosts) {
        if (h.startsWith('localhost') || h.startsWith('127.0.0.1')) {
          return true;
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      const byteLen = Buffer.byteLength(req.body, 'utf8');
      if (byteLen > maxBytes) {
        const err = new Error(`Payload exceeds ${maxBytes} bytes`);
        err.statusCode = 413;
        throw err;
      }
      try {
        return JSON.parse(req.body);
      } catch (parseErr) {
        const err = new Error(parseErr instanceof Error ? parseErr.message : 'Invalid JSON');
        err.statusCode = 400;
        throw err;
      }
    }

    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > maxBytes) {
        const err = new Error(`Payload exceeds ${maxBytes} bytes`);
        err.statusCode = 413;
        throw err;
      }
      try {
        return JSON.parse(req.body.toString('utf8'));
      } catch (parseErr) {
        const err = new Error(parseErr instanceof Error ? parseErr.message : 'Invalid JSON');
        err.statusCode = 400;
        throw err;
      }
    }

    if (typeof req.body === 'object') {
      const estimatedBytes = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
      if (estimatedBytes > maxBytes) {
        const err = new Error(`Payload exceeds ${maxBytes} bytes`);
        err.statusCode = 413;
        throw err;
      }
      return req.body;
    }
  }

  if (typeof req[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        const err = new Error(`Payload exceeds ${maxBytes} bytes`);
        err.statusCode = 413;
        throw err;
      }
      chunks.push(buf);
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw) return {};
    try {
      return JSON.parse(raw);
    } catch (parseErr) {
      const err = new Error(parseErr instanceof Error ? parseErr.message : 'Invalid JSON');
      err.statusCode = 400;
      throw err;
    }
  }

  return {};
}

function isValidContents(contents) {
  if (typeof contents === 'string') {
    return contents.trim().length > 0;
  }
  if (Array.isArray(contents)) {
    return contents.length > 0;
  }
  if (contents && typeof contents === 'object') {
    if (Array.isArray(contents.parts) && contents.parts.length > 0) {
      return true;
    }
    if (typeof contents.text === 'string' && contents.text.trim().length > 0) {
      return true;
    }
  }
  return false;
}

function sanitizeModelConfig(rawConfig, rawGenerationConfig, model) {
  const merged = {
    ...(rawGenerationConfig && typeof rawGenerationConfig === 'object' ? rawGenerationConfig : {}),
    ...(rawConfig && typeof rawConfig === 'object' ? rawConfig : {}),
  };

  const sanitized = {};

  if (typeof merged.responseMimeType === 'string' && merged.responseMimeType.trim()) {
    sanitized.responseMimeType = merged.responseMimeType.trim();
  }

  if (merged.responseSchema && typeof merged.responseSchema === 'object') {
    sanitized.responseSchema = merged.responseSchema;
  }

  if (
    typeof merged.systemInstruction === 'string' ||
    (merged.systemInstruction && typeof merged.systemInstruction === 'object')
  ) {
    sanitized.systemInstruction = merged.systemInstruction;
  }

  if (typeof merged.seed === 'number' && Number.isFinite(merged.seed)) {
    sanitized.seed = Math.trunc(merged.seed);
  }

  if (
    typeof merged.maxOutputTokens === 'number' &&
    Number.isFinite(merged.maxOutputTokens) &&
    merged.maxOutputTokens > 0
  ) {
    sanitized.maxOutputTokens = Math.min(16384, Math.trunc(merged.maxOutputTokens));
  }

  if (
    model === 'gemini-4-hydrogen' &&
    merged.thinkingConfig &&
    typeof merged.thinkingConfig === 'object'
  ) {
    const rawLevel = String(merged.thinkingConfig.thinkingLevel ?? '').trim().toUpperCase();
    if (VALID_THINKING_LEVELS.has(rawLevel) && rawLevel !== 'MINIMAL') {
      sanitized.thinkingConfig = { thinkingLevel: rawLevel };
    }
  }

  return Object.keys(sanitized).length > 0 ? sanitized : undefined;
}

function isQuotaOrRateLimitError(err) {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toUpperCase();
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QUOTA') ||
    msg.includes('TOO MANY REQUESTS')
  );
}

function isTransientGeminiError(err) {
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

function formatServerGeminiError(err, model) {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Error desconocido');
  const modelTag = model ? ` [modelo: ${model}]` : '';

  let extractedCode =
    typeof err?.status === 'number'
      ? err.status
      : typeof err?.code === 'number'
        ? err.code
        : undefined;
  let extractedStatusText;
  let extractedApiMessage;

  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart));
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number') extractedCode = parsed.error.code;
        if (typeof parsed.error.status === 'string') extractedStatusText = parsed.error.status;
        if (typeof parsed.error.message === 'string') extractedApiMessage = parsed.error.message;
      }
    } catch {
      // Mantener mensaje original
    }
  }

  const conciseMsg = (extractedApiMessage ?? rawMessage)
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED_KEY]')
    .replace(/\s+/g, ' ')
    .trim();
  const statusPrefix = [
    extractedCode ? `HTTP ${extractedCode}` : null,
    extractedStatusText ?? null,
  ]
    .filter(Boolean)
    .join(' ');
  const technicalDetail = `${statusPrefix ? `${statusPrefix}: ` : ''}${conciseMsg}${modelTag}`.slice(
    0,
    500
  );

  const upper = rawMessage.toUpperCase();

  if (
    extractedCode === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED')
  ) {
    return {
      httpStatus: 403,
      userMessage:
        'La clave GEMINI_API_KEY configurada en el servidor no es válida o no tiene permisos suficientes.',
      technicalDetail,
    };
  }

  if (extractedCode === 429 || upper.includes('RESOURCE_EXHAUSTED')) {
    return {
      httpStatus: 429,
      userMessage:
        'Se ha superado temporalmente la cuota de análisis de Gemini. Inténtalo de nuevo en unos segundos.',
      technicalDetail,
    };
  }

  if (
    extractedCode === 503 ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('OVERLOADED')
  ) {
    return {
      httpStatus: 503,
      userMessage:
        'El servicio de Gemini está experimentando alta demanda temporal. Inténtalo de nuevo en unos segundos.',
      technicalDetail,
    };
  }

  if (extractedCode === 404 || upper.includes('NOT_FOUND')) {
    return {
      httpStatus: 404,
      userMessage: 'El modelo de IA solicitado no está disponible para la configuración actual.',
      technicalDetail,
    };
  }

  if (
    extractedCode === 400 ||
    upper.includes('INVALID_ARGUMENT') ||
    upper.includes('NO PAGES') ||
    upper.includes('PASSWORD') ||
    upper.includes('CORRUPT')
  ) {
    return {
      httpStatus: 400,
      userMessage:
        'Gemini no pudo procesar el contenido adjunto (verifica que el archivo no esté dañado, protegido con contraseña o supere el límite de páginas).',
      technicalDetail,
    };
  }

  return {
    httpStatus: 500,
    userMessage: 'No se pudo completar la consulta a Gemini desde el servidor.',
    technicalDetail,
  };
}

function defaultDelay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultCreateClient(apiKey) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function createGeminiHandler(overrides = {}) {
  const getApiKey = overrides.getApiKey ?? (() => process.env.GEMINI_API_KEY?.trim() ?? '');
  const createClient = overrides.createClient ?? defaultCreateClient;
  const delayFn = overrides.delayFn ?? defaultDelay;
  const maxBodyBytes = overrides.maxBodyBytes ?? MAX_BODY_BYTES;

  return async function geminiHandler(req, res) {
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({
        error: 'Método no permitido. Este endpoint solo acepta peticiones POST.',
        technicalDetail: `HTTP 405 Method Not Allowed (${String(req.method ?? 'UNKNOWN')})`,
      });
    }

    if (!isAllowedOrigin(req)) {
      return res.status(403).json({
        error: 'Solicitud bloqueada por política de mismo origen.',
        technicalDetail: 'HTTP 403 Forbidden: Cross-origin request rejected.',
      });
    }

    const apiKey = getApiKey();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        error:
          'La clave GEMINI_API_KEY no está configurada en las variables de entorno del servidor (Vercel o AI Studio Secrets).',
        technicalDetail: 'HTTP 503: Variable de entorno GEMINI_API_KEY ausente o sin configurar.',
      });
    }

    let body;
    try {
      body = await readJsonBody(req, maxBodyBytes);
    } catch (readErr) {
      const status = readErr?.statusCode === 413 ? 413 : 400;
      if (status === 413) {
        return res.status(413).json({
          error:
            'El archivo enviado supera el límite máximo permitido por el servidor. Comprime el PDF o reduce la resolución de la imagen.',
          technicalDetail: `HTTP 413 PayloadTooLarge: ${readErr instanceof Error ? readErr.message : 'Payload demasiado grande'}`,
        });
      }
      return res.status(400).json({
        error: 'La petición enviada a /api/gemini no contiene un cuerpo JSON válido.',
        technicalDetail: `HTTP 400 Bad Request: ${readErr instanceof Error ? readErr.message : 'JSON inválido'}`,
      });
    }

    const requestedModel =
      typeof body?.model === 'string' && body.model.trim()
        ? body.model.trim()
        : DEFAULT_GEMINI_MODEL;

    if (!ALLOWED_GEMINI_MODELS.has(requestedModel)) {
      return res.status(400).json({
        error: `El modelo solicitado ("${requestedModel}") no está permitido en este servicio.`,
        technicalDetail: `HTTP 400: Modelo no autorizado. Modelos permitidos: ${Array.from(ALLOWED_GEMINI_MODELS).join(', ')}.`,
      });
    }

    if (!isValidContents(body?.contents)) {
      return res.status(400).json({
        error: 'La petición debe incluir contenido válido en el campo "contents".',
        technicalDetail: 'HTTP 400: Campo "contents" ausente o vacío.',
      });
    }

    const allowFallback = body?.allowFallback !== false;
    const attempts =
      requestedModel === DEFAULT_GEMINI_MODEL && allowFallback
        ? [
            { model: DEFAULT_GEMINI_MODEL, waitBeforeMs: 0 },
            { model: DEFAULT_GEMINI_MODEL, waitBeforeMs: 900 },
            { model: FALLBACK_GEMINI_MODEL, waitBeforeMs: 250 },
          ]
        : [{ model: requestedModel, waitBeforeMs: 0 }];

    const ai = createClient(apiKey);
    const quotaExhaustedModels = new Set();
    let lastError = null;
    let lastModel = requestedModel;

    for (const attempt of attempts) {
      if (quotaExhaustedModels.has(attempt.model)) {
        continue;
      }
      if (attempt.waitBeforeMs > 0) {
        await delayFn(attempt.waitBeforeMs);
      }

      lastModel = attempt.model;
      const sanitizedConfig = sanitizeModelConfig(
        body?.config,
        body?.generationConfig,
        attempt.model
      );

      try {
        const response = await ai.models.generateContent({
          model: attempt.model,
          contents: body.contents,
          ...(sanitizedConfig ? { config: sanitizedConfig } : {}),
        });

        const text = typeof response?.text === 'string' ? response.text : '';
        if (!text.trim()) {
          throw new Error(
            `JSON_EMPTY: El modelo ${attempt.model} devolvió una respuesta vacía.`
          );
        }

        return res.status(200).json({
          text,
          model: attempt.model,
          candidates: Array.isArray(response?.candidates) ? response.candidates : undefined,
          usageMetadata: response?.usageMetadata ?? undefined,
        });
      } catch (err) {
        lastError = err;
        if (isQuotaOrRateLimitError(err)) {
          quotaExhaustedModels.add(attempt.model);
          continue;
        }
        if (!isTransientGeminiError(err)) {
          break;
        }
      }
    }

    const formatted = formatServerGeminiError(lastError, lastModel);
    return res.status(formatted.httpStatus).json({
      error: formatted.userMessage,
      technicalDetail: formatted.technicalDetail,
    });
  };
}

const defaultHandler = createGeminiHandler();

export default async function handler(req, res) {
  return defaultHandler(req, res);
}
