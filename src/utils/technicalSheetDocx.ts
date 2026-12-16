import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { ALLERGENS, Ingredient, Recipe, School } from '../types';
import {
  calculateUnifiedRecipeBreakdown,
  getRecipeAllergens,
} from './calculations';
import {
  FALLBACK_CEPLUS_LOGO_SVG,
  formatKitchenWeight,
  getSchoolTotalDiners,
} from './technicalSheetTemplate';

export interface RasterizedLogoResult {
  bytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

// PNG 1x1 blanco válido como último respaldo binario si no existe canvas ni PNG decodificable
const FALLBACK_1X1_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeUtf8ToBase64(text: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(text, 'utf-8').toString('base64');
  }
  const utf8Bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < utf8Bytes.length; i += 1) {
    binary += String.fromCharCode(utf8Bytes[i]);
  }
  return btoa(binary);
}

/**
 * Convierte cualquier logotipo (Data URL base64 PNG/JPG/WEBP/SVG o URL) en un buffer
 * binario PNG real (Uint8Array) listo para incrustarse nativamente con ImageRun en .docx.
 * Nunca deja enlaces externos ni URLs blob:.
 */
export async function rasterizeLogoToPngBytes(
  logoSource?: string
): Promise<RasterizedLogoResult> {
  const trimmed = typeof logoSource === 'string' ? logoSource.trim() : '';
  const fallbackSvgDataUrl = `data:image/svg+xml;base64,${encodeUtf8ToBase64(FALLBACK_CEPLUS_LOGO_SVG)}`;
  const effectiveSrc = trimmed || fallbackSvgDataUrl;

  // En entorno navegador: renderizar siempre en <canvas> temporal para obtener un PNG binario limpio y proporcionado
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const rasterizeSrc = (src: string): Promise<RasterizedLogoResult> =>
      new Promise((resolve, reject) => {
        const img = new Image();
        if (!src.startsWith('data:')) {
          img.crossOrigin = 'anonymous';
        }
        img.onload = () => {
          try {
            const boxSize = 220;
            const padding = 14;
            const innerMax = boxSize - padding * 2;
            const natW = Math.max(1, img.naturalWidth || img.width || 120);
            const natH = Math.max(1, img.naturalHeight || img.height || 120);
            const scale = Math.min(innerMax / natW, innerMax / natH);
            const drawW = Math.max(1, Math.round(natW * scale));
            const drawH = Math.max(1, Math.round(natH * scale));
            const offsetX = Math.round((boxSize - drawW) / 2);
            const offsetY = Math.round((boxSize - drawH) / 2);

            const canvas = document.createElement('canvas');
            canvas.width = boxSize;
            canvas.height = boxSize;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('No se pudo inicializar el lienzo para el logotipo.'));
              return;
            }
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, boxSize, boxSize);
            ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

            if (typeof canvas.toBlob === 'function') {
              canvas.toBlob(async (blob) => {
                if (!blob) {
                  reject(new Error('No se pudo exportar el logotipo a PNG.'));
                  return;
                }
                const arrayBuffer = await blob.arrayBuffer();
                resolve({
                  bytes: new Uint8Array(arrayBuffer),
                  widthPx: 56,
                  heightPx: 56,
                });
              }, 'image/png');
            } else {
              const pngUrl = canvas.toDataURL('image/png');
              const base64Part = pngUrl.split(',')[1] || FALLBACK_1X1_PNG_BASE64;
              resolve({
                bytes: base64ToUint8Array(base64Part),
                widthPx: 56,
                heightPx: 56,
              });
            }
          } catch (err) {
            reject(err);
          }
        };
        img.onerror = () => reject(new Error('No se pudo cargar la imagen del logotipo.'));
        img.src = src;
      });

    try {
      return await rasterizeSrc(effectiveSrc);
    } catch {
      if (effectiveSrc !== fallbackSvgDataUrl) {
        try {
          return await rasterizeSrc(fallbackSvgDataUrl);
        } catch {
          // Seguir al respaldo binario directo
        }
      }
    }
  }

  // En Node/tests o si el navegador no soporta canvas: decodificar PNG base64 directo si viene en ese formato
  const pngDataMatch = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (pngDataMatch) {
    return {
      bytes: base64ToUint8Array(pngDataMatch[1]),
      widthPx: 56,
      heightPx: 56,
    };
  }

  return {
    bytes: base64ToUint8Array(FALLBACK_1X1_PNG_BASE64),
    widthPx: 56,
    heightPx: 56,
  };
}

const SLATE_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: 'CBD5E1',
};

const EMERALD_BOTTOM_BORDER = {
  style: BorderStyle.SINGLE,
  size: 12,
  color: '064E3B',
};

const NO_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: 'FFFFFF',
};

function makeCellParagraphs(
  text: string,
  options?: {
    bold?: boolean;
    color?: string;
    sizeHalfPt?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  }
): Paragraph[] {
  const lines = String(text ?? '').split('\n');
  return lines.map(
    (line) =>
      new Paragraph({
        alignment: options?.align ?? AlignmentType.LEFT,
        spacing: { before: 20, after: 20 },
        children: [
          new TextRun({
            text: line,
            bold: options?.bold,
            color: options?.color ?? '0F172A',
            size: options?.sizeHalfPt ?? 19,
            font: 'Calibri',
          }),
        ],
      })
  );
}

/**
 * Construye un archivo Microsoft Word (.docx) nativo en formato binario Uint8Array
 * con el logotipo del colegio incrustado como PNG en la esquina superior izquierda,
 * doble gramaje (1 ración y total del centro) y sin costes.
 */
export async function buildTechnicalSheetDocxBytes(params: {
  recipe: Recipe;
  school: School;
  ingredientsMap: Map<string, Ingredient>;
  logoPngBytes?: Uint8Array;
  logoWidthPx?: number;
  logoHeightPx?: number;
  referenceDate?: Date;
}): Promise<Uint8Array> {
  const { recipe, school, ingredientsMap } = params;

  const logoResult: RasterizedLogoResult = params.logoPngBytes
    ? {
        bytes: params.logoPngBytes,
        widthPx: params.logoWidthPx ?? 56,
        heightPx: params.logoHeightPx ?? 56,
      }
    : await rasterizeLogoToPngBytes(school.logoDataUrl);

  const totalDiners = getSchoolTotalDiners(school);
  const breakdown = calculateUnifiedRecipeBreakdown(
    recipe,
    ingredientsMap,
    school.diners
  );
  const allergenIds = getRecipeAllergens(recipe, ingredientsMap);
  const allergenMap = new Map(ALLERGENS.map((a) => [a.id, a.label]));
  const allergensText =
    allergenIds.length === 0
      ? 'Libre de los 14 alérgenos de declaración obligatoria'
      : allergenIds.map((id) => allergenMap.get(id) ?? id).join(' · ');

  const dateStr = new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(params.referenceDate ?? new Date());

  const schoolCodeLine = [
    school.code ? `Cód. ${school.code}` : '',
    school.city || '',
  ]
    .filter(Boolean)
    .join(' · ') || 'Centro Escolar';

  const totalSchoolGrams = breakdown.lines.reduce(
    (acc, line) => acc + line.unifiedNetGrams * totalDiners,
    0
  );

  // 1. Cabecera con logotipo encuadrado arriba a la izquierda, datos del centro y recuadro de fecha centrado a la derecha
  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: SLATE_BORDER,
      left: SLATE_BORDER,
      right: SLATE_BORDER,
      bottom: EMERALD_BOTTOM_BORDER,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
    },
    rows: [
      new TableRow({
        children: [
          // Celda izquierda fija: logotipo incrustado en PNG
          new TableCell({
            width: { size: 13, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            margins: { top: 100, bottom: 100, left: 120, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [
                  new ImageRun({
                    data: logoResult.bytes,
                    type: 'png',
                    transformation: {
                      width: logoResult.widthPx,
                      height: logoResult.heightPx,
                    },
                  }),
                ],
              }),
            ],
          }),
          // Celda central: nombre del colegio, código/localidad y total de comensales
          new TableCell({
            width: { size: 55, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            margins: { top: 100, bottom: 100, left: 60, right: 100 },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 30 },
                children: [
                  new TextRun({
                    text: school.name,
                    bold: true,
                    color: '0F172A',
                    size: 26,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { before: 0, after: 40 },
                children: [
                  new TextRun({
                    text: schoolCodeLine,
                    color: '475569',
                    size: 18,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: `Comensales del centro: ${totalDiners} raciones`,
                    bold: true,
                    color: '064E3B',
                    size: 19,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          // Celda derecha: título del documento y fecha centrados
          new TableCell({
            width: { size: 32, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            borders: {
              top: SLATE_BORDER,
              bottom: SLATE_BORDER,
              left: SLATE_BORDER,
              right: SLATE_BORDER,
            },
            margins: { top: 100, bottom: 100, left: 100, right: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 50 },
                children: [
                  new TextRun({
                    text: 'FICHA TÉCNICA DE PLATO Y ESCANDALLO',
                    bold: true,
                    color: '064E3B',
                    size: 18,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: `Fecha: ${dateStr}`,
                    bold: true,
                    color: '475569',
                    size: 19,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  // 2. Ficha del plato y metadatos
  const metaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: SLATE_BORDER,
      bottom: SLATE_BORDER,
      left: SLATE_BORDER,
      right: SLATE_BORDER,
      insideHorizontal: SLATE_BORDER,
      insideVertical: SLATE_BORDER,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 22, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            margins: { top: 70, bottom: 70, left: 90, right: 90 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: 'Tipo: ', bold: true, size: 19, color: '334155', font: 'Calibri' }),
                  new TextRun({ text: recipe.course, size: 19, color: '0F172A', font: 'Calibri' }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 28, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            margins: { top: 70, bottom: 70, left: 90, right: 90 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: 'Grupo: ', bold: true, size: 19, color: '334155', font: 'Calibri' }),
                  new TextRun({ text: recipe.mainGroup, size: 19, color: '0F172A', font: 'Calibri' }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 24, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            margins: { top: 70, bottom: 70, left: 90, right: 90 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: 'Técnica: ', bold: true, size: 19, color: '334155', font: 'Calibri' }),
                  new TextRun({ text: recipe.technique, size: 19, color: '0F172A', font: 'Calibri' }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 26, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'ECFDF5' },
            margins: { top: 70, bottom: 70, left: 90, right: 90 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: 'Comensales: ', bold: true, size: 19, color: '064E3B', font: 'Calibri' }),
                  new TextRun({ text: `${totalDiners} raciones`, bold: true, size: 19, color: '064E3B', font: 'Calibri' }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  // 3. Tabla de ingredientes con doble gramaje y SIN costes
  const ingredientRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        new TableCell({
          width: { size: 42, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: 'ECFDF5' },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: makeCellParagraphs('Ingrediente', { bold: true, color: '064E3B', sizeHalfPt: 19 }),
        }),
        new TableCell({
          width: { size: 20, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: 'ECFDF5' },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: makeCellParagraphs('Gramaje (1 ración)', {
            bold: true,
            color: '064E3B',
            sizeHalfPt: 19,
            align: AlignmentType.RIGHT,
          }),
        }),
        new TableCell({
          width: { size: 26, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: 'ECFDF5' },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: makeCellParagraphs(`Total centro (${totalDiners} raciones)`, {
            bold: true,
            color: '064E3B',
            sizeHalfPt: 19,
            align: AlignmentType.RIGHT,
          }),
        }),
        new TableCell({
          width: { size: 12, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: 'ECFDF5' },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: makeCellParagraphs('Merma', {
            bold: true,
            color: '064E3B',
            sizeHalfPt: 19,
            align: AlignmentType.RIGHT,
          }),
        }),
      ],
    }),
    ...breakdown.lines.map(
      (line) =>
        new TableRow({
          children: [
            new TableCell({
              margins: { top: 70, bottom: 70, left: 100, right: 100 },
              children: makeCellParagraphs(
                line.ingredient?.name ?? 'Ingrediente no disponible',
                { sizeHalfPt: 19 }
              ),
            }),
            new TableCell({
              margins: { top: 70, bottom: 70, left: 100, right: 100 },
              children: makeCellParagraphs(`${line.unifiedNetGrams} g`, {
                sizeHalfPt: 19,
                align: AlignmentType.RIGHT,
              }),
            }),
            new TableCell({
              margins: { top: 70, bottom: 70, left: 100, right: 100 },
              children: makeCellParagraphs(
                formatKitchenWeight(line.unifiedNetGrams * totalDiners),
                { bold: true, sizeHalfPt: 19, align: AlignmentType.RIGHT }
              ),
            }),
            new TableCell({
              margins: { top: 70, bottom: 70, left: 100, right: 100 },
              children: makeCellParagraphs(`${Math.round(line.wastePercent)} %`, {
                sizeHalfPt: 19,
                align: AlignmentType.RIGHT,
              }),
            }),
          ],
        })
    ),
    new TableRow({
      children: [
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: makeCellParagraphs('Total neto', { bold: true, sizeHalfPt: 19 }),
        }),
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: makeCellParagraphs(`${breakdown.totalNetGrams} g`, {
            bold: true,
            sizeHalfPt: 19,
            align: AlignmentType.RIGHT,
          }),
        }),
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: makeCellParagraphs(formatKitchenWeight(totalSchoolGrams), {
            bold: true,
            sizeHalfPt: 19,
            align: AlignmentType.RIGHT,
          }),
        }),
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: makeCellParagraphs('—', {
            bold: true,
            sizeHalfPt: 19,
            align: AlignmentType.RIGHT,
          }),
        }),
      ],
    }),
  ];

  const ingredientsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: SLATE_BORDER,
      bottom: SLATE_BORDER,
      left: SLATE_BORDER,
      right: SLATE_BORDER,
      insideHorizontal: SLATE_BORDER,
      insideVertical: SLATE_BORDER,
    },
    rows: ingredientRows,
  });

  // 4. Alérgenos presentes en el plato
  const allergenTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 6, color: 'FCD34D' },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: 'FCD34D' },
      left: { style: BorderStyle.SINGLE, size: 6, color: 'FCD34D' },
      right: { style: BorderStyle.SINGLE, size: 6, color: 'FCD34D' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: 'FFFBEB' },
            margins: { top: 100, bottom: 100, left: 140, right: 140 },
            children: makeCellParagraphs(allergensText, {
              bold: true,
              color: '78350F',
              sizeHalfPt: 20,
            }),
          }),
        ],
      }),
    ],
  });

  // 5. Elaboración y control APPCC en dos columnas
  const elaborationTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: SLATE_BORDER,
      bottom: SLATE_BORDER,
      left: SLATE_BORDER,
      right: SLATE_BORDER,
      insideHorizontal: SLATE_BORDER,
      insideVertical: SLATE_BORDER,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.TOP,
            margins: { top: 100, bottom: 100, left: 120, right: 120 },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 80 },
                children: [
                  new TextRun({
                    text: 'Elaboración paso a paso',
                    bold: true,
                    color: '0F172A',
                    size: 20,
                    font: 'Calibri',
                  }),
                ],
              }),
              ...makeCellParagraphs(recipe.steps || 'Sin pasos registrados.', {
                color: '1E293B',
                sizeHalfPt: 19,
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.TOP,
            margins: { top: 100, bottom: 100, left: 120, right: 120 },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 80 },
                children: [
                  new TextRun({
                    text: 'Puntos críticos APPCC y temperaturas',
                    bold: true,
                    color: '064E3B',
                    size: 20,
                    font: 'Calibri',
                  }),
                ],
              }),
              ...makeCellParagraphs(
                recipe.appccNotes ||
                  'Cocción >= 75 °C. Mantenimiento en caliente >= 65 °C.',
                { color: '1E293B', sizeHalfPt: 19 }
              ),
            ],
          }),
        ],
      }),
    ],
  });

  const sectionHeading = (title: string) =>
    new Paragraph({
      spacing: { before: 200, after: 80 },
      children: [
        new TextRun({
          text: title,
          bold: true,
          color: '064E3B',
          size: 20,
          font: 'Calibri',
        }),
      ],
    });

  const doc = new Document({
    creator: 'CEPlus',
    title: `Ficha Técnica — ${recipe.name}`,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children: [
          headerTable,
          new Paragraph({
            spacing: { before: 180, after: 100 },
            children: [
              new TextRun({
                text: recipe.name,
                bold: true,
                color: '0F172A',
                size: 32,
                font: 'Calibri',
              }),
            ],
          }),
          metaTable,
          sectionHeading('1. ESCANDALLO DE INGREDIENTES'),
          ingredientsTable,
          new Paragraph({
            spacing: { before: 80, after: 60 },
            children: [
              new TextRun({
                text: `Peso neto por ración: ${breakdown.totalNetGrams} g  ·  Total centro (${totalDiners} raciones): ${formatKitchenWeight(totalSchoolGrams)}`,
                bold: true,
                color: '334155',
                size: 18,
                font: 'Calibri',
              }),
            ],
          }),
          sectionHeading(
            '2. ALÉRGENOS PRESENTES EN EL PLATO (REGLAMENTO UE 1169/2011)'
          ),
          allergenTable,
          sectionHeading('3. PROCESO DE ELABORACIÓN Y CONTROL APPCC'),
          elaborationTable,
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 220, after: 0 },
            children: [
              new TextRun({
                text: `CEPlus — Comedores Escolares Plus · Documento técnico oficial · ${school.name}`,
                color: '64748B',
                size: 16,
                font: 'Calibri',
              }),
            ],
          }),
        ],
      },
    ],
  });

  const base64Docx = await Packer.toBase64String(doc);
  return base64ToUint8Array(base64Docx);
}

export async function buildTechnicalSheetDocxBlob(params: {
  recipe: Recipe;
  school: School;
  ingredientsMap: Map<string, Ingredient>;
  referenceDate?: Date;
}): Promise<Blob> {
  const bytes = await buildTechnicalSheetDocxBytes(params);
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  return new Blob([safeCopy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
