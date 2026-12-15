export type MenuFormatId =
  | 'multicolor'
  | 'clasico-recto'
  | 'tarjetas-modernas'
  | 'editorial-natural';

export interface MenuFormatOption {
  id: MenuFormatId;
  code: string;
  name: string;
  swatches: [string, string, string, string];
  cornerStyle: 'rounded' | 'square' | 'cards' | 'editorial';
}

export const DEFAULT_MENU_FORMAT_ID: MenuFormatId = 'multicolor';

export const MENU_FORMAT_OPTIONS: MenuFormatOption[] = [
  {
    id: 'multicolor',
    code: '1',
    name: 'TurboBrócoli',
    swatches: ['#059669', '#0284c7', '#ea580c', '#7c3aed'],
    cornerStyle: 'rounded',
  },
  {
    id: 'clasico-recto',
    code: '2',
    name: 'Capitán Tomate',
    swatches: ['#1e3a5f', '#334155', '#cbd5e1', '#f8fafc'],
    cornerStyle: 'square',
  },
  {
    id: 'tarjetas-modernas',
    code: '3',
    name: 'NitroPlátano',
    swatches: ['#a7f3d0', '#bae6fd', '#fed7aa', '#ddd6fe'],
    cornerStyle: 'cards',
  },
  {
    id: 'editorial-natural',
    code: '4',
    name: 'Súper Zanahoria',
    swatches: ['#4d6b3c', '#b85d3b', '#e8dcc8', '#fbf8f1'],
    cornerStyle: 'editorial',
  },
];

export function getMenuFormatOption(formatId: MenuFormatId): MenuFormatOption {
  return (
    MENU_FORMAT_OPTIONS.find((item) => item.id === formatId) ??
    MENU_FORMAT_OPTIONS[0]
  );
}

/**
 * FORMATO 1 — TurboBrócoli (Multicolor Escolar)
 * - Esquina superior izquierda: logotipo del centro libre de textos + personaje SuperThings TurboBrócoli con etiqueta cómic.
 * - Cabeceras de días en 5 colores distintos y armoniosos con fecha integrada.
 * - Ilustraciones cartoon expresivas de 50px para Primero, Segundo y Postre.
 */
const TEMPLATE_MULTICOLOR_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Menú Semanal — {{nombre_colegio}} — {{rango_fechas}}</title>
<style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body {
    margin: 0; padding: 0; width: 1123px; height: 794px; overflow: hidden;
    background: #ffffff;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    color: #0f172a;
  }
  .menu-page {
    width: 1123px; height: 794px; padding: 14px 22px 12px 22px;
    display: flex; flex-direction: column; justify-content: space-between;
    background: #ffffff;
  }
  .menu-header {
    display: flex; align-items: stretch; justify-content: space-between; gap: 12px;
    padding: 9px 13px;
    background: linear-gradient(135deg, #f0fdf4 0%, #f8fafc 50%, #eff6ff 100%);
    border: 1.5px solid #cbd5e1;
    border-radius: 14px;
    flex-shrink: 0;
  }
  .brand-col {
    flex: 0 0 272px; width: 272px;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 6px;
    min-width: 0;
  }
  .logo-only-frame {
    width: 100%; height: 62px;
    background: #ffffff;
    border: 1.5px solid #d1fae5;
    border-radius: 12px;
    display: flex; align-items: center; justify-content: center;
    padding: 5px 14px;
    box-shadow: 0 2px 6px rgba(15, 41, 66, 0.05);
  }
  .logo-only-frame img, .logo-only-frame svg {
    max-width: 220px !important;
    max-height: 50px !important;
    width: auto; height: auto;
    object-fit: contain; display: block;
  }
  .hero-mascot-slot {
    width: 100%; height: 68px;
    display: flex; align-items: stretch; justify-content: center;
  }
  .allergen-legend-slot {
    flex: 1 1 auto; min-width: 0; display: flex; align-items: stretch;
  }
  .calendar-slot {
    flex: 0 0 auto; display: flex; align-items: center;
  }
  .menu-grid-wrap {
    flex: 1; min-height: 0; margin: 10px 0 8px 0;
    display: flex; flex-direction: column;
  }
  .menu-table-shell {
    flex: 1; min-height: 0;
    border-radius: 12px; overflow: hidden;
    border: 1.5px solid #cbd5e1;
    background: #ffffff;
    box-shadow: 0 2px 10px rgba(15, 41, 66, 0.05);
    display: flex; flex-direction: column;
  }
  table.ceplus-menu-table {
    width: 100%; height: 100%; table-layout: fixed;
    border-collapse: collapse; border-spacing: 0; background: #ffffff;
  }
  table.ceplus-menu-table thead th {
    padding: 10px 8px; text-align: center; vertical-align: middle;
    color: #ffffff;
    border-right: 1px solid rgba(255, 255, 255, 0.24);
    border-bottom: 1.5px solid rgba(15, 23, 42, 0.1);
  }
  table.ceplus-menu-table thead th:last-child { border-right: 0; }
  table.ceplus-menu-table thead th.course-corner-th {
    background: linear-gradient(180deg, #1e293b 0%, #0f172a 100%);
    font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em;
    text-transform: uppercase; color: #e2e8f0;
  }
  table.ceplus-menu-table thead th.day-th-lunes {
    background: linear-gradient(180deg, #10b981 0%, #059669 100%);
  }
  table.ceplus-menu-table thead th.day-th-martes {
    background: linear-gradient(180deg, #0ea5e9 0%, #0284c7 100%);
  }
  table.ceplus-menu-table thead th.day-th-miercoles {
    background: linear-gradient(180deg, #f97316 0%, #ea580c 100%);
  }
  table.ceplus-menu-table thead th.day-th-jueves {
    background: linear-gradient(180deg, #8b5cf6 0%, #7c3aed 100%);
  }
  table.ceplus-menu-table thead th.day-th-viernes {
    background: linear-gradient(180deg, #14b8a6 0%, #0d9488 100%);
  }
  .day-header-text {
    display: inline-block; font-size: 13px; line-height: 1.2;
    font-weight: 800; color: #ffffff; letter-spacing: 0.01em; white-space: nowrap;
  }
  table.ceplus-menu-table tbody tr { height: 33.333%; }
  table.ceplus-menu-table tbody th.course-col-cell {
    padding: 8px 6px; vertical-align: middle; text-align: center;
    border-right: 1.5px solid #dbe4ee; border-bottom: 1px solid #dbe4ee;
    font-weight: 800;
  }
  table.ceplus-menu-table tbody tr:last-child th.course-col-cell,
  table.ceplus-menu-table tbody tr:last-child td.dish-cell { border-bottom: 0; }
  th.course-col-primero { background: linear-gradient(135deg, #ecfdf5 0%, #dcfce7 100%); }
  th.course-col-segundo { background: linear-gradient(135deg, #eff6ff 0%, #e0f2fe 100%); }
  th.course-col-postre  { background: linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%); }
  .course-pill-card {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 5px; padding: 8px 5px; border-radius: 11px;
  }
  .course-col-primero .course-pill-card {
    background: rgba(255, 255, 255, 0.85); border: 1px solid #a7f3d0; color: #065f46;
  }
  .course-col-segundo .course-pill-card {
    background: rgba(255, 255, 255, 0.85); border: 1px solid #bae6fd; color: #075985;
  }
  .course-col-postre .course-pill-card {
    background: rgba(255, 255, 255, 0.85); border: 1px solid #fed7aa; color: #9a3412;
  }
  .course-pill-icon { display: flex; align-items: center; justify-content: center; line-height: 0; }
  .course-pill-icon svg { width: 50px !important; height: 50px !important; display: block; }
  .course-pill-name {
    display: block; font-size: 11px; line-height: 1.15;
    font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase;
  }
  table.ceplus-menu-table tbody td.dish-cell {
    height: 1px;
    padding: 10px 11px 8px 11px; vertical-align: top;
    border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0;
    background: #ffffff;
  }
  table.ceplus-menu-table tbody tr.course-row-segundo td.dish-cell { background: #f8fafc; }
  table.ceplus-menu-table tbody td:last-child { border-right: 0; }
  .dish-title {
    font-size: 13px; font-weight: 600; line-height: 1.34;
    color: #0f172a; word-wrap: break-word; text-align: center;
  }
  .dish-title.empty { color: #94a3b8; font-weight: 400; font-style: italic; }
  .dish-allergens-row {
    margin-top: auto; padding-top: 6px; padding-bottom: 2px;
    display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px;
  }
  .dish-allergen-icon { display: inline-block; width: 19px; height: 19px; line-height: 0; }
  table.ceplus-menu-table tbody td.ceplus-holiday-cell {
    background: #fffbeb !important; vertical-align: middle !important;
    text-align: center !important; border-right: 1px solid #e2e8f0;
    border-bottom: 0 !important; padding: 14px 10px;
  }
  table.ceplus-menu-table tbody td.ceplus-holiday-no-lectivo { background: #f1f5f9 !important; }
  .ceplus-holiday-box {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 26px 12px; border-radius: 12px; border: 1.5px dashed #d97706;
    background: #fef3c7; color: #92400e;
  }
  .ceplus-holiday-no-lectivo .ceplus-holiday-box {
    border-color: #64748b; background: #e2e8f0; color: #334155;
  }
  .ceplus-holiday-title { font-size: 16px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
  .ceplus-holiday-reason { margin-top: 8px; font-size: 12px; font-weight: 600; line-height: 1.35; }
  .ceplus-holiday-sub { margin-top: 6px; font-size: 10.5px; opacity: 0.85; }
  .menu-footer {
    border-top: 1px solid #dbe4ee; padding-top: 6px;
    display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-shrink: 0;
  }
  .footer-notes-row { font-size: 10px; line-height: 1.35; color: #475569; font-weight: 500; }
  .footer-accent-col { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .footer-brand-tag { font-size: 9.5px; font-weight: 700; color: #0f766e; white-space: nowrap; }
</style>
</head>
<body>
  <div id="ceplus-a4-sheet" class="menu-page" data-menu-format="multicolor">
    <header class="menu-header">
      <div class="brand-col">
        <div class="logo-only-frame">{{logo_colegio}}</div>
        <div class="hero-mascot-slot">{{personaje_formato}}</div>
      </div>
      <div class="allergen-legend-slot">{{leyenda_alergenos_visual}}</div>
      <div class="calendar-slot">{{mini_calendario}}</div>
    </header>
    <main class="menu-grid-wrap">
      <div class="menu-table-shell">
        <table class="ceplus-menu-table">
          <colgroup>
            <col style="width:11.5%" />
            <col style="width:17.7%" />
            <col style="width:17.7%" />
            <col style="width:17.7%" />
            <col style="width:17.7%" />
            <col style="width:17.7%" />
          </colgroup>
          <thead>
            <tr>
              <th class="course-corner-th">Platos</th>
              <th class="day-th-lunes"><span class="day-header-text">Lunes {{lunes_fecha}}</span></th>
              <th class="day-th-martes"><span class="day-header-text">Martes {{martes_fecha}}</span></th>
              <th class="day-th-miercoles"><span class="day-header-text">Miércoles {{miercoles_fecha}}</span></th>
              <th class="day-th-jueves"><span class="day-header-text">Jueves {{jueves_fecha}}</span></th>
              <th class="day-th-viernes"><span class="day-header-text">Viernes {{viernes_fecha}}</span></th>
            </tr>
          </thead>
          <tbody>
            {{filas_menu_semanal}}
          </tbody>
        </table>
      </div>
    </main>
    <footer class="menu-footer">
      <div class="footer-notes-row">{{notas_pie}}</div>
      <div class="footer-accent-col">
        {{adorno_pie}}
        <span class="footer-brand-tag">Menú saludable · CEPlus</span>
      </div>
    </footer>
  </div>
</body>
</html>`;

/**
 * FORMATO 2 — Capitán Tomate (Clásico Recto)
 * - Diseño institucional, limpio y estructurado con border-radius: 0 en TODOS los contenedores.
 * - Personaje SuperThings Capitán Tomate con etiqueta cómic angular + ilustraciones cartoon de 50px.
 */
const TEMPLATE_CLASICO_RECTO_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Menú Semanal — {{nombre_colegio}} — {{rango_fechas}}</title>
<style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body {
    margin: 0; padding: 0; width: 1123px; height: 794px; overflow: hidden;
    background: #ffffff;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    color: #0f172a;
  }
  .menu-page {
    width: 1123px; height: 794px; padding: 14px 22px 12px 22px;
    display: flex; flex-direction: column; justify-content: space-between;
    background: #ffffff;
  }
  .menu-page, .menu-page * {
    border-radius: 0 !important;
  }
  .menu-header {
    display: flex; align-items: stretch; justify-content: space-between; gap: 12px;
    padding: 9px 13px;
    background: #f8fafc;
    border: 1.5px solid #1e3a5f;
    border-top: 4px solid #1e3a5f;
    flex-shrink: 0;
  }
  .brand-col {
    flex: 0 0 272px; width: 272px;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 6px;
    min-width: 0;
  }
  .logo-only-frame {
    width: 100%; height: 62px;
    background: #ffffff;
    border: 1px solid #cbd5e1;
    display: flex; align-items: center; justify-content: center;
    padding: 5px 14px;
  }
  .logo-only-frame img, .logo-only-frame svg {
    max-width: 220px !important;
    max-height: 50px !important;
    width: auto; height: auto;
    object-fit: contain; display: block;
  }
  .hero-mascot-slot {
    width: 100%; height: 68px;
    display: flex; align-items: stretch; justify-content: center;
  }
  .menu-page .ceplus-hero-banner {
    border: 1px solid #94a3b8 !important;
  }
  .allergen-legend-slot {
    flex: 1 1 auto; min-width: 0; display: flex; align-items: stretch;
  }
  .calendar-slot {
    flex: 0 0 auto; display: flex; align-items: center;
  }
  .menu-page .ceplus-header-allergens {
    border: 1px solid #94a3b8 !important;
    box-shadow: none !important;
    border-radius: 0 !important;
  }
  .menu-page .ceplus-header-allergens .hl-title {
    color: #1e3a5f !important;
  }
  .menu-page .ceplus-header-allergens .hl-item-active {
    background: #eff6ff !important;
    border-color: #93c5fd !important;
  }
  .menu-page .ceplus-header-allergens .hl-item-active .hl-name {
    color: #1e3a5f !important;
  }
  .menu-page .ceplus-mini-cal {
    border: 1px solid #94a3b8 !important;
    box-shadow: none !important;
    border-radius: 0 !important;
  }
  .menu-page .ceplus-mini-cal .mc-chip.mc-day-selected,
  .menu-page .ceplus-mini-cal .mc-legend-week .mc-dot {
    background: #1e3a5f !important;
  }
  .menu-page .ceplus-mini-cal .mc-range-caption {
    background: #f1f5f9 !important;
    border-color: #94a3b8 !important;
    color: #1e3a5f !important;
  }
  .menu-grid-wrap {
    flex: 1; min-height: 0; margin: 10px 0 8px 0;
    display: flex; flex-direction: column;
  }
  .menu-table-shell {
    flex: 1; min-height: 0;
    border: 2px solid #1e3a5f;
    background: #ffffff;
    display: flex; flex-direction: column;
  }
  table.ceplus-menu-table {
    width: 100%; height: 100%; table-layout: fixed;
    border-collapse: collapse; border-spacing: 0; background: #ffffff;
  }
  table.ceplus-menu-table thead th {
    padding: 10px 8px; text-align: center; vertical-align: middle;
    color: #ffffff;
    background: #1e3a5f;
    border-right: 1px solid #47688f;
    border-bottom: 2px solid #0f2540;
  }
  table.ceplus-menu-table thead th:last-child { border-right: 0; }
  table.ceplus-menu-table thead th.course-corner-th {
    background: #0f2540;
    font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em;
    text-transform: uppercase; color: #cbd5e1;
  }
  .day-header-text {
    display: inline-block; font-size: 13px; line-height: 1.2;
    font-weight: 800; color: #ffffff; letter-spacing: 0.02em; white-space: nowrap;
  }
  table.ceplus-menu-table tbody tr { height: 33.333%; }
  table.ceplus-menu-table tbody th.course-col-cell {
    padding: 8px 6px; vertical-align: middle; text-align: center;
    background: #f1f5f9;
    border-right: 1.5px solid #1e3a5f;
    border-bottom: 1px solid #94a3b8;
    font-weight: 800;
  }
  table.ceplus-menu-table tbody tr.course-row-segundo th.course-col-cell {
    background: #e2e8f0;
  }
  table.ceplus-menu-table tbody tr:last-child th.course-col-cell,
  table.ceplus-menu-table tbody tr:last-child td.dish-cell { border-bottom: 0; }
  .course-pill-card {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 5px; padding: 7px 5px;
    background: #ffffff;
    border: 1px solid #94a3b8;
    color: #1e3a5f;
  }
  .course-pill-icon { display: flex; align-items: center; justify-content: center; line-height: 0; }
  .course-pill-icon svg { width: 50px !important; height: 50px !important; display: block; }
  .course-pill-name {
    display: block; font-size: 11px; line-height: 1.15;
    font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase;
  }
  table.ceplus-menu-table tbody td.dish-cell {
    height: 1px;
    padding: 10px 11px 8px 11px; vertical-align: top;
    border-right: 1px solid #94a3b8; border-bottom: 1px solid #94a3b8;
    background: #ffffff;
  }
  table.ceplus-menu-table tbody tr.course-row-segundo td.dish-cell { background: #f8fafc; }
  table.ceplus-menu-table tbody td:last-child { border-right: 0; }
  .dish-title {
    font-size: 13px; font-weight: 600; line-height: 1.34;
    color: #0f172a; word-wrap: break-word; text-align: center;
  }
  .dish-title.empty { color: #94a3b8; font-weight: 400; font-style: italic; }
  .dish-allergens-row {
    margin-top: auto; padding-top: 6px; padding-bottom: 2px;
    display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px;
  }
  .dish-allergen-icon { display: inline-block; width: 19px; height: 19px; line-height: 0; }
  table.ceplus-menu-table tbody td.ceplus-holiday-cell {
    background: #fffbeb !important; vertical-align: middle !important;
    text-align: center !important; border-right: 1px solid #94a3b8;
    border-bottom: 0 !important; padding: 14px 10px;
  }
  table.ceplus-menu-table tbody td.ceplus-holiday-no-lectivo { background: #f1f5f9 !important; }
  .ceplus-holiday-box {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 26px 12px; border: 1.5px solid #b45309;
    background: #fef3c7; color: #78350f;
  }
  .ceplus-holiday-no-lectivo .ceplus-holiday-box {
    border-color: #475569; background: #e2e8f0; color: #1e293b;
  }
  .ceplus-holiday-title { font-size: 16px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
  .ceplus-holiday-reason { margin-top: 8px; font-size: 12px; font-weight: 600; line-height: 1.35; }
  .ceplus-holiday-sub { margin-top: 6px; font-size: 10.5px; opacity: 0.85; }
  .menu-footer {
    border-top: 1.5px solid #1e3a5f; padding-top: 6px;
    display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-shrink: 0;
  }
  .footer-notes-row { font-size: 10px; line-height: 1.35; color: #334155; font-weight: 500; }
  .footer-accent-col { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .footer-brand-tag { font-size: 9.5px; font-weight: 700; color: #1e3a5f; white-space: nowrap; }
</style>
</head>
<body>
  <div id="ceplus-a4-sheet" class="menu-page" data-menu-format="clasico-recto">
    <header class="menu-header">
      <div class="brand-col">
        <div class="logo-only-frame">{{logo_colegio}}</div>
        <div class="hero-mascot-slot">{{personaje_formato}}</div>
      </div>
      <div class="allergen-legend-slot">{{leyenda_alergenos_visual}}</div>
      <div class="calendar-slot">{{mini_calendario}}</div>
    </header>
    <main class="menu-grid-wrap">
      <div class="menu-table-shell">
        <table class="ceplus-menu-table">
          <colgroup>
            <col style="width:11.5%" />
            <col style="width:17.7%" />
            <col style="width:17.7%" />
            <col style="width:17.7%" />
            <col style="width:17.7%" />
            <col style="width:17.7%" />
          </colgroup>
          <thead>
            <tr>
              <th class="course-corner-th">Platos</th>
              <th><span class="day-header-text">Lunes {{lunes_fecha}}</span></th>
              <th><span class="day-header-text">Martes {{martes_fecha}}</span></th>
              <th><span class="day-header-text">Miércoles {{miercoles_fecha}}</span></th>
              <th><span class="day-header-text">Jueves {{jueves_fecha}}</span></th>
              <th><span class="day-header-text">Viernes {{viernes_fecha}}</span></th>
            </tr>
          </thead>
          <tbody>
            {{filas_menu_semanal}}
          </tbody>
        </table>
      </div>
    </main>
    <footer class="menu-footer">
      <div class="footer-notes-row">{{notas_pie}}</div>
      <div class="footer-accent-col">
        {{adorno_pie}}
        <span class="footer-brand-tag">Menú saludable · CEPlus</span>
      </div>
    </footer>
  </div>
</body>
</html>`;

/**
 * FORMATO 3 — NitroPlátano (Tarjetas Modernas · Boletín Infantil)
 * - 5 tarjetas verticales independientes con cabeceras pastel, separadores punteados,
 *   personaje SuperThings NitroPlátano e ilustraciones cartoon expresivas de 44px en cada bloque.
 */
const TEMPLATE_TARJETAS_MODERNAS_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Menú Semanal — {{nombre_colegio}} — {{rango_fechas}}</title>
<style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body {
    margin: 0; padding: 0; width: 1123px; height: 794px; overflow: hidden;
    background: #f6f9fc;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    color: #0f172a;
  }
  .menu-page {
    width: 1123px; height: 794px; padding: 14px 22px 12px 22px;
    display: flex; flex-direction: column; justify-content: space-between;
    background: #f6f9fc;
  }
  .menu-header {
    display: flex; align-items: stretch; justify-content: space-between; gap: 12px;
    padding: 9px 13px;
    background: #ffffff;
    border: 1.5px solid #dbeafe;
    border-radius: 16px;
    box-shadow: 0 3px 10px rgba(15, 23, 42, 0.04);
    flex-shrink: 0;
  }
  .brand-col {
    flex: 0 0 272px; width: 272px;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 6px;
    min-width: 0;
  }
  .logo-only-frame {
    width: 100%; height: 62px;
    background: #f8fafc;
    border: 1.5px solid #e2e8f0;
    border-radius: 14px;
    display: flex; align-items: center; justify-content: center;
    padding: 5px 14px;
  }
  .logo-only-frame img, .logo-only-frame svg {
    max-width: 220px !important;
    max-height: 50px !important;
    width: auto; height: auto;
    object-fit: contain; display: block;
  }
  .hero-mascot-slot {
    width: 100%; height: 68px;
    display: flex; align-items: stretch; justify-content: center;
  }
  .allergen-legend-slot {
    flex: 1 1 auto; min-width: 0; display: flex; align-items: stretch;
  }
  .calendar-slot {
    flex: 0 0 auto; display: flex; align-items: center;
  }
  .cards-grid-wrap {
    flex: 1; min-height: 0; margin: 11px 0 8px 0;
    display: flex; align-items: stretch; justify-content: space-between; gap: 11px;
  }
  .day-card {
    flex: 1 1 0; width: 20%; min-width: 0;
    background: #ffffff;
    border: 1.5px solid #dce6f2;
    border-radius: 16px;
    box-shadow: 0 4px 12px rgba(15, 41, 66, 0.05);
    display: flex; flex-direction: column;
    overflow: hidden;
  }
  .day-card-lunes { border-color: #a7f3d0; }
  .day-card-martes { border-color: #bae6fd; }
  .day-card-miercoles { border-color: #fed7aa; }
  .day-card-jueves { border-color: #ddd6fe; }
  .day-card-viernes { border-color: #99f6e4; }
  .day-card-header {
    padding: 10px 10px 9px 10px;
    text-align: center;
    border-bottom: 1.5px solid rgba(15, 23, 42, 0.06);
    flex-shrink: 0;
  }
  .day-card-lunes .day-card-header { background: #d1fae5; color: #065f46; }
  .day-card-martes .day-card-header { background: #e0f2fe; color: #075985; }
  .day-card-miercoles .day-card-header { background: #ffedd5; color: #9a3412; }
  .day-card-jueves .day-card-header { background: #ede9fe; color: #5b21b6; }
  .day-card-viernes .day-card-header { background: #ccfbf1; color: #115e59; }
  .day-card-name {
    display: block; font-size: 14px; font-weight: 800; line-height: 1.15; letter-spacing: 0.01em;
  }
  .day-card-date {
    display: block; margin-top: 2px; font-size: 11px; font-weight: 700; opacity: 0.85;
  }
  .day-card-body {
    flex: 1; min-height: 0; padding: 4px 11px 8px 11px;
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .card-course-slot {
    flex: 1 1 0; min-height: 0;
    padding: 6px 3px 6px 3px;
    border-bottom: 1.5px dotted #cbd5e1;
    display: flex; flex-direction: column; justify-content: space-between; align-items: center; text-align: center;
  }
  .card-course-slot:last-child {
    border-bottom: 0;
    padding-bottom: 3px;
  }
  .card-course-label {
    display: flex; align-items: center; justify-content: center; gap: 7px;
    font-size: 10.5px; font-weight: 800; letter-spacing: 0.06em;
    text-transform: uppercase; margin-bottom: 2px; flex-shrink: 0;
  }
  .card-course-label svg {
    width: 40px !important; height: 40px !important;
    display: block; flex-shrink: 0;
  }
  .card-course-primero .card-course-label { color: #047857; }
  .card-course-segundo .card-course-label { color: #0369a1; }
  .card-course-postre  .card-course-label { color: #c2410c; }
  .card-course-slot .dish-cell-inner {
    flex: 1 1 auto; height: 100%; min-height: 0; width: 100%;
  }
  .dish-title {
    font-size: 12.5px; font-weight: 600; line-height: 1.3;
    color: #0f172a; word-wrap: break-word; text-align: center;
  }
  .dish-title.empty { color: #94a3b8; font-weight: 400; font-style: italic; }
  .dish-allergens-row {
    margin-top: auto; padding-top: 4px; padding-bottom: 2px;
    display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px;
  }
  .dish-allergen-icon { display: inline-block; width: 19px; height: 19px; line-height: 0; }
  .day-card-holiday-wrap {
    flex: 1; display: flex; align-items: center; justify-content: center; padding: 12px 6px;
  }
  .day-card-holiday-wrap .ceplus-holiday-box {
    width: 100%;
    display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
    padding: 28px 10px; border-radius: 14px; border: 1.5px dashed #d97706;
    background: #fef3c7; color: #92400e;
  }
  .day-card-holiday-no-lectivo .ceplus-holiday-box {
    border-color: #64748b; background: #e2e8f0; color: #334155;
  }
  .ceplus-holiday-title { font-size: 15px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
  .ceplus-holiday-reason { margin-top: 8px; font-size: 12px; font-weight: 600; line-height: 1.35; }
  .ceplus-holiday-sub { margin-top: 6px; font-size: 10.5px; opacity: 0.85; }
  .menu-footer {
    border-top: 1px solid #dbe4ee; padding-top: 6px;
    display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-shrink: 0;
  }
  .footer-notes-row { font-size: 10px; line-height: 1.35; color: #475569; font-weight: 500; }
  .footer-accent-col { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .footer-brand-tag { font-size: 9.5px; font-weight: 700; color: #0f766e; white-space: nowrap; }
</style>
</head>
<body>
  <div id="ceplus-a4-sheet" class="menu-page" data-menu-format="tarjetas-modernas">
    <header class="menu-header">
      <div class="brand-col">
        <div class="logo-only-frame">{{logo_colegio}}</div>
        <div class="hero-mascot-slot">{{personaje_formato}}</div>
      </div>
      <div class="allergen-legend-slot">{{leyenda_alergenos_visual}}</div>
      <div class="calendar-slot">{{mini_calendario}}</div>
    </header>
    <main class="cards-grid-wrap">
      {{tarjetas_menu_semanal}}
    </main>
    <footer class="menu-footer">
      <div class="footer-notes-row">{{notas_pie}}</div>
      <div class="footer-accent-col">
        {{adorno_pie}}
        <span class="footer-brand-tag">Menú saludable · CEPlus</span>
      </div>
    </footer>
  </div>
</body>
</html>`;

/**
 * FORMATO 4 — Súper Zanahoria (Editorial Natural · Cocina Saludable)
 * - Tonos cálidos crema, verde oliva y terracota con marco exterior decorativo fino,
 *   personaje SuperThings Súper Zanahoria e ilustraciones cartoon de 50px en las filas.
 */
const TEMPLATE_EDITORIAL_NATURAL_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Menú Semanal — {{nombre_colegio}} — {{rango_fechas}}</title>
<style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body {
    margin: 0; padding: 0; width: 1123px; height: 794px; overflow: hidden;
    background: #fbf8f1;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    color: #2c241b;
  }
  .menu-page {
    width: 1123px; height: 794px; padding: 11px 14px;
    background: #fbf8f1;
    display: flex;
  }
  .editorial-frame {
    flex: 1; width: 100%; height: 100%;
    border: 1.5px solid #c5b496;
    border-radius: 6px;
    padding: 9px 15px 8px 15px;
    background: #fdfbf6;
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .menu-header {
    display: flex; align-items: stretch; justify-content: space-between; gap: 12px;
    padding: 8px 12px 9px 12px;
    background: #f5efe2;
    border: 1px solid #dfd3bd;
    border-bottom: 2px solid #4d6b3c;
    border-radius: 6px;
    flex-shrink: 0;
  }
  .brand-col {
    flex: 0 0 268px; width: 268px;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 6px;
    min-width: 0;
  }
  .logo-only-frame {
    width: 100%; height: 60px;
    background: #fffdf8;
    border: 1px solid #d6cab4;
    border-radius: 6px;
    display: flex; align-items: center; justify-content: center;
    padding: 5px 14px;
  }
  .logo-only-frame img, .logo-only-frame svg {
    max-width: 216px !important;
    max-height: 48px !important;
    width: auto; height: auto;
    object-fit: contain; display: block;
  }
  .hero-mascot-slot {
    width: 100%; height: 66px;
    display: flex; align-items: stretch; justify-content: center;
  }
  .menu-page .ceplus-hero-banner {
    border: 1px solid #d6cab4 !important;
    border-radius: 6px !important;
  }
  .allergen-legend-slot {
    flex: 1 1 auto; min-width: 0; display: flex; align-items: stretch;
  }
  .calendar-slot {
    flex: 0 0 auto; display: flex; align-items: center;
  }
  .menu-page .ceplus-header-allergens {
    background: #fffdf8 !important;
    border: 1px solid #d6cab4 !important;
    box-shadow: none !important;
  }
  .menu-page .ceplus-header-allergens .hl-top {
    border-bottom-color: #e6dcc8 !important;
  }
  .menu-page .ceplus-header-allergens .hl-title {
    color: #3f5a30 !important;
  }
  .menu-page .ceplus-header-allergens .hl-item-active {
    background: #eef4e8 !important;
    border-color: #9ab386 !important;
  }
  .menu-page .ceplus-header-allergens .hl-item-active .hl-name {
    color: #344c26 !important;
  }
  .menu-page .ceplus-mini-cal {
    background: #fffdf8 !important;
    border: 1px solid #d6cab4 !important;
    box-shadow: none !important;
  }
  .menu-page .ceplus-mini-cal .mc-month-name { color: #3f5a30 !important; }
  .menu-page .ceplus-mini-cal .mc-chip.mc-day-selected,
  .menu-page .ceplus-mini-cal .mc-legend-week .mc-dot { background: #4d6b3c !important; }
  .menu-page .ceplus-mini-cal .mc-chip.mc-day-holiday,
  .menu-page .ceplus-mini-cal .mc-legend-holiday .mc-dot { background: #c26a4a !important; color: #ffffff !important; }
  .menu-page .ceplus-mini-cal .mc-range-caption {
    background: #eef4e8 !important;
    border-color: #b5c9a4 !important;
    color: #344c26 !important;
  }
  .menu-grid-wrap {
    flex: 1; min-height: 0; margin: 9px 0 7px 0;
    display: flex; flex-direction: column;
  }
  .menu-table-shell {
    flex: 1; min-height: 0;
    border-radius: 6px; overflow: hidden;
    border: 1px solid #d4c6ac;
    background: #fffdf8;
    display: flex; flex-direction: column;
  }
  table.ceplus-menu-table {
    width: 100%; height: 100%; table-layout: fixed;
    border-collapse: collapse; border-spacing: 0; background: #fffdf8;
  }
  table.ceplus-menu-table thead th {
    padding: 10px 8px; text-align: center; vertical-align: middle;
    color: #fdfbf6;
    background: #4d6b3c;
    border-right: 1px solid rgba(253, 251, 246, 0.22);
    border-bottom: 2.5px solid #b85d3b;
  }
  table.ceplus-menu-table thead th:last-child { border-right: 0; }
  table.ceplus-menu-table thead th.course-corner-th {
    background: #3b532d;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 11px; font-weight: 700; letter-spacing: 0.08em;
    text-transform: uppercase; color: #e8dcc8;
  }
  .day-header-text {
    display: inline-block;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 13.5px; line-height: 1.2;
    font-weight: 700; color: #fdfbf6; letter-spacing: 0.01em; white-space: nowrap;
  }
  table.ceplus-menu-table tbody tr { height: 33.333%; }
  table.ceplus-menu-table tbody tr.course-row-primero th.course-col-cell,
  table.ceplus-menu-table tbody tr.course-row-primero td.dish-cell {
    background: #f3f6ee;
  }
  table.ceplus-menu-table tbody tr.course-row-segundo th.course-col-cell,
  table.ceplus-menu-table tbody tr.course-row-segundo td.dish-cell {
    background: #fffdf8;
  }
  table.ceplus-menu-table tbody tr.course-row-postre th.course-col-cell,
  table.ceplus-menu-table tbody tr.course-row-postre td.dish-cell {
    background: #faf0ea;
  }
  table.ceplus-menu-table tbody th.course-col-cell {
    padding: 8px 6px; vertical-align: middle; text-align: center;
    border-right: 1px solid #dfd3bd;
    border-bottom: 1.5px solid #dfd3bd;
    font-weight: 700;
  }
  table.ceplus-menu-table tbody tr:last-child th.course-col-cell,
  table.ceplus-menu-table tbody tr:last-child td.dish-cell { border-bottom: 0; }
  .course-pill-card {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 4px; padding: 7px 5px; border-radius: 6px;
    background: rgba(255, 253, 248, 0.85);
    border: 1px solid #d5c7ae;
  }
  .course-col-primero .course-pill-card { border-color: #b7c8a5; color: #3b532d; }
  .course-col-segundo .course-pill-card { border-color: #d6c8af; color: #5c4932; }
  .course-col-postre  .course-pill-card { border-color: #dfb4a2; color: #9c4728; }
  .course-pill-icon { display: flex; align-items: center; justify-content: center; line-height: 0; }
  .course-pill-icon svg { width: 48px !important; height: 48px !important; display: block; }
  .course-pill-name {
    display: block;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 11px; line-height: 1.15;
    font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
  }
  table.ceplus-menu-table tbody td.dish-cell {
    height: 1px;
    padding: 10px 11px 8px 11px; vertical-align: top;
    border-right: 1px solid #e9e0cf;
    border-bottom: 1.5px solid #dfd3bd;
  }
  table.ceplus-menu-table tbody td:last-child { border-right: 0; }
  .dish-title {
    font-size: 13px; font-weight: 600; line-height: 1.36;
    color: #2c241b; word-wrap: break-word; text-align: center;
  }
  .dish-title.empty { color: #9c8f7e; font-weight: 400; font-style: italic; }
  .dish-allergens-row {
    margin-top: auto; padding-top: 6px; padding-bottom: 2px;
    display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px;
  }
  .dish-allergen-icon { display: inline-block; width: 19px; height: 19px; line-height: 0; }
  table.ceplus-menu-table tbody td.ceplus-holiday-cell {
    background: #f9efe0 !important; vertical-align: middle !important;
    text-align: center !important; border-right: 1px solid #e9e0cf;
    border-bottom: 0 !important; padding: 14px 10px;
  }
  table.ceplus-menu-table tbody td.ceplus-holiday-no-lectivo { background: #f1ede5 !important; }
  .ceplus-holiday-box {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 26px 12px; border-radius: 6px; border: 1.5px solid #c26a4a;
    background: #fdf6ec; color: #8c3f24;
  }
  .ceplus-holiday-no-lectivo .ceplus-holiday-box {
    border-color: #7c7264; background: #ece6db; color: #474036;
  }
  .ceplus-holiday-title {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 16px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
  }
  .ceplus-holiday-reason { margin-top: 8px; font-size: 12px; font-weight: 600; line-height: 1.35; }
  .ceplus-holiday-sub { margin-top: 6px; font-size: 10.5px; opacity: 0.85; }
  .menu-footer {
    border-top: 1px solid #d6cab4; padding-top: 6px;
    display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-shrink: 0;
  }
  .footer-notes-row { font-size: 10px; line-height: 1.35; color: #5c5040; font-weight: 500; }
  .footer-accent-col { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .footer-brand-tag {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 10px; font-weight: 700; color: #4d6b3c; white-space: nowrap;
  }
</style>
</head>
<body>
  <div id="ceplus-a4-sheet" class="menu-page" data-menu-format="editorial-natural">
    <div class="editorial-frame">
      <header class="menu-header">
        <div class="brand-col">
          <div class="logo-only-frame">{{logo_colegio}}</div>
          <div class="hero-mascot-slot">{{personaje_formato}}</div>
        </div>
        <div class="allergen-legend-slot">{{leyenda_alergenos_visual}}</div>
        <div class="calendar-slot">{{mini_calendario}}</div>
      </header>
      <main class="menu-grid-wrap">
        <div class="menu-table-shell">
          <table class="ceplus-menu-table">
            <colgroup>
              <col style="width:11.5%" />
              <col style="width:17.7%" />
              <col style="width:17.7%" />
              <col style="width:17.7%" />
              <col style="width:17.7%" />
              <col style="width:17.7%" />
            </colgroup>
            <thead>
              <tr>
                <th class="course-corner-th">Platos</th>
                <th><span class="day-header-text">Lunes {{lunes_fecha}}</span></th>
                <th><span class="day-header-text">Martes {{martes_fecha}}</span></th>
                <th><span class="day-header-text">Miércoles {{miercoles_fecha}}</span></th>
                <th><span class="day-header-text">Jueves {{jueves_fecha}}</span></th>
                <th><span class="day-header-text">Viernes {{viernes_fecha}}</span></th>
              </tr>
            </thead>
            <tbody>
              {{filas_menu_semanal}}
            </tbody>
          </table>
        </div>
      </main>
      <footer class="menu-footer">
        <div class="footer-notes-row">{{notas_pie}}</div>
        <div class="footer-accent-col">
          {{adorno_pie}}
          <span class="footer-brand-tag">Menú saludable · CEPlus</span>
        </div>
      </footer>
    </div>
  </div>
</body>
</html>`;

export const MENU_FORMAT_TEMPLATES: Record<MenuFormatId, string> = {
  multicolor: TEMPLATE_MULTICOLOR_HTML,
  'clasico-recto': TEMPLATE_CLASICO_RECTO_HTML,
  'tarjetas-modernas': TEMPLATE_TARJETAS_MODERNAS_HTML,
  'editorial-natural': TEMPLATE_EDITORIAL_NATURAL_HTML,
};

export function getMenuFormatTemplateHtml(formatId: MenuFormatId): string {
  return MENU_FORMAT_TEMPLATES[formatId] ?? MENU_FORMAT_TEMPLATES.multicolor;
}
