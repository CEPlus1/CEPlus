import { cleanBase64Payload } from './geminiJsonUtils';

/**
 * Utilidades de procesamiento y compresión de imágenes en navegador
 * para logotipos de colegios (Base64 ligero en localStorage) y fotos de albaranes.
 */

const ALLOWED_LOGO_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

/**
 * Limpia un SVG subido por el usuario eliminando scripts o manejadores de eventos inline.
 */
function sanitizeSvgContent(svgText: string): string {
  return svgText
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo SVG.'));
    reader.readAsText(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'));
    img.src = src;
  });
}

/**
 * Redimensiona y comprime el logotipo de un colegio (máx. 240x240 px) antes de
 * guardarlo en Base64 dentro de localStorage.
 */
export async function processSchoolLogoFile(file: File): Promise<string> {
  if (!ALLOWED_LOGO_TYPES.has(file.type)) {
    throw new Error('Formato no compatible. Sube una imagen PNG, JPG o SVG.');
  }

  if (file.type === 'image/svg+xml') {
    const rawSvg = await readFileAsText(file);
    if (!rawSvg.includes('<svg')) {
      throw new Error('El archivo SVG no parece válido.');
    }
    const cleanSvg = sanitizeSvgContent(rawSvg);
    const encoded = btoa(unescape(encodeURIComponent(cleanSvg)));
    const dataUrl = `data:image/svg+xml;base64,${encoded}`;
    if (dataUrl.length > 160_000) {
      throw new Error('El archivo SVG es demasiado pesado (máx. 120 KB). Usa una versión más ligera.');
    }
    return dataUrl;
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const maxSide = 240;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de compresión.');
  }

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  // WebP conserva transparencia con excelente compresión; fallback a PNG/JPEG si no está soportado
  const webp = canvas.toDataURL('image/webp', 0.85);
  if (webp.startsWith('data:image/webp') && webp.length < 120_000) {
    return webp;
  }

  const png = canvas.toDataURL('image/png');
  if (png.length < 140_000) {
    return png;
  }

  return canvas.toDataURL('image/jpeg', 0.82);
}

/**
 * Prepara la fotografía de un albarán (máx. 1600 px en el lado mayor, JPEG 0.85 o PNG)
 * para enviarla de forma rápida y nítida al endpoint de análisis con Gemini.
 */
export async function prepareDeliveryNoteImage(file: File): Promise<{
  base64: string;
  mimeType: string;
  previewDataUrl: string;
}> {
  const lowerName = file.name.toLowerCase();
  const isImage =
    file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lowerName);
  if (!isImage) {
    throw new Error('Selecciona una imagen o fotografía válida del albarán (JPG, PNG o WebP).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo preparar la imagen del albarán.');
  }

  // Fondo blanco para fotos con transparencia
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const isPng = file.type === 'image/png' || lowerName.endsWith('.png');
  const mimeType = isPng ? 'image/png' : 'image/jpeg';
  const previewDataUrl = isPng
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', 0.85);
  const { base64 } = cleanBase64Payload(previewDataUrl);

  if (!base64 || base64.length < 20) {
    throw new Error('No se pudo codificar la imagen seleccionada en Base64.');
  }

  return { base64, mimeType, previewDataUrl };
}

const MAX_PDF_ATTACHMENT_BYTES = 1_500_000; // 1.5 MB para proteger cuota de localStorage

/**
 * Procesa y comprime un justificante o documento adjunto (PDF, JPG, PNG, WebP)
 * antes de guardarlo en localStorage en Base64:
 * - Las fotos (incluyendo capturas directas de cámara móvil) se redimensionan a máx. 1200 px
 *   y se comprimen a JPEG (calidad 0.76) para ocupar menos espacio manteniendo legibilidad.
 * - Los PDF se validan y se limitan a 1,5 MB para no saturar el almacenamiento local.
 */
export async function processEmployeeAttachmentFile(file: File): Promise<{
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}> {
  const lowerName = (file.name || 'justificante').toLowerCase();
  const isPdf =
    file.type === 'application/pdf' || (!file.type && lowerName.endsWith('.pdf'));
  const isImage =
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    file.type === 'image/png' ||
    file.type === 'image/webp' ||
    (/\.(jpe?g|png|webp)$/i.test(lowerName) && !isPdf);

  if (!isPdf && !isImage) {
    throw new Error(
      'Formato no permitido. Adjunta únicamente archivos PDF o imágenes JPG, PNG o WebP.'
    );
  }

  if (isPdf) {
    if (file.size > MAX_PDF_ATTACHMENT_BYTES) {
      throw new Error(
        'El archivo PDF supera el límite de 1,5 MB para almacenamiento local. Comprime el PDF o haz una foto del justificante.'
      );
    }
    const dataUrl = await readFileAsDataUrl(file);
    if (!dataUrl.startsWith('data:application/pdf;base64,')) {
      throw new Error('No se pudo codificar el archivo PDF seleccionado.');
    }
    return {
      fileName: file.name || 'justificante.pdf',
      mimeType: 'application/pdf',
      sizeBytes: file.size || Math.round((dataUrl.length * 3) / 4),
      dataUrl,
    };
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const maxSide = 1200;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el compresor de imágenes del navegador.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let compressed = canvas.toDataURL('image/jpeg', 0.76);
  if (compressed.length > 420_000) {
    compressed = canvas.toDataURL('image/jpeg', 0.6);
  }

  const estimatedBytes = Math.round((compressed.length * 3) / 4);
  const safeBaseName = file.name?.trim() || `foto-justificante-${Date.now()}.jpg`;
  const normalizedFileName = /\.(jpe?g|png|webp)$/i.test(safeBaseName)
    ? safeBaseName
    : `${safeBaseName}.jpg`;

  return {
    fileName: normalizedFileName,
    mimeType: 'image/jpeg',
    sizeBytes: estimatedBytes,
    dataUrl: compressed,
  };
}

