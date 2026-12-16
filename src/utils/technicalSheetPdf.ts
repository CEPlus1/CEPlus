import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { sanitizeExportSlug, triggerBrowserDownload } from './menuExport';

export const A4_PORTRAIT_WIDTH_MM = 210;
export const A4_PORTRAIT_HEIGHT_MM = 297;
export const A4_PORTRAIT_MARGIN_MM = 10;
export const A4_PORTRAIT_PRINT_WIDTH_MM =
  A4_PORTRAIT_WIDTH_MM - A4_PORTRAIT_MARGIN_MM * 2; // 190 mm
export const A4_PORTRAIT_PRINT_HEIGHT_MM =
  A4_PORTRAIT_HEIGHT_MM - A4_PORTRAIT_MARGIN_MM * 2; // 277 mm
export const A4_PORTRAIT_RENDER_WIDTH_PX = 794; // 210mm @ 96dpi

export interface A4PortraitPageSlice {
  sourceY: number;
  sourceHeight: number;
  destXMm: number;
  destYMm: number;
  destWidthMm: number;
  destHeightMm: number;
}

export interface A4PortraitLayoutPlan {
  pageCount: number;
  slices: A4PortraitPageSlice[];
}

/**
 * Calcula cómo colocar un lienzo rasterizado en hojas A4 verticales (210×297 mm)
 * con márgenes limpios y sin cortes innecesarios:
 * - Si el contenido cabe en 1 página (o excede hasta un 18%), se ajusta
 *   proporcionalmente a 1 sola hoja A4 vertical centrada.
 * - Si supera ese umbral, se divide en páginas A4 verticales sucesivas.
 */
export function computeA4PortraitLayout(
  canvasWidth: number,
  canvasHeight: number
): A4PortraitLayoutPlan {
  const safeW = Math.max(1, Math.round(canvasWidth));
  const safeH = Math.max(1, Math.round(canvasHeight));

  const naturalHeightMm = (safeH * A4_PORTRAIT_PRINT_WIDTH_MM) / safeW;

  // Caso 1: cabe íntegramente en una página A4 vertical a ancho útil completo
  if (naturalHeightMm <= A4_PORTRAIT_PRINT_HEIGHT_MM) {
    return {
      pageCount: 1,
      slices: [
        {
          sourceY: 0,
          sourceHeight: safeH,
          destXMm: A4_PORTRAIT_MARGIN_MM,
          destYMm: A4_PORTRAIT_MARGIN_MM,
          destWidthMm: A4_PORTRAIT_PRINT_WIDTH_MM,
          destHeightMm: naturalHeightMm,
        },
      ],
    };
  }

  // Caso 2: desbordamiento ligero (<= 18% de una página) -> ajustar en 1 sola A4 sin cortes
  if (naturalHeightMm <= A4_PORTRAIT_PRINT_HEIGHT_MM * 1.18) {
    const fittedWidthMm = (safeW * A4_PORTRAIT_PRINT_HEIGHT_MM) / safeH;
    const centeredXMm = (A4_PORTRAIT_WIDTH_MM - fittedWidthMm) / 2;
    return {
      pageCount: 1,
      slices: [
        {
          sourceY: 0,
          sourceHeight: safeH,
          destXMm: centeredXMm,
          destYMm: A4_PORTRAIT_MARGIN_MM,
          destWidthMm: fittedWidthMm,
          destHeightMm: A4_PORTRAIT_PRINT_HEIGHT_MM,
        },
      ],
    };
  }

  // Caso 3: documento largo -> dividir limpiamente en múltiples páginas A4 verticales
  const pxPerPage = Math.max(
    1,
    Math.floor((A4_PORTRAIT_PRINT_HEIGHT_MM * safeW) / A4_PORTRAIT_PRINT_WIDTH_MM)
  );
  const slices: A4PortraitPageSlice[] = [];
  let offsetY = 0;

  while (offsetY < safeH) {
    const remaining = safeH - offsetY;
    const sliceH = Math.min(pxPerPage, remaining);
    const destHeightMm = (sliceH * A4_PORTRAIT_PRINT_WIDTH_MM) / safeW;

    slices.push({
      sourceY: offsetY,
      sourceHeight: sliceH,
      destXMm: A4_PORTRAIT_MARGIN_MM,
      destYMm: A4_PORTRAIT_MARGIN_MM,
      destWidthMm: A4_PORTRAIT_PRINT_WIDTH_MM,
      destHeightMm,
    });

    offsetY += sliceH;
  }

  return {
    pageCount: slices.length,
    slices,
  };
}

/**
 * Busca una línea horizontal limpia (preferentemente blanca/homogénea) cerca del
 * punto de corte entre páginas para evitar partir líneas de texto o filas de tabla.
 */
function findCleanBreakY(
  canvas: HTMLCanvasElement,
  targetY: number,
  minY: number,
  searchWindowPx = 72
): number {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return targetY;

  const width = canvas.width;
  const startY = Math.max(minY, targetY - searchWindowPx);
  const endY = Math.min(canvas.height - 1, targetY);
  if (endY <= startY) return targetY;

  const bandHeight = endY - startY + 1;
  const imageData = ctx.getImageData(0, startY, width, bandHeight).data;
  const stepX = Math.max(1, Math.floor(width / 120));

  let bestY = targetY;
  let bestDarkCount = Number.POSITIVE_INFINITY;

  for (let row = bandHeight - 1; row >= 0; row--) {
    let darkCount = 0;
    const rowOffset = row * width * 4;
    for (let x = 0; x < width; x += stepX) {
      const idx = rowOffset + x * 4;
      const r = imageData[idx];
      const g = imageData[idx + 1];
      const b = imageData[idx + 2];
      // Considerar píxeles claramente distintos del blanco de fondo
      if (r < 240 || g < 240 || b < 240) {
        darkCount++;
      }
    }
    if (darkCount === 0) {
      return startY + row;
    }
    if (darkCount < bestDarkCount) {
      bestDarkCount = darkCount;
      bestY = startY + row;
    }
  }

  return bestY;
}

/**
 * Renderiza el HTML de la ficha técnica (plantilla CEPlus o modelo importado)
 * en un iframe aislado sin scripts a ancho A4 vertical y lo rasteriza a 2x.
 */
async function captureTechnicalSheetHtmlToCanvas(
  renderedHtml: string,
  scale = 2
): Promise<HTMLCanvasElement> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = `${A4_PORTRAIT_RENDER_WIDTH_PX}px`;
  iframe.style.height = '1400px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  document.body.appendChild(iframe);

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => resolve(), 3500);
      iframe.onload = () => {
        clearTimeout(timeout);
        resolve();
      };
      iframe.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('No se pudo preparar la vista previa para exportar a PDF.'));
      };
      iframe.srcdoc = renderedHtml;
    });

    const doc = iframe.contentDocument;
    if (!doc || !doc.body) {
      throw new Error('El navegador no permitió generar el documento PDF.');
    }

    // Esperar a que las imágenes (logotipo del centro, iconos, etc.) terminen de cargar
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

    await new Promise((r) => setTimeout(r, 80));

    const sheetEl = doc.querySelector('.sheet') as HTMLElement | null;
    const target = sheetEl ?? doc.body;

    // Ajustar altura del iframe para que todo el contenido quede completamente visible sin recortes
    const measuredHeight = Math.max(
      target.scrollHeight,
      doc.body.scrollHeight,
      doc.documentElement.scrollHeight,
      400
    );
    iframe.style.height = `${measuredHeight + 48}px`;

    await new Promise((r) => setTimeout(r, 40));

    const rect = target.getBoundingClientRect();
    const captureWidth = Math.max(
      Math.round(rect.width),
      target.scrollWidth,
      A4_PORTRAIT_RENDER_WIDTH_PX - 40
    );
    const captureHeight = Math.max(Math.round(rect.height), target.scrollHeight);

    const canvas = await html2canvas(target, {
      scale,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      width: captureWidth,
      height: captureHeight,
      windowWidth: A4_PORTRAIT_RENDER_WIDTH_PX,
      windowHeight: measuredHeight + 48,
      scrollX: 0,
      scrollY: 0,
      logging: false,
    });

    return canvas;
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

/**
 * Construye un documento jsPDF en A4 vertical (210×297 mm) a partir de una imagen
 * PNG/JPEG y su plan de paginación. Función pura reutilizable y verificable en tests.
 */
export function buildA4PortraitPdfFromImageData(params: {
  imageDataUrl: string;
  imageFormat: 'PNG' | 'JPEG';
  widthPx: number;
  heightPx: number;
}): { pdf: jsPDF; pageCount: number; bytes: Uint8Array } {
  const layout = computeA4PortraitLayout(params.widthPx, params.heightPx);
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const first = layout.slices[0];
  pdf.addImage(
    params.imageDataUrl,
    params.imageFormat,
    first.destXMm,
    first.destYMm,
    first.destWidthMm,
    first.destHeightMm,
    undefined,
    'FAST'
  );

  const arrayBuffer = pdf.output('arraybuffer');
  return {
    pdf,
    pageCount: layout.pageCount,
    bytes: new Uint8Array(arrayBuffer),
  };
}

/**
 * Genera y descarga directamente un archivo PDF (.pdf) en formato A4 vertical
 * a partir del HTML renderizado de la ficha técnica (plantilla CEPlus o importada),
 * sin abrir el diálogo de impresión del navegador.
 */
export async function exportTechnicalSheetToPdf(params: {
  renderedHtml: string;
  fileBaseName: string;
  download?: boolean;
}): Promise<{ fileName: string; blob: Blob; pageCount: number }> {
  const canvas = await captureTechnicalSheetHtmlToCanvas(params.renderedHtml, 2);
  const layout = computeA4PortraitLayout(canvas.width, canvas.height);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  if (layout.pageCount === 1) {
    const slice = layout.slices[0];
    const imgDataUrl = canvas.toDataURL('image/png');
    pdf.addImage(
      imgDataUrl,
      'PNG',
      slice.destXMm,
      slice.destYMm,
      slice.destWidthMm,
      slice.destHeightMm,
      undefined,
      'FAST'
    );
  } else {
    // Recorte limpio por páginas buscando filas blancas para no cortar texto
    const maxPxPerPage = Math.max(
      1,
      Math.floor(
        (A4_PORTRAIT_PRINT_HEIGHT_MM * canvas.width) / A4_PORTRAIT_PRINT_WIDTH_MM
      )
    );
    let offsetY = 0;
    let pageIdx = 0;

    while (offsetY < canvas.height) {
      const isLast = offsetY + maxPxPerPage >= canvas.height;
      const rawEndY = Math.min(canvas.height, offsetY + maxPxPerPage);
      const endY = isLast
        ? canvas.height
        : findCleanBreakY(
            canvas,
            rawEndY,
            offsetY + Math.floor(maxPxPerPage * 0.65)
          );
      const sliceHeight = Math.max(1, endY - offsetY);

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeight;
      const pageCtx = pageCanvas.getContext('2d');
      if (pageCtx) {
        pageCtx.fillStyle = '#ffffff';
        pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        pageCtx.drawImage(
          canvas,
          0,
          offsetY,
          canvas.width,
          sliceHeight,
          0,
          0,
          canvas.width,
          sliceHeight
        );
      }

      if (pageIdx > 0) {
        pdf.addPage('a4', 'portrait');
      }

      const destHeightMm =
        (sliceHeight * A4_PORTRAIT_PRINT_WIDTH_MM) / canvas.width;
      const sliceDataUrl = pageCanvas.toDataURL('image/png');
      pdf.addImage(
        sliceDataUrl,
        'PNG',
        A4_PORTRAIT_MARGIN_MM,
        A4_PORTRAIT_MARGIN_MM,
        A4_PORTRAIT_PRINT_WIDTH_MM,
        destHeightMm,
        undefined,
        'FAST'
      );

      offsetY = endY;
      pageIdx++;
    }
  }

  const fileName = `${sanitizeExportSlug(params.fileBaseName)}.pdf`;
  const blob = pdf.output('blob');

  if (params.download !== false) {
    triggerBrowserDownload(blob, fileName);
  }

  return {
    fileName,
    blob,
    pageCount: pdf.getNumberOfPages(),
  };
}
