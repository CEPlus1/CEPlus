/**
 * Utilidades puras para limpieza de payloads Base64, parseo resiliente de JSON
 * devuelto por Gemini (incluyendo bloques markdown ```json ... ```) y formateo
 * de detalles técnicos de error para mostrar al usuario.
 */

export interface CleanedBase64Result {
  base64: string;
  detectedMimeType?: string;
}

/**
 * Elimina cualquier prefijo Data URL (ej. "data:application/pdf;base64,") y espacios/saltos
 * de línea antes de enviar el contenido en `inlineData.data` a Gemini.
 */
export function cleanBase64Payload(raw: string): CleanedBase64Result {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { base64: '' };
  }

  const dataUrlMatch = /^data:([^;,\s]+)(?:;[^,]*)?;base64,([\s\S]*)$/i.exec(trimmed);
  if (dataUrlMatch) {
    const detectedMimeType = dataUrlMatch[1]?.trim().toLowerCase();
    const cleaned = (dataUrlMatch[2] ?? '').replace(/\s+/g, '');
    return { base64: cleaned, detectedMimeType };
  }

  // Fallback defensivo si aparece "data:...," sin ";base64"
  if (/^data:/i.test(trimmed)) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx >= 0) {
      return { base64: trimmed.slice(commaIdx + 1).replace(/\s+/g, '') };
    }
  }

  return { base64: trimmed.replace(/\s+/g, '') };
}

/**
 * Limpia cercas markdown (```json ... ``` o ``` ... ```), BOM y texto accesorio
 * antes de ejecutar JSON.parse(), arrojando un error técnico descriptivo si el JSON es inválido.
 */
export function parseGeminiJsonResponse<T = Record<string, unknown>>(rawText: string): T {
  let text = String(rawText ?? '').replace(/^\uFEFF/, '').trim();
  if (!text) {
    throw new Error('JSON_EMPTY: La respuesta del modelo llegó vacía.');
  }

  // 1. Extraer contenido si viene envuelto en bloque markdown ```json ... ``` o ``` ... ```
  const fencedMatch = /```(?:json|JSON)?\s*([\s\S]*?)\s*```/.exec(text);
  if (fencedMatch && fencedMatch[1]) {
    text = fencedMatch[1].trim();
  } else {
    // Eliminar cercas incompletas al principio o final si el modelo las dejó abiertas
    text = text
      .replace(/^```(?:json|JSON)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }

  // 2. Intento directo
  try {
    return JSON.parse(text) as T;
  } catch (directErr) {
    // 3. Intentar aislar el objeto {...} o array [...] más externo
    const firstObj = text.indexOf('{');
    const lastObj = text.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      const candidate = text.slice(firstObj, lastObj + 1);
      try {
        return JSON.parse(candidate) as T;
      } catch {
        // continuar al siguiente fallback / error
      }
    }

    const firstArr = text.indexOf('[');
    const lastArr = text.lastIndexOf(']');
    if (firstArr !== -1 && lastArr > firstArr) {
      const candidate = text.slice(firstArr, lastArr + 1);
      try {
        return JSON.parse(candidate) as T;
      } catch {
        // continuar al error final
      }
    }

    const reason = directErr instanceof Error ? directErr.message : String(directErr);
    const preview = text.slice(0, 140).replace(/\s+/g, ' ');
    throw new Error(`JSON_PARSE_ERROR: ${reason} (fragmento: "${preview}")`);
  }
}

export interface FormattedGeminiError {
  httpStatus: number;
  userMessage: string;
  technicalDetail: string;
}

/**
 * Extrae el código HTTP y el mensaje técnico exacto de errores de @google/genai,
 * errores de red o fallos de parseo JSON, y genera un mensaje amigable + detalle técnico.
 */
export function formatGeminiTechnicalError(
  err: unknown,
  options?: { contextLabel?: string; model?: string }
): FormattedGeminiError {
  const contextLabel = options?.contextLabel ?? 'el análisis con IA';
  const modelTag = options?.model ? ` [modelo: ${options.model}]` : '';

  const errObj = err as {
    status?: number;
    code?: number | string;
    message?: string;
    name?: string;
  } | null;

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : String(err ?? 'Error desconocido');

  // El SDK @google/genai suele serializar un JSON {"error":{"code":400,"message":"...","status":"INVALID_ARGUMENT"}} en err.message
  let extractedCode: number | undefined =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.code === 'number'
        ? errObj.code
        : undefined;
  let extractedStatusText: string | undefined;
  let extractedApiMessage: string | undefined;

  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsedErr = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsedErr?.error) {
        if (typeof parsedErr.error.code === 'number') {
          extractedCode = parsedErr.error.code;
        }
        if (typeof parsedErr.error.status === 'string') {
          extractedStatusText = parsedErr.error.status;
        }
        if (typeof parsedErr.error.message === 'string') {
          extractedApiMessage = parsedErr.error.message;
        }
      }
    } catch {
      // No era JSON estructurado; usamos rawMessage tal cual
    }
  }

  const conciseApiMsg = (extractedApiMessage ?? rawMessage).replace(/\s+/g, ' ').trim();
  const statusPrefix = [
    extractedCode ? `HTTP ${extractedCode}` : null,
    extractedStatusText ?? null,
  ]
    .filter(Boolean)
    .join(' ');

  const technicalDetail = `${statusPrefix ? `${statusPrefix}: ` : ''}${conciseApiMsg}${modelTag}`.slice(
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
        'La clave de API de Gemini no es válida o no tiene permisos suficientes. Revisa la configuración en Settings > Secrets.',
      technicalDetail,
    };
  }

  if (extractedCode === 429 || upper.includes('RESOURCE_EXHAUSTED')) {
    return {
      httpStatus: 429,
      userMessage:
        'Se ha superado temporalmente la cuota de análisis de Gemini. Espera unos segundos o revisa tu clave en Settings > Secrets.',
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
      userMessage:
        'El modelo de IA solicitado no está disponible para la configuración actual.',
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
        'Gemini no pudo procesar el archivo adjunto (verifica que el PDF no esté dañado, protegido con contraseña o supere el límite de páginas).',
      technicalDetail,
    };
  }

  if (upper.includes('JSON_PARSE_ERROR') || upper.includes('JSON_EMPTY')) {
    return {
      httpStatus: 502,
      userMessage: `La IA devolvió una respuesta que no se pudo interpretar como JSON válido durante ${contextLabel}.`,
      technicalDetail,
    };
  }

  return {
    httpStatus: 500,
    userMessage: `No se pudo completar ${contextLabel}. Revisa el detalle técnico e inténtalo de nuevo.`,
    technicalDetail,
  };
}
