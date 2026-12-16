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
import { School, SupplierOrderGroup } from '../types';
import { formatEuro, formatNumber } from './calculations';
import { rasterizeLogoToPngBytes } from './technicalSheetDocx';

const SLATE_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: 'CBD5E1',
};

const EMERALD_BORDER = {
  style: BorderStyle.SINGLE,
  size: 8,
  color: '065F46',
};

const NO_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: 'FFFFFF',
};

export interface SupplierOrderDocxParams {
  school: School;
  group: SupplierOrderGroup;
  weekRangeLabel: string;
  monthTitle: string;
  mondayKey: string;
  schoolDaysCount: number;
  totalDiners: number;
  issueDate?: Date;
}

function formatIssueDateEs(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function buildSupplierOrderDocxFilename(
  supplierName: string,
  mondayKey: string
): string {
  const safeSupplier = supplierName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const safeWeek = (mondayKey || new Date().toISOString().slice(0, 10))
    .replace(/[^a-z0-9-]+/gi, '-');
  return `pedido-${safeSupplier || 'proveedor'}-${safeWeek}.docx`;
}

/**
 * Genera un documento Microsoft Word (.docx) nativo con el pedido individual
 * de un proveedor, incluyendo el logotipo del colegio incrustado como PNG binario,
 * semana de entrega, tabla de productos con "Peso necesario" y subtotal del pedido.
 */
export async function buildSupplierOrderDocxBytes(
  params: SupplierOrderDocxParams
): Promise<Uint8Array> {
  const {
    school,
    group,
    weekRangeLabel,
    monthTitle,
    schoolDaysCount,
    totalDiners,
  } = params;
  const issueDateStr = formatIssueDateEs(params.issueDate ?? new Date());
  const logo = await rasterizeLogoToPngBytes(school.logoDataUrl);

  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
      bottom: EMERALD_BORDER,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 14, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 80, bottom: 140, left: 0, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new ImageRun({
                    type: 'png',
                    data: logo.bytes,
                    transformation: {
                      width: logo.widthPx,
                      height: logo.heightPx,
                    },
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 54, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 80, bottom: 140, left: 60, right: 120 },
            children: [
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  new TextRun({
                    text: 'PEDIDO A PROVEEDOR',
                    bold: true,
                    size: 26,
                    color: '064E3B',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: school.name,
                    bold: true,
                    size: 22,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: [
                      school.code ? `Cód. ${school.code}` : '',
                      school.city || '',
                    ]
                      .filter(Boolean)
                      .join(' · '),
                    size: 18,
                    color: '475569',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 32, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: {
              type: ShadingType.CLEAR,
              color: 'auto',
              fill: 'F8FAFC',
            },
            borders: {
              top: SLATE_BORDER,
              bottom: SLATE_BORDER,
              left: SLATE_BORDER,
              right: SLATE_BORDER,
            },
            margins: { top: 90, bottom: 90, left: 120, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 40 },
                children: [
                  new TextRun({
                    text: 'SEMANA DE PEDIDO',
                    bold: true,
                    size: 16,
                    color: '64748B',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: weekRangeLabel,
                    bold: true,
                    size: 20,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `${monthTitle} · Emitido ${issueDateStr}`,
                    size: 16,
                    color: '475569',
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

  const supplierMetaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: SLATE_BORDER,
      bottom: SLATE_BORDER,
      left: SLATE_BORDER,
      right: SLATE_BORDER,
      insideHorizontal: NO_BORDER,
      insideVertical: SLATE_BORDER,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 58, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F0FDF4' },
            margins: { top: 100, bottom: 100, left: 140, right: 140 },
            children: [
              new Paragraph({
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: 'PROVEEDOR',
                    bold: true,
                    size: 16,
                    color: '065F46',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: group.supplier,
                    bold: true,
                    size: 24,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 42, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FFFFFF' },
            margins: { top: 100, bottom: 100, left: 140, right: 140 },
            children: [
              new Paragraph({
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: 'RESUMEN DEL PEDIDO',
                    bold: true,
                    size: 16,
                    color: '64748B',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `${group.items.length} artículo${group.items.length === 1 ? '' : 's'} · ${schoolDaysCount} día${schoolDaysCount === 1 ? '' : 's'} lectivo${schoolDaysCount === 1 ? '' : 's'} · ${totalDiners} comensales`,
                    size: 18,
                    color: '334155',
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

  const itemRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: '064E3B' },
          margins: { top: 90, bottom: 90, left: 120, right: 100 },
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: 'Producto / Artículo',
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  font: 'Calibri',
                }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: 22, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: '064E3B' },
          margins: { top: 90, bottom: 90, left: 100, right: 100 },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: 'Peso necesario',
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  font: 'Calibri',
                }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: 14, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: '064E3B' },
          margins: { top: 90, bottom: 90, left: 80, right: 80 },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: 'Precio unit.',
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  font: 'Calibri',
                }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: 14, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: '064E3B' },
          margins: { top: 90, bottom: 90, left: 80, right: 120 },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: 'Importe est.',
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  font: 'Calibri',
                }),
              ],
            }),
          ],
        }),
      ],
    }),
    ...group.items.map((item, idx) => {
      const fill = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      const tags: string[] = [];
      if (item.ingredient.isLocal) tags.push('Km 0');
      if (item.ingredient.isOrganic) tags.push('Eco');
      const productLabel =
        tags.length > 0
          ? `${item.ingredient.name} (${tags.join(' · ')})`
          : item.ingredient.name;

      return new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill },
            margins: { top: 80, bottom: 80, left: 120, right: 100 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: productLabel,
                    size: 19,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${formatNumber(item.totalGrossUnits, 2)} ${item.ingredient.unit}`,
                    bold: true,
                    size: 19,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill },
            margins: { top: 80, bottom: 80, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${formatEuro(item.ingredient.pricePerUnit)}/${item.ingredient.unit}`,
                    size: 18,
                    color: '475569',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill },
            margins: { top: 80, bottom: 80, left: 80, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: formatEuro(item.estimatedCost),
                    bold: true,
                    size: 19,
                    color: '065F46',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        ],
      });
    }),
    new TableRow({
      children: [
        new TableCell({
          columnSpan: 3,
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'ECFDF5' },
          margins: { top: 100, bottom: 100, left: 120, right: 100 },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: `SUBTOTAL PEDIDO — ${group.supplier.toUpperCase()}`,
                  bold: true,
                  size: 19,
                  color: '064E3B',
                  font: 'Calibri',
                }),
              ],
            }),
          ],
        }),
        new TableCell({
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'ECFDF5' },
          margins: { top: 100, bottom: 100, left: 80, right: 120 },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: formatEuro(group.subtotalCost),
                  bold: true,
                  size: 21,
                  color: '064E3B',
                  font: 'Calibri',
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  ];

  const itemsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: SLATE_BORDER,
      bottom: SLATE_BORDER,
      left: SLATE_BORDER,
      right: SLATE_BORDER,
      insideHorizontal: SLATE_BORDER,
      insideVertical: SLATE_BORDER,
    },
    rows: itemRows,
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 720,
              right: 720,
              bottom: 720,
              left: 720,
            },
          },
        },
        children: [
          headerTable,
          new Paragraph({ text: '', spacing: { after: 180 } }),
          supplierMetaTable,
          new Paragraph({ text: '', spacing: { after: 180 } }),
          itemsTable,
          new Paragraph({
            spacing: { before: 220 },
            children: [
              new TextRun({
                text: 'Nota: Las cantidades indicadas en «Peso necesario» corresponden al peso bruto total a entregar para los días lectivos de la semana seleccionada.',
                italics: true,
                size: 17,
                color: '64748B',
                font: 'Calibri',
              }),
            ],
          }),
        ],
      },
    ],
  });

  const base64 = await Packer.toBase64String(doc);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function downloadSupplierOrderDocx(
  params: SupplierOrderDocxParams
): Promise<string> {
  const bytes = await buildSupplierOrderDocxBytes(params);
  const filename = buildSupplierOrderDocxFilename(
    params.group.supplier,
    params.mondayKey
  );

  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
