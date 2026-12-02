import { isAiStudioPreviewEnvironment } from './geminiService';

export const SEND_EMAIL_ENDPOINT = '/api/send-email';

const EMAIL_REGEX = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/;

export interface ParsedRecipientsResult {
  valid: string[];
  invalid: string[];
}

export interface EmailAttachmentPayload {
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg';
  base64: string;
}

export interface SendMenuEmailParams {
  recipients: string[];
  subject: string;
  textBody: string;
  attachment?: EmailAttachmentPayload;
}

export interface SendMenuEmailResult {
  mode: 'api' | 'mailto';
  message: string;
  mailtoUrl?: string;
  messageId?: string | null;
}

interface EmailServiceTestOverrides {
  fetchImpl?: typeof fetch;
  isPreview?: boolean;
}

let testOverrides: EmailServiceTestOverrides | null = null;

export function setEmailServiceTestOverrides(
  overrides: EmailServiceTestOverrides | null
): void {
  testOverrides = overrides;
}

/**
 * Parsea una cadena de correos separados por comas, punto y coma o saltos de línea,
 * devolviendo los válidos deduplicados y los inválidos detectados.
 */
export function parseEmailRecipients(rawInput: string): ParsedRecipientsResult {
  const tokens = String(rawInput ?? '')
    .split(/[,;\n\r]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    if (/[\r\n]/.test(token) || !EMAIL_REGEX.test(token)) {
      if (!invalid.includes(token)) invalid.push(token);
      continue;
    }
    if (!seen.has(token)) {
      seen.add(token);
      valid.push(token);
    }
  }

  return { valid, invalid };
}

/**
 * Construye un enlace mailto: seguro con destinatarios validados, asunto y resumen en texto.
 */
export function buildMailtoUrl(params: {
  recipients: string[];
  subject: string;
  body: string;
}): string {
  const safeRecipients = params.recipients
    .map((e) => e.trim().toLowerCase())
    .filter((e) => EMAIL_REGEX.test(e));
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
  // Límite seguro para clientes mailto de escritorio y móvil
  const safeBody = params.body.trim().slice(0, 1600);

  const query = new URLSearchParams();
  if (safeSubject) query.set('subject', safeSubject);
  if (safeBody) query.set('body', safeBody);
  // URLSearchParams usa '+' para espacios; algunos clientes mailto prefieren %20
  const encodedQuery = query.toString().replace(/\+/g, '%20');

  return `mailto:${safeRecipients.join(',')}?${encodedQuery}`;
}

/**
 * Abre un enlace mailto: de forma segura sin usar window.open (compatible con iframe).
 */
export function openMailtoLink(mailtoUrl: string): void {
  if (typeof document === 'undefined' || !mailtoUrl.startsWith('mailto:')) return;
  const anchor = document.createElement('a');
  anchor.href = mailtoUrl;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * Servicio modular de envío de correo:
 * - En producción (Vercel) intenta enviar vía Serverless Function POST /api/send-email
 *   (Resend / SMTP configurado con RESEND_API_KEY).
 * - En modo vista previa local o si el proveedor de correo aún no está configurado en servidor,
 *   devuelve el enlace mailto: preparado para abrir el cliente de correo tras descargar el archivo.
 */
export async function sendWeeklyMenuEmail(
  params: SendMenuEmailParams
): Promise<SendMenuEmailResult> {
  const parsed = parseEmailRecipients(params.recipients.join(','));
  if (parsed.invalid.length > 0) {
    throw new Error(
      `Revisa los correos no válidos: ${parsed.invalid.join(', ')}`
    );
  }
  if (parsed.valid.length === 0) {
    throw new Error('Introduce al menos una dirección de correo destinataria.');
  }

  const subject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  if (!subject) {
    throw new Error('El asunto del correo no puede estar vacío.');
  }

  const isPreview =
    typeof testOverrides?.isPreview === 'boolean'
      ? testOverrides.isPreview
      : isAiStudioPreviewEnvironment();

  const mailtoUrl = buildMailtoUrl({
    recipients: parsed.valid,
    subject,
    body: params.textBody,
  });

  if (isPreview) {
    return {
      mode: 'mailto',
      mailtoUrl,
      message: params.attachment
        ? `Archivo "${params.attachment.fileName}" descargado. Hemos abierto tu cliente de correo con los destinatarios y el resumen listos para adjuntarlo.`
        : 'Hemos abierto tu cliente de correo con los destinatarios, el asunto y el resumen del menú listos.',
    };
  }

  const fetchFn = testOverrides?.fetchImpl ?? fetch;
  try {
    const response = await fetchFn(SEND_EMAIL_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipients: parsed.valid,
        subject,
        textBody: params.textBody,
        attachment: params.attachment,
      }),
    });

    const json = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;

    if (response.ok) {
      return {
        mode: 'api',
        messageId: typeof json.id === 'string' ? json.id : null,
        message: `Menú enviado correctamente por correo electrónico a ${parsed.valid.length} destinatario${parsed.valid.length === 1 ? '' : 's'}.`,
      };
    }

    // Si en servidor aún no se ha configurado RESEND_API_KEY (501) o la ruta no existe (404),
    // recurrimos limpiamente al flujo de descarga + mailto:
    if (response.status === 501 || response.status === 404) {
      return {
        mode: 'mailto',
        mailtoUrl,
        message: params.attachment
          ? `Archivo "${params.attachment.fileName}" descargado. El envío automático por servidor aún no está activado; se ha abierto tu cliente de correo listo para adjuntarlo.`
          : 'El envío automático por servidor aún no está activado; se ha abierto tu cliente de correo con el menú listo.',
      };
    }

    throw new Error(
      typeof json.error === 'string' && json.error.trim()
        ? json.error
        : `No se pudo enviar el correo (HTTP ${response.status}).`
    );
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
    return {
      mode: 'mailto',
      mailtoUrl,
      message: params.attachment
        ? `Archivo "${params.attachment.fileName}" descargado y cliente de correo abierto listo para adjuntarlo.`
        : 'Cliente de correo abierto con el menú listo para enviar.',
    };
  }
}
