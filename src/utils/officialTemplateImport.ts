import { analyzeTemplateDocument } from '../services/geminiService';
import { TechnicalSheetTemplate } from '../types';
import { sanitizeTemplateHtml } from './technicalSheetTemplate';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('No se pudo leer el contenido del archivo.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Error al leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Error al leer el archivo de texto.'));
    reader.readAsText(file, 'utf-8');
  });
}

/**
 * Procesa e importa un modelo oficial de ficha técnica (PDF, imagen o HTML)
 * devolviendo una TechnicalSheetTemplate lista para activar y previsualizar al instante.
 */
export async function importOfficialTechnicalSheetFile(
  file: File,
  schoolName: string
): Promise<TechnicalSheetTemplate> {
  if (file.size > 12 * 1024 * 1024) {
    throw new Error(
      'El archivo supera el límite recomendado de 12 MB. Comprime el PDF o la imagen e inténtalo de nuevo.'
    );
  }

  const lower = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
  const isImage =
    file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower);
  const isHtml =
    file.type === 'text/html' ||
    lower.endsWith('.html') ||
    lower.endsWith('.htm');

  if (!isPdf && !isImage && !isHtml) {
    throw new Error(
      'Formato no admitido. Adjunta un archivo PDF o imagen (JPG, PNG, WEBP).'
    );
  }

  if (isHtml) {
    const rawHtml = await readFileAsText(file);
    const cleanHtml = sanitizeTemplateHtml(rawHtml);
    return {
      name: file.name.replace(/\.[^.]+$/, '') || 'Ficha técnica importada',
      sourceFileName: file.name,
      updatedAt: new Date().toISOString(),
      html: cleanHtml,
      isCustom: true,
      useStandard: false,
    };
  }

  const fileBase64 = await readFileAsBase64(file);
  const mimeType = isPdf ? 'application/pdf' : file.type || 'image/jpeg';

  const result = await analyzeTemplateDocument({
    fileName: file.name,
    mimeType,
    fileBase64,
    schoolName,
  });

  return {
    name:
      result.templateName ||
      file.name.replace(/\.[^.]+$/, '') ||
      'Ficha técnica importada',
    sourceFileName: file.name,
    updatedAt: new Date().toISOString(),
    html: sanitizeTemplateHtml(result.html),
    isCustom: true,
    useStandard: false,
  };
}
