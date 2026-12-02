export const config = {
  api: {
    bodyParser: {
      sizeLimit: '12mb',
    },
  },
};

export const maxDuration = 30;

const MAX_BODY_BYTES = 12 * 1024 * 1024;
const MAX_RECIPIENTS = 20;
const MAX_ATTACHMENT_BASE64_BYTES = 9 * 1024 * 1024;
const EMAIL_REGEX = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/;
const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
]);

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
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        const err = new Error('Payload demasiado grande');
        err.statusCode = 413;
        throw err;
      }
      return JSON.parse(req.body);
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > maxBytes) {
        const err = new Error('Payload demasiado grande');
        err.statusCode = 413;
        throw err;
      }
      return JSON.parse(req.body.toString('utf8'));
    }
    if (typeof req.body === 'object') {
      if (Buffer.byteLength(JSON.stringify(req.body), 'utf8') > maxBytes) {
        const err = new Error('Payload demasiado grande');
        err.statusCode = 413;
        throw err;
      }
      return req.body;
    }
  }

  if (typeof req[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        const err = new Error('Payload demasiado grande');
        err.statusCode = 413;
        throw err;
      }
      chunks.push(buf);
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    return raw ? JSON.parse(raw) : {};
  }

  return {};
}

function sanitizeFileName(raw) {
  const cleaned = String(raw ?? 'menu-semanal.pdf')
    .replace(/[\r\n/\\?%*:|"<>]/g, '_')
    .trim()
    .slice(0, 120);
  return cleaned || 'menu-semanal.pdf';
}

export function createSendEmailHandler(overrides = {}) {
  const getResendKey =
    overrides.getResendKey ?? (() => process.env.RESEND_API_KEY?.trim() ?? '');
  const getFromAddress =
    overrides.getFromAddress ??
    (() => process.env.EMAIL_FROM?.trim() || 'CEPlus <onboarding@resend.dev>');
  const fetchImpl = overrides.fetchImpl ?? fetch;

  return async function sendEmailHandler(req, res) {
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({
        error: 'Método no permitido. Usa POST para enviar correos.',
      });
    }

    if (!isAllowedOrigin(req)) {
      return res.status(403).json({
        error: 'Solicitud bloqueada por política de mismo origen.',
      });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      const status = err?.statusCode === 413 ? 413 : 400;
      return res.status(status).json({
        error:
          status === 413
            ? 'El archivo adjunto supera el tamaño máximo permitido (12 MB).'
            : 'Cuerpo JSON no válido en la petición de envío de correo.',
      });
    }

    const rawRecipients = Array.isArray(body?.recipients) ? body.recipients : [];
    const recipients = [];
    const seen = new Set();

    for (const item of rawRecipients) {
      const email = String(item ?? '').trim().toLowerCase();
      if (!email || /[\r\n]/.test(email) || !EMAIL_REGEX.test(email)) {
        return res.status(400).json({
          error: `Dirección de correo no válida: "${String(item ?? '').slice(0, 64)}".`,
        });
      }
      if (!seen.has(email)) {
        seen.add(email);
        recipients.push(email);
      }
    }

    if (recipients.length === 0 || recipients.length > MAX_RECIPIENTS) {
      return res.status(400).json({
        error: `Debes indicar entre 1 y ${MAX_RECIPIENTS} destinatarios válidos.`,
      });
    }

    const subject = String(body?.subject ?? '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 200);
    if (!subject) {
      return res.status(400).json({
        error: 'El asunto del correo es obligatorio.',
      });
    }

    const textBody = String(body?.textBody ?? '').trim().slice(0, 15000);
    if (!textBody) {
      return res.status(400).json({
        error: 'El cuerpo del correo no puede estar vacío.',
      });
    }

    let attachments;
    if (body?.attachment && typeof body.attachment === 'object') {
      const mimeType = String(body.attachment.mimeType ?? '').trim().toLowerCase();
      if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(mimeType)) {
        return res.status(400).json({
          error: 'Solo se permiten adjuntos en formato PDF o JPG.',
        });
      }
      const rawBase64 = String(body.attachment.base64 ?? '')
        .replace(/^data:[^;]+;base64,/i, '')
        .replace(/\s+/g, '');
      if (rawBase64.length < 16 || rawBase64.length > MAX_ATTACHMENT_BASE64_BYTES) {
        return res.status(400).json({
          error: 'El archivo adjunto está vacío o supera el límite permitido.',
        });
      }
      attachments = [
        {
          filename: sanitizeFileName(body.attachment.fileName),
          content: rawBase64,
        },
      ];
    }

    const resendApiKey = getResendKey();
    if (!resendApiKey) {
      return res.status(501).json({
        configured: false,
        error:
          'El servicio de correo en producción (RESEND_API_KEY) no está configurado en el servidor.',
      });
    }

    try {
      const response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: getFromAddress(),
          to: recipients,
          subject,
          text: textBody,
          ...(attachments ? { attachments } : {}),
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        return res.status(502).json({
          error:
            typeof payload?.message === 'string'
              ? `Error del proveedor de correo: ${payload.message}`
              : 'No se pudo enviar el correo desde el proveedor configurado.',
        });
      }

      return res.status(200).json({
        ok: true,
        mode: 'api',
        id: payload?.id ?? null,
        recipientsCount: recipients.length,
      });
    } catch (err) {
      return res.status(502).json({
        error:
          err instanceof Error
            ? `Error de conexión al enviar correo: ${err.message}`
            : 'No se pudo conectar con el servicio de correo.',
      });
    }
  };
}

const defaultHandler = createSendEmailHandler();

export default async function handler(req, res) {
  return defaultHandler(req, res);
}
