import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import {
  A4_LANDSCAPE_HEIGHT_PX,
  A4_LANDSCAPE_WIDTH_PX,
} from './menuTemplate';

export interface ExportedMenuAsset {
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg';
  base64: string;
  dataUrl: string;
  sizeBytes: number;
}

export function sanitizeExportSlug(raw: string): string {
  return (
    String(raw ?? 'menu')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'menu-semanal'
  );
}

/**
 * Descarga un archivo en el navegador a partir de un Blob o Data URL de forma segura
 * sin depender de window.open.
 */
export function triggerBrowserDownload(blobOrDataUrl: Blob | string, fileName: string): void {
  const isBlob = blobOrDataUrl instanceof Blob;
  const href = isBlob ? URL.createObjectURL(blobOrDataUrl) : blobOrDataUrl;
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  if (isBlob) {
    setTimeout(() => URL.revokeObjectURL(href), 2000);
  }
}

/**
 * Renderiza el HTML sanitizado del menú dentro de un iframe aislado (sin scripts,
 * exactamente 1123×794 px A4 Landscape) y lo captura en un canvas 2x de alta nitidez.
 */
export async function captureMenuHtmlToCanvas(
  renderedHtml: string,
  scale = 2
): Promise<HTMLCanvasElement> {
  const iframe = document.createElement('iframe');
  // sandbox sin allow-scripts: bloquea cualquier ejecución de JS en plantillas personalizadas
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = `${A4_LANDSCAPE_WIDTH_PX}px`;
  iframe.style.height = `${A4_LANDSCAPE_HEIGHT_PX}px`;
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  document.body.appendChild(iframe);

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => resolve(), 3000);
      iframe.onload = () => {
        clearTimeout(timeout);
        resolve();
      };
      iframe.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('No se pudo cargar la vista de exportación del menú.'));
      };
      iframe.srcdoc = renderedHtml;
    });

    const doc = iframe.contentDocument;
    if (!doc || !doc.body) {
      throw new Error('El navegador no permitió renderizar la hoja A4 para exportar.');
    }

    // Esperar a que las imágenes embebidas (logotipo en Base64) terminen de decodificar
    const images = Array.from(doc.images);
    await Promise.all(
      images.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((res) => {
          img.onload = () => res();
          img.onerror = () => res();
        });
      })
    );

    // Breve espera para asegurar layout completo
    await new Promise((r) => setTimeout(r, 80));

    const target =
      (doc.getElementById('ceplus-a4-sheet') as HTMLElement | null) ?? doc.body;

    // Medir altura real útil de cada celda/bloque de plato para evitar cualquier colapso de height:100% en html2canvas
    const originalInners = Array.from(
      doc.querySelectorAll<HTMLElement>('.dish-cell-inner')
    );
    const measuredInnerHeights = originalInners.map((el) => {
      const parent = el.parentElement;
      if (parent && parent.tagName === 'TD') {
        const cs = doc.defaultView?.getComputedStyle(parent);
        const pt = cs ? parseFloat(cs.paddingTop) || 0 : 0;
        const pb = cs ? parseFloat(cs.paddingBottom) || 0 : 0;
        const avail = Math.max(0, Math.floor(parent.clientHeight - pt - pb));
        if (avail > 0) return avail;
      }
      return Math.floor(el.getBoundingClientRect().height);
    });

    const canvas = await html2canvas(target, {
      scale,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      width: A4_LANDSCAPE_WIDTH_PX,
      height: A4_LANDSCAPE_HEIGHT_PX,
      windowWidth: A4_LANDSCAPE_WIDTH_PX,
      windowHeight: A4_LANDSCAPE_HEIGHT_PX,
      logging: false,
      onclone: (clonedDoc) => {
        clonedDoc.documentElement.classList.add('ceplus-h2c-export');
        const clonedInners = Array.from(
          clonedDoc.querySelectorAll<HTMLElement>('.dish-cell-inner')
        );
        clonedInners.forEach((el, idx) => {
          const h = measuredInnerHeights[idx];
          if (h && h > 0) {
            el.style.height = `${h}px`;
          }
        });
      },
    });

    return canvas;
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

/**
 * Genera una imagen JPG de alta resolución (escala 2x) del menú semanal y opcionalmente la descarga.
 */
export async function exportWeeklyMenuToJpg(params: {
  renderedHtml: string;
  fileBaseName: string;
  download?: boolean;
}): Promise<ExportedMenuAsset> {
  const canvas = await captureMenuHtmlToCanvas(params.renderedHtml, 2);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
  const fileName = `${sanitizeExportSlug(params.fileBaseName)}.jpg`;

  if (params.download !== false) {
    triggerBrowserDownload(dataUrl, fileName);
  }

  return {
    fileName,
    mimeType: 'image/jpeg',
    base64,
    dataUrl,
    sizeBytes: Math.round((base64.length * 3) / 4),
  };
}

/**
 * Genera un documento PDF A4 horizontal de UNA SOLA PÁGINA con alta nitidez y opcionalmente lo descarga.
 */
export async function exportWeeklyMenuToPdf(params: {
  renderedHtml: string;
  fileBaseName: string;
  download?: boolean;
}): Promise<ExportedMenuAsset> {
  const canvas = await captureMenuHtmlToCanvas(params.renderedHtml, 2);
  const imgDataUrl = canvas.toDataURL('image/jpeg', 0.95);

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  // 297mm × 210mm exactos en una sola hoja A4 horizontal
  pdf.addImage(imgDataUrl, 'JPEG', 0, 0, 297, 210, undefined, 'FAST');

  const fileName = `${sanitizeExportSlug(params.fileBaseName)}.pdf`;
  const dataUrl = pdf.output('datauristring');
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

  if (params.download !== false) {
    const blob = pdf.output('blob');
    triggerBrowserDownload(blob, fileName);
  }

  return {
    fileName,
    mimeType: 'application/pdf',
    base64,
    dataUrl,
    sizeBytes: Math.round((base64.length * 3) / 4),
  };
}
