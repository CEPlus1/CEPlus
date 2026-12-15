import type { MenuFormatId } from './menuFormatTemplates';

export interface HeroMascotMeta {
  id: MenuFormatId;
  slug: string;
  name: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  accentColor: string;
  bannerBg: string;
  /** Avatar cuadrado (viewBox 0 0 64 64) para los botones del selector en el modal */
  avatarSvg: string;
  /** Personaje completo estilo SuperThings (viewBox 0 0 88 70) para la cabecera del menú */
  fullHeroSvg: string;
}

/**
 * 4 personajes animados estilo SuperThings (alimentos superhéroes con ojos grandes expresivos,
 * antifaz/gafas, capa, brazos, guantes, piernas/botas y pose heroica con contorno marcado)
 * en SVG 100% inline para máxima nitidez en navegador, PDF y JPG (html2canvas).
 */
export const HERO_MASCOTS: Record<MenuFormatId, HeroMascotMeta> = {
  multicolor: {
    id: 'multicolor',
    slug: 'turbobrocoli',
    name: 'TurboBrócoli',
    badgeBg: '#10b981',
    badgeBorder: '#facc15',
    badgeText: '#ffffff',
    accentColor: '#ef4444',
    bannerBg: '#ecfdf5',
    avatarSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="38" height="38" role="img" aria-label="TurboBrócoli" data-hero-avatar="turbobrocoli">
      <circle cx="32" cy="32" r="30" fill="#dcfce7" stroke="#10b981" stroke-width="2.5"/>
      <!-- Capa roja al viento -->
      <path d="M20 35 L7 48 Q18 52 27 46 Z" fill="#ef4444" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Tronco -->
      <path d="M25 36 L39 36 L37 54 Q32 56 27 54 Z" fill="#86efac" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Copa de brócoli esponjosa -->
      <path d="M18 35 C12 33 12 22 20 20 C21 12 31 10 35 16 C42 11 52 17 48 25 C54 29 50 37 43 37 Z" fill="#16a34a" stroke="#0f172a" stroke-width="2.3" stroke-linejoin="round"/>
      <circle cx="24" cy="20" r="3.5" fill="#4ade80" opacity="0.65"/>
      <circle cx="39" cy="20" r="3" fill="#4ade80" opacity="0.65"/>
      <!-- Antifaz rojo heroico -->
      <path d="M19 29 Q32 25 45 29 Q46 35 39 36 Q34 36 32 33 Q30 36 25 36 Q18 35 19 29 Z" fill="#dc2626" stroke="#0f172a" stroke-width="1.9" stroke-linejoin="round"/>
      <!-- Ojos grandes expresivos -->
      <ellipse cx="26.5" cy="31.5" rx="4.2" ry="4.5" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
      <ellipse cx="37.5" cy="31.5" rx="4.2" ry="4.5" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
      <circle cx="27.5" cy="31.8" r="2.2" fill="#0f172a"/>
      <circle cx="38.5" cy="31.8" r="2.2" fill="#0f172a"/>
      <circle cx="26.4" cy="30.2" r="1" fill="#ffffff"/>
      <circle cx="37.4" cy="30.2" r="1" fill="#ffffff"/>
      <!-- Sonrisa heroica -->
      <path d="M27.5 41.5 Q32 45.5 36.5 41.5" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
      <!-- Puño amarillo en alto -->
      <path d="M40 40 L51 28" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M40 40 L51 28" stroke="#4ade80" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="52.5" cy="25.5" r="5" fill="#facc15" stroke="#0f172a" stroke-width="2"/>
      <!-- Destello -->
      <path d="M12 14 L14 9 L16 14 L21 16 L16 18 L14 23 L12 18 L7 16 Z" fill="#facc15"/>
    </svg>`,
    fullHeroSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 92 70" width="84" height="64" role="img" aria-label="TurboBrócoli" data-hero-character="turbobrocoli">
      <!-- Aura de acción -->
      <path d="M8 14 L11 7 L14 14 L21 17 L14 20 L11 27 L8 20 L1 17 Z" fill="#facc15"/>
      <path d="M77 10 L79 5 L81 10 L86 12 L81 14 L79 19 L77 14 L72 12 Z" fill="#38bdf8"/>
      <!-- Capa roja ondeando al viento -->
      <path d="M34 36 C21 38 11 45 5 54 C15 56 26 54 37 49 Z" fill="#ef4444" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M13 50 Q23 48 33 44" fill="none" stroke="#fca5a5" stroke-width="1.6" stroke-linecap="round"/>
      <!-- Piernas y botas rojas -->
      <path d="M41 53 L37 63 M52 53 L57 63" stroke="#0f172a" stroke-width="4.6" stroke-linecap="round"/>
      <path d="M41 53 L37 63 M52 53 L57 63" stroke="#86efac" stroke-width="2" stroke-linecap="round"/>
      <ellipse cx="34.5" cy="64.5" rx="6.2" ry="3.4" fill="#dc2626" stroke="#0f172a" stroke-width="2"/>
      <ellipse cx="59.5" cy="64.5" rx="6.2" ry="3.4" fill="#dc2626" stroke="#0f172a" stroke-width="2"/>
      <!-- Cuerpo / tallo musculoso -->
      <path d="M36 35 L58 35 L55 55 Q47 58 39 55 Z" fill="#86efac" stroke="#0f172a" stroke-width="2.3" stroke-linejoin="round"/>
      <!-- Cinturón de héroe -->
      <rect x="37.5" y="47" width="19" height="4.5" rx="1.5" fill="#facc15" stroke="#0f172a" stroke-width="1.7"/>
      <circle cx="47" cy="49.2" r="2.2" fill="#ef4444" stroke="#0f172a" stroke-width="1.3"/>
      <!-- Brazo izquierdo en jarra -->
      <path d="M37 41 L27 45 L33 50" fill="none" stroke="#0f172a" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M37 41 L27 45 L33 50" fill="none" stroke="#4ade80" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="33.5" cy="50.5" r="4.2" fill="#facc15" stroke="#0f172a" stroke-width="1.9"/>
      <!-- Brazo derecho con puño al cielo -->
      <path d="M56 39 L69 27 L73 18" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M56 39 L69 27 L73 18" fill="none" stroke="#4ade80" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="74" cy="15.5" r="5.6" fill="#facc15" stroke="#0f172a" stroke-width="2.1"/>
      <path d="M71.5 14.5 L76.5 14.5" stroke="#0f172a" stroke-width="1.3" stroke-linecap="round"/>
      <!-- Copa de brócoli superhéroe -->
      <path d="M30 35 C22 33 21 20 31 18 C32 8 44 6 49 12 C58 7 69 14 64 24 C71 29 66 37 58 37 Z" fill="#16a34a" stroke="#0f172a" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="36" cy="16" r="4.2" fill="#4ade80" opacity="0.65"/>
      <circle cx="54" cy="16" r="4" fill="#4ade80" opacity="0.65"/>
      <circle cx="46" cy="12" r="3" fill="#22c55e"/>
      <!-- Antifaz rojo con puntas heroicas -->
      <path d="M29 26 L33 23 Q47 21 61 23 L65 26 Q64 34 55 34 Q50 34 47 30.5 Q44 34 39 34 Q30 34 29 26 Z" fill="#dc2626" stroke="#0f172a" stroke-width="1.9" stroke-linejoin="round"/>
      <!-- Ojos grandes expresivos estilo SuperThings -->
      <ellipse cx="40.5" cy="28.5" rx="4.8" ry="5.1" fill="#ffffff" stroke="#0f172a" stroke-width="1.7"/>
      <ellipse cx="53.5" cy="28.5" rx="4.8" ry="5.1" fill="#ffffff" stroke="#0f172a" stroke-width="1.7"/>
      <circle cx="41.8" cy="28.8" r="2.5" fill="#0f172a"/>
      <circle cx="54.8" cy="28.8" r="2.5" fill="#0f172a"/>
      <circle cx="40.6" cy="27" r="1.2" fill="#ffffff"/>
      <circle cx="53.6" cy="27" r="1.2" fill="#ffffff"/>
      <!-- Cejas decididas -->
      <path d="M35.5 23.2 L44.5 24.8 M58.5 23.2 L49.5 24.8" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
      <!-- Sonrisa abierta triunfal -->
      <path d="M41 38.5 Q47 45 53 38.5 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>`,
  },

  'clasico-recto': {
    id: 'clasico-recto',
    slug: 'capitan-tomate',
    name: 'Capitán Tomate',
    badgeBg: '#1e3a5f',
    badgeBorder: '#ef4444',
    badgeText: '#ffffff',
    accentColor: '#ef4444',
    bannerBg: '#f1f5f9',
    avatarSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="38" height="38" role="img" aria-label="Capitán Tomate" data-hero-avatar="capitan-tomate">
      <rect x="3" y="3" width="58" height="58" rx="6" fill="#eff6ff" stroke="#1e3a5f" stroke-width="2.5"/>
      <!-- Tomate cuerpo redondo vibrante -->
      <ellipse cx="32" cy="37" rx="19" ry="17" fill="#ef4444" stroke="#0f172a" stroke-width="2.3"/>
      <ellipse cx="24" cy="29" rx="4.5" ry="2.6" fill="#fca5a5" opacity="0.6" transform="rotate(-24 24 29)"/>
      <!-- Corona de hojas verdes -->
      <path d="M32 14 L29 22 L19 19 L25 26 L32 23 L39 26 L45 19 L35 22 Z" fill="#16a34a" stroke="#0f172a" stroke-width="1.9" stroke-linejoin="round"/>
      <!-- Antifaz azul marino -->
      <path d="M14 33 Q32 28 50 33 Q49 40 41 40 Q35 40 32 36.5 Q29 40 23 40 Q15 40 14 33 Z" fill="#1e3a5f" stroke="#0f172a" stroke-width="1.9" stroke-linejoin="round"/>
      <!-- Ojos expresivos -->
      <ellipse cx="25" cy="35.5" rx="4.5" ry="4.8" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
      <ellipse cx="39" cy="35.5" rx="4.5" ry="4.8" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
      <circle cx="26" cy="35.8" r="2.3" fill="#0f172a"/>
      <circle cx="40" cy="35.8" r="2.3" fill="#0f172a"/>
      <circle cx="24.8" cy="34" r="1.1" fill="#ffffff"/>
      <circle cx="38.8" cy="34" r="1.1" fill="#ffffff"/>
      <!-- Sonrisa enérgica -->
      <path d="M25 45 Q32 51 39 45 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Puño con guante blanco -->
      <circle cx="53" cy="43" r="5.5" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>
      <circle cx="53" cy="43" r="2" fill="#1e3a5f"/>
    </svg>`,
    fullHeroSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 92 70" width="84" height="64" role="img" aria-label="Capitán Tomate" data-hero-character="capitan-tomate">
      <!-- Estrellas cómic -->
      <polygon points="11,11 13,16 18,16 14,19 15.5,24 11,21 6.5,24 8,19 4,16 9,16" fill="#facc15" stroke="#0f172a" stroke-width="1.1"/>
      <polygon points="81,13 82.5,17 87,17 83.5,19.5 85,23.5 81,21 77,23.5 78.5,19.5 75,17 79.5,17" fill="#38bdf8" stroke="#0f172a" stroke-width="1"/>
      <!-- Capa azul marino ondeando -->
      <path d="M31 32 C17 34 9 43 6 53 C17 55 27 52 36 47 Z" fill="#1e3a5f" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M12 49 Q22 46 31 42" fill="none" stroke="#60a5fa" stroke-width="1.6" stroke-linecap="round"/>
      <!-- Piernas y botas azul marino -->
      <path d="M39 52 L35 62 M53 52 L58 62" stroke="#0f172a" stroke-width="4.8" stroke-linecap="round"/>
      <path d="M39 52 L35 62 M53 52 L58 62" stroke="#ef4444" stroke-width="2.1" stroke-linecap="round"/>
      <ellipse cx="32.5" cy="64" rx="6.2" ry="3.4" fill="#1e3a5f" stroke="#0f172a" stroke-width="2"/>
      <ellipse cx="60.5" cy="64" rx="6.2" ry="3.4" fill="#1e3a5f" stroke="#0f172a" stroke-width="2"/>
      <!-- Brazo izquierdo flexionado con guante blanco -->
      <path d="M29 41 L18 38 L21 30" fill="none" stroke="#0f172a" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M29 41 L18 38 L21 30" fill="none" stroke="#ef4444" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="21.5" cy="27.5" r="5" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>
      <path d="M18.5 29.5 L24.5 29.5" stroke="#1e3a5f" stroke-width="2" stroke-linecap="round"/>
      <!-- Cuerpo de tomate brillante -->
      <ellipse cx="46" cy="36" rx="20" ry="18.5" fill="#ef4444" stroke="#0f172a" stroke-width="2.4"/>
      <ellipse cx="36" cy="26" rx="4.8" ry="2.5" fill="#fca5a5" opacity="0.65" transform="rotate(-24 36 26)"/>
      <!-- Corona verde de tomate -->
      <path d="M46 9 L43 19 L31 15 L38 23 L46 20 L54 23 L61 15 L49 19 Z" fill="#16a34a" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
      <!-- Antifaz azul marino con estrella -->
      <path d="M26 30 Q46 25 66 30 Q65 38 56 38.5 Q50 38.5 46 34.5 Q42 38.5 36 38.5 Q27 38 26 30 Z" fill="#1e3a5f" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
      <!-- Ojos grandes expresivos -->
      <ellipse cx="38.5" cy="33" rx="5" ry="5.3" fill="#ffffff" stroke="#0f172a" stroke-width="1.7"/>
      <ellipse cx="53.5" cy="33" rx="5" ry="5.3" fill="#ffffff" stroke="#0f172a" stroke-width="1.7"/>
      <circle cx="39.8" cy="33.2" r="2.6" fill="#0f172a"/>
      <circle cx="54.8" cy="33.2" r="2.6" fill="#0f172a"/>
      <circle cx="38.5" cy="31.3" r="1.2" fill="#ffffff"/>
      <circle cx="53.5" cy="31.3" r="1.2" fill="#ffffff"/>
      <!-- Cejas enérgicas -->
      <path d="M33 27.6 L43 29.4 M59 27.6 L49 29.4" stroke="#facc15" stroke-width="2" stroke-linecap="round"/>
      <!-- Sonrisa cómic -->
      <path d="M38.5 43 Q46 50.5 53.5 43 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.9" stroke-linejoin="round"/>
      <!-- Brazo derecho lanzando puño enérgico al frente -->
      <path d="M63 40 L74 37" stroke="#0f172a" stroke-width="5.2" stroke-linecap="round"/>
      <path d="M63 40 L74 37" stroke="#ef4444" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="77.5" cy="35.5" r="6" fill="#ffffff" stroke="#0f172a" stroke-width="2.1"/>
      <path d="M72.5 37.5 L76.5 34.5" stroke="#1e3a5f" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`,
  },

  'tarjetas-modernas': {
    id: 'tarjetas-modernas',
    slug: 'nitroplatano',
    name: 'NitroPlátano',
    badgeBg: '#0284c7',
    badgeBorder: '#facc15',
    badgeText: '#ffffff',
    accentColor: '#f59e0b',
    bannerBg: '#e0f2fe',
    avatarSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="38" height="38" role="img" aria-label="NitroPlátano" data-hero-avatar="nitroplatano">
      <circle cx="32" cy="32" r="30" fill="#e0f2fe" stroke="#0ea5e9" stroke-width="2.5"/>
      <!-- Estela nitro -->
      <path d="M6 26 L18 26 M4 34 L16 34 M8 42 L19 42" stroke="#0284c7" stroke-width="2.8" stroke-linecap="round"/>
      <!-- Cuerpo de plátano veloz curvado -->
      <path d="M40 10 C49 17 51 35 42 48 C34 56 22 55 18 47 C27 45 33 35 33 22 C33 17 34 12 40 10 Z" fill="#facc15" stroke="#0f172a" stroke-width="2.3" stroke-linejoin="round"/>
      <path d="M39 10 L42 6 L45 11" fill="#78350f" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Gafas de acción turquesa -->
      <path d="M27 25 L50 23 L48 33 Q41 35 38 30 Q35 35 28 33 Z" fill="#0284c7" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
      <path d="M31 27 L35 31 M41 26 L45 30" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
      <!-- Sonrisa turbo -->
      <path d="M32 39 Q39 43 44 37.5" fill="none" stroke="#0f172a" stroke-width="2.1" stroke-linecap="round"/>
      <!-- Rayo amarillo -->
      <polygon points="52,12 46,22 51,22 48,31 58,19 52,19" fill="#f97316" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round"/>
    </svg>`,
    fullHeroSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 92 70" width="84" height="64" role="img" aria-label="NitroPlátano" data-hero-character="nitroplatano">
      <!-- Estela de velocidad nitro -->
      <path d="M4 21 L26 21 M2 31 L22 31 M7 41 L25 41" stroke="#0ea5e9" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M11 26 L24 26 M9 36 L20 36" stroke="#f97316" stroke-width="2.4" stroke-linecap="round"/>
      <!-- Rayo de energía -->
      <polygon points="18,9 12,19 17,19 14,28 24,16 19,16" fill="#facc15" stroke="#0f172a" stroke-width="1.4" stroke-linejoin="round"/>
      <!-- Piernas corriendo con zapatillas turbo -->
      <path d="M41 49 L30 58 M52 48 L63 59" stroke="#0f172a" stroke-width="4.8" stroke-linecap="round"/>
      <path d="M41 49 L30 58 M52 48 L63 59" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Zapatilla trasera -->
      <path d="M20 58 Q25 53 33 56 L32 62 L19 62 Z" fill="#0284c7" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
      <path d="M21 62 L32 62" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Zapatilla delantera -->
      <path d="M58 58 Q66 54 73 59 L73 64 L57 64 Z" fill="#0284c7" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
      <path d="M59 64 L72 64" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Brazo izquierdo hacia atrás -->
      <path d="M38 35 L25 39" stroke="#0f172a" stroke-width="4.8" stroke-linecap="round"/>
      <path d="M38 35 L25 39" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="23" cy="39.5" r="4.6" fill="#f97316" stroke="#0f172a" stroke-width="2"/>
      <!-- Cuerpo de plátano en pose aerodinámica -->
      <path d="M54 9 C66 17 69 36 57 49 C47 57 34 55 30 46 C41 43 47 33 47 20 C47 14 49 10 54 9 Z" fill="#facc15" stroke="#0f172a" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M55 15 C61 23 61 36 53 45" fill="none" stroke="#fef08a" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>
      <!-- Piquito superior estilo cresta -->
      <path d="M53 9 L56 4 L60 10" fill="#78350f" stroke="#0f172a" stroke-width="1.9" stroke-linejoin="round"/>
      <!-- Gafas de acción futuristas -->
      <path d="M40 22 L68 20 L66 31 Q57 34 53 28 Q49 34 41 31 Z" fill="#0284c7" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
      <path d="M44 24.5 L49 29 M57 23.5 L62 28" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Sonrisa abierta veloz -->
      <path d="M47 37 Q55 43.5 61 36.5 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Brazo derecho lanzando hacia delante -->
      <path d="M62 35 L76 31" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
      <path d="M62 35 L76 31" stroke="#fde047" stroke-width="2.3" stroke-linecap="round"/>
      <circle cx="79" cy="30" r="5.3" fill="#f97316" stroke="#0f172a" stroke-width="2"/>
      <!-- Chispa frontal -->
      <path d="M82 14 L84 10 L86 14 L90 16 L86 18 L84 22 L82 18 L78 16 Z" fill="#38bdf8"/>
    </svg>`,
  },

  'editorial-natural': {
    id: 'editorial-natural',
    slug: 'super-zanahoria',
    name: 'Súper Zanahoria',
    badgeBg: '#4d6b3c',
    badgeBorder: '#f59e0b',
    badgeText: '#fdfbf6',
    accentColor: '#ea580c',
    bannerBg: '#f5efe2',
    avatarSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="38" height="38" role="img" aria-label="Súper Zanahoria" data-hero-avatar="super-zanahoria">
      <circle cx="32" cy="32" r="30" fill="#fef3c7" stroke="#c26a4a" stroke-width="2.5"/>
      <!-- Capa verde oliva al viento -->
      <path d="M22 30 L8 46 Q20 50 28 44 Z" fill="#4d6b3c" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Penacho de hojas -->
      <path d="M32 20 C27 11 21 9 20 14 C24 16 28 19 31 21 M32 20 C31 10 35 6 38 11 C36 15 34 18 33 21 M33 20 C39 12 45 12 45 17 C41 19 37 20 34 21" fill="#16a34a" stroke="#0f172a" stroke-width="1.9" stroke-linejoin="round"/>
      <!-- Cuerpo de zanahoria -->
      <path d="M21 24 Q32 18 43 24 L36 53 Q32 57 28 53 Z" fill="#f97316" stroke="#0f172a" stroke-width="2.3" stroke-linejoin="round"/>
      <!-- Antifaz verde esmeralda -->
      <path d="M20 29 Q32 25 44 29 Q43 35 37 35.5 Q34 35.5 32 32.5 Q30 35.5 27 35.5 Q21 35 20 29 Z" fill="#15803d" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Ojos brillantes -->
      <ellipse cx="27" cy="31.5" rx="3.9" ry="4.3" fill="#ffffff" stroke="#0f172a" stroke-width="1.5"/>
      <ellipse cx="37" cy="31.5" rx="3.9" ry="4.3" fill="#ffffff" stroke="#0f172a" stroke-width="1.5"/>
      <circle cx="27.8" cy="31.8" r="2.1" fill="#0f172a"/>
      <circle cx="37.8" cy="31.8" r="2.1" fill="#0f172a"/>
      <circle cx="26.7" cy="30.2" r="1" fill="#ffffff"/>
      <circle cx="36.7" cy="30.2" r="1" fill="#ffffff"/>
      <!-- Sonrisa traviesa -->
      <path d="M27.5 40.5 Q32 45 36.5 40" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
      <!-- Destellos dorados -->
      <path d="M49 16 L51 11 L53 16 L58 18 L53 20 L51 25 L49 20 L44 18 Z" fill="#facc15"/>
    </svg>`,
    fullHeroSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 92 70" width="84" height="64" role="img" aria-label="Súper Zanahoria" data-hero-character="super-zanahoria">
      <!-- Destellos brillantes -->
      <path d="M12 13 L14.5 7 L17 13 L23 15.5 L17 18 L14.5 24 L12 18 L6 15.5 Z" fill="#facc15"/>
      <path d="M77 12 L79 7 L81 12 L86 14 L81 16 L79 21 L77 16 L72 14 Z" fill="#f59e0b"/>
      <circle cx="71" cy="24" r="2.3" fill="#facc15"/>
      <!-- Capa verde heroína ondeando -->
      <path d="M36 28 C21 31 11 40 6 52 C17 55 29 51 39 45 Z" fill="#4d6b3c" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M14 48 Q24 44 35 39" fill="none" stroke="#a3e635" stroke-width="1.6" stroke-linecap="round"/>
      <!-- Piernas y botas verdes -->
      <path d="M43 52 L39 62 M51 52 L56 62" stroke="#0f172a" stroke-width="4.6" stroke-linecap="round"/>
      <path d="M43 52 L39 62 M51 52 L56 62" stroke="#fb923c" stroke-width="2.1" stroke-linecap="round"/>
      <ellipse cx="36.5" cy="64" rx="5.8" ry="3.3" fill="#15803d" stroke="#0f172a" stroke-width="2"/>
      <ellipse cx="58.5" cy="64" rx="5.8" ry="3.3" fill="#15803d" stroke="#0f172a" stroke-width="2"/>
      <!-- Brazo izquierdo en la cintura -->
      <path d="M37 37 L27 42 L34 46" fill="none" stroke="#0f172a" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M37 37 L27 42 L34 46" fill="none" stroke="#fb923c" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="34.5" cy="46.5" r="4.1" fill="#facc15" stroke="#0f172a" stroke-width="1.9"/>
      <!-- Brazo derecho alzado lanzando destello -->
      <path d="M56 36 L69 27 L73 19" fill="none" stroke="#0f172a" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M56 36 L69 27 L73 19" fill="none" stroke="#fb923c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="74" cy="17.5" r="4.8" fill="#facc15" stroke="#0f172a" stroke-width="2"/>
      <!-- Penacho verde vibrante -->
      <path d="M47 19 C40 9 33 7 32 13 C37 15 41 18 45 20 M47 19 C46 7 51 4 54 10 C52 14 50 17 48 20 M49 19 C56 10 63 10 62 16 C57 18 53 19 49 20" fill="#16a34a" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
      <!-- Cuerpo de zanahoria expresiva -->
      <path d="M34 22 Q47 16 60 22 L53 53 Q47 58 41 53 Z" fill="#f97316" stroke="#0f172a" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M39 45 L44 45 M50 48 L54 48" stroke="#c2410c" stroke-width="1.7" stroke-linecap="round"/>
      <!-- Antifaz verde heroína -->
      <path d="M32 27 L36 24.5 Q47 22.5 58 24.5 L62 27 Q61 34.5 53.5 34.5 Q49.5 34.5 47 31 Q44.5 34.5 40.5 34.5 Q33 34.5 32 27 Z" fill="#15803d" stroke="#0f172a" stroke-width="1.9" stroke-linejoin="round"/>
      <!-- Ojos grandes chispeantes con pestañas -->
      <ellipse cx="41.2" cy="29.5" rx="4.4" ry="4.7" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
      <ellipse cx="52.8" cy="29.5" rx="4.4" ry="4.7" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
      <circle cx="42.2" cy="29.8" r="2.3" fill="#0f172a"/>
      <circle cx="53.8" cy="29.8" r="2.3" fill="#0f172a"/>
      <circle cx="41" cy="28" r="1.1" fill="#ffffff"/>
      <circle cx="52.6" cy="28" r="1.1" fill="#ffffff"/>
      <path d="M35.5 26 L37.5 27.5 M58.5 26 L56.5 27.5" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round"/>
      <!-- Sonrisa traviesa -->
      <path d="M41.5 38.5 Q47 44.5 53 38" fill="none" stroke="#0f172a" stroke-width="2.1" stroke-linecap="round"/>
      <circle cx="38.5" cy="37.5" r="1.8" fill="#fb7185" opacity="0.7"/>
      <circle cx="55.5" cy="37.5" r="1.8" fill="#fb7185" opacity="0.7"/>
    </svg>`,
  },
};

/**
 * Construye el bloque visual del personaje SuperThings + su etiqueta cómic para la cabecera
 * del menú exportado (debajo del logotipo, sin añadir ningún texto sobre el logotipo del centro).
 */
export function buildHeroMascotBannerHtml(formatId: MenuFormatId): string {
  const hero = HERO_MASCOTS[formatId] ?? HERO_MASCOTS.multicolor;
  return `<div class="ceplus-hero-banner" data-hero-banner="${hero.slug}" style="background:${hero.bannerBg};">
    <div class="ceplus-hero-figure">${hero.fullHeroSvg}</div>
    <div class="ceplus-hero-tag-wrap">
      <span class="ceplus-hero-comic-tag" style="background:${hero.badgeBg};border-color:${hero.badgeBorder};color:${hero.badgeText};">¡${hero.name}!</span>
    </div>
  </div>`;
}

/**
 * Ilustraciones cartoon coloridas, expresivas y legibles en SVG inline para
 * PRIMERO, SEGUNDO y POSTRE (tamaño generoso 48–52px en tabla y 36px en tarjetas).
 */
export const COURSE_CARTOON_ILLUSTRATIONS_SVG = {
  /**
   * PRIMERO (Cuchara / Proteína vegetal):
   * Plato hondo humeante con guiso colorido y cuchara salpicando gotitas dinámicas alrededor.
   */
  primero: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="50" height="50" role="img" aria-label="Primero: plato hondo humeante con cuchara" data-course-art="primero" style="display:block;flex-shrink:0;">
    <!-- Vapor cálido ondulante -->
    <path d="M19 18 C16 14 21 10 18 6" fill="none" stroke="#f59e0b" stroke-width="2.3" stroke-linecap="round"/>
    <path d="M29 15 C26 11 31 7 28 3" fill="none" stroke="#fb923c" stroke-width="2.3" stroke-linecap="round"/>
    <path d="M39 17 C36 13 41 9 38 5" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round"/>
    <!-- Gotitas dinámicas salpicando alrededor de la cuchara -->
    <circle cx="52" cy="14" r="2.7" fill="#f97316" stroke="#0f172a" stroke-width="1.3"/>
    <circle cx="57" cy="22" r="2.1" fill="#facc15" stroke="#0f172a" stroke-width="1.2"/>
    <ellipse cx="46" cy="10" rx="2.2" ry="3.2" transform="rotate(-24 46 10)" fill="#fb923c" stroke="#0f172a" stroke-width="1.2"/>
    <circle cx="11" cy="23" r="2.2" fill="#f97316" stroke="#0f172a" stroke-width="1.2"/>
    <path d="M51 26 L56 27 M47 17 L50 13" stroke="#ea580c" stroke-width="1.6" stroke-linecap="round"/>
    <!-- Cuchara inclinada salpicando dentro del guiso -->
    <path d="M40 31 L55 17" stroke="#0f172a" stroke-width="5.8" stroke-linecap="round"/>
    <path d="M40 31 L55 17" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="38" cy="31" rx="6.5" ry="4.2" transform="rotate(-20 38 31)" fill="#e2e8f0" stroke="#0f172a" stroke-width="2"/>
    <!-- Guiso / legumbres y verduras apetitosas -->
    <ellipse cx="31" cy="33" rx="23" ry="8.5" fill="#ea580c" stroke="#0f172a" stroke-width="2.2"/>
    <ellipse cx="31" cy="33" rx="19" ry="5.5" fill="#fb923c"/>
    <circle cx="20" cy="32" r="3.2" fill="#22c55e" stroke="#0f172a" stroke-width="1.3"/>
    <circle cx="28" cy="30" r="3.4" fill="#facc15" stroke="#0f172a" stroke-width="1.3"/>
    <circle cx="37" cy="31" r="3.1" fill="#ef4444" stroke="#0f172a" stroke-width="1.3"/>
    <circle cx="43" cy="33" r="2.8" fill="#22c55e" stroke="#0f172a" stroke-width="1.3"/>
    <circle cx="25" cy="35" r="2.6" fill="#fde047" stroke="#0f172a" stroke-width="1.2"/>
    <!-- Plato hondo simpático -->
    <path d="M8 33 C8 48 18 57 31 57 C44 57 54 48 54 33 Z" fill="#10b981" stroke="#0f172a" stroke-width="2.3" stroke-linejoin="round"/>
    <path d="M12 37 C14 45 20 51 28 52" fill="none" stroke="#6ee7b7" stroke-width="2.2" stroke-linecap="round" opacity="0.7"/>
    <!-- Base del plato -->
    <rect x="20" y="56" width="22" height="4.2" rx="2" fill="#047857" stroke="#0f172a" stroke-width="1.9"/>
    <!-- Carita feliz en el plato hondo -->
    <circle cx="24.5" cy="43.5" r="2.6" fill="#0f172a"/>
    <circle cx="37.5" cy="43.5" r="2.6" fill="#0f172a"/>
    <circle cx="23.8" cy="42.7" r="0.9" fill="#ffffff"/>
    <circle cx="36.8" cy="42.7" r="0.9" fill="#ffffff"/>
    <path d="M27.5 47.5 Q31 51.5 34.5 47.5" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
    <circle cx="20.5" cy="46.5" r="2" fill="#fca5a5" opacity="0.8"/>
    <circle cx="41.5" cy="46.5" r="2" fill="#fca5a5" opacity="0.8"/>
  </svg>`,

  /**
   * SEGUNDO (Tenedor y cuchillo / Proteína animal):
   * Plato llano con filete/bistec jugoso con ojos expresivos y dos bracitos sujetando tenedor y cuchillo.
   */
  segundo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="50" height="50" role="img" aria-label="Segundo: filete jugoso con ojos y cubiertos" data-course-art="segundo" style="display:block;flex-shrink:0;">
    <!-- Plato llano -->
    <ellipse cx="32" cy="43" rx="27" ry="15" fill="#e0f2fe" stroke="#0f172a" stroke-width="2.3"/>
    <ellipse cx="32" cy="43" rx="20" ry="10" fill="#ffffff" stroke="#7dd3fc" stroke-width="1.6"/>
    <!-- Guarnición verde alegre -->
    <circle cx="19" cy="48" r="3.4" fill="#22c55e" stroke="#0f172a" stroke-width="1.4"/>
    <circle cx="45" cy="48" r="3.4" fill="#22c55e" stroke="#0f172a" stroke-width="1.4"/>
    <!-- Bracito izquierdo sujetando tenedor -->
    <path d="M18 35 C12 34 10 29 12 24" fill="none" stroke="#0f172a" stroke-width="3.4" stroke-linecap="round"/>
    <circle cx="12" cy="24" r="3.1" fill="#fde68a" stroke="#0f172a" stroke-width="1.7"/>
    <!-- Tenedor en mano izquierda -->
    <path d="M10 28 L10 11 M7 11 L7 18 L13 18 L13 11 M10 11 L10 18" fill="none" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M10 27 L10 18" stroke="#cbd5e1" stroke-width="1.2" stroke-linecap="round"/>
    <!-- Bracito derecho sujetando cuchillo -->
    <path d="M46 35 C52 34 54 29 52 24" fill="none" stroke="#0f172a" stroke-width="3.4" stroke-linecap="round"/>
    <circle cx="52" cy="24" r="3.1" fill="#fde68a" stroke="#0f172a" stroke-width="1.7"/>
    <!-- Cuchillo en mano derecha -->
    <path d="M54 28 L54 11 C57.5 12 58 17 55.5 21 L54 21 Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
    <!-- Bistec / filete jugoso en el centro -->
    <path d="M16 32 C16 21 27 17 37 19 C47 21 50 30 47 39 C44 46 31 48 22 44 C16 42 16 37 16 32 Z" fill="#b45309" stroke="#0f172a" stroke-width="2.3" stroke-linejoin="round"/>
    <path d="M19 31 C19 23 28 20 36 22 C44 23 46 30 44 37 C41 42 31 44 23 41 C19 39 19 35 19 31 Z" fill="#d97706"/>
    <!-- Marcas de parrilla -->
    <path d="M23 24 L27 27 M38 23 L42 26" stroke="#78350f" stroke-width="2" stroke-linecap="round"/>
    <!-- Ojos expresivos entusiastas sobre el filete -->
    <ellipse cx="27" cy="31" rx="4.4" ry="4.9" fill="#ffffff" stroke="#0f172a" stroke-width="1.7"/>
    <ellipse cx="37.5" cy="31" rx="4.4" ry="4.9" fill="#ffffff" stroke="#0f172a" stroke-width="1.7"/>
    <circle cx="27.8" cy="31.5" r="2.3" fill="#0f172a"/>
    <circle cx="38.3" cy="31.5" r="2.3" fill="#0f172a"/>
    <circle cx="26.7" cy="29.8" r="1.1" fill="#ffffff"/>
    <circle cx="37.2" cy="29.8" r="1.1" fill="#ffffff"/>
    <!-- Boca entusiasta con lengüita -->
    <path d="M27.5 38 Q32.5 44.5 37.5 38 Z" fill="#7f1d1d" stroke="#0f172a" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M30 41 Q32.5 43.2 35 41" fill="#fb7185"/>
    <!-- Estrellita de delicia -->
    <path d="M31 7 L32.5 10.5 L36 12 L32.5 13.5 L31 17 L29.5 13.5 L26 12 L29.5 10.5 Z" fill="#facc15"/>
  </svg>`,

  /**
   * POSTRE (Fruta / Dulce saludable):
   * Manzana roja y plátano dorado sonrientes con bracitos arriba y estrellitas de celebración.
   */
  postre: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="50" height="50" role="img" aria-label="Postre: manzana y plátano sonrientes" data-course-art="postre" style="display:block;flex-shrink:0;">
    <!-- Estrellitas alegres -->
    <path d="M12 11 L13.8 7 L15.6 11 L19.6 12.8 L15.6 14.6 L13.8 18.6 L12 14.6 L8 12.8 Z" fill="#facc15"/>
    <path d="M51 9 L52.5 5.5 L54 9 L57.5 10.5 L54 12 L52.5 15.5 L51 12 L47.5 10.5 Z" fill="#fb923c"/>
    <circle cx="33" cy="11" r="2.4" fill="#38bdf8"/>
    <!-- Bracitos arriba celebrando (manzana) -->
    <path d="M13 38 C7 34 6 27 9 23" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="9" cy="22" r="2.8" fill="#fca5a5" stroke="#0f172a" stroke-width="1.6"/>
    <!-- Bracito derecho celebrando (plátano) -->
    <path d="M51 39 C57 35 58 28 55 24" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="55" cy="23" r="2.8" fill="#fef08a" stroke="#0f172a" stroke-width="1.6"/>
    <!-- Plátano feliz a la derecha -->
    <path d="M46 19 C54 25 56 41 48 52 C42 58 34 57 31 51 C38 49 42 40 42 29 C42 24 43 20 46 19 Z" fill="#facc15" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M45 19 L47 15 L50 19" fill="#78350f" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
    <!-- Carita feliz del plátano -->
    <circle cx="44" cy="36" r="2.1" fill="#0f172a"/>
    <circle cx="49.5" cy="35" r="2.1" fill="#0f172a"/>
    <circle cx="43.4" cy="35.3" r="0.7" fill="#ffffff"/>
    <circle cx="48.9" cy="34.3" r="0.7" fill="#ffffff"/>
    <path d="M44 41 Q47.5 44.5 50.5 40.5" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round"/>
    <!-- Manzana roja brillante a la izquierda -->
    <path d="M25 25 C19 22 11 26 11 37 C11 48 18 57 23.5 57 C25.5 57 26 55.6 26.5 55.6 C27 55.6 27.5 57 29.5 57 C35 57 41 48 41 37 C41 26 33 22 27 25 Z" fill="#ef4444" stroke="#0f172a" stroke-width="2.3" stroke-linejoin="round"/>
    <ellipse cx="18" cy="33" rx="2.6" ry="5" fill="#fca5a5" opacity="0.6" transform="rotate(-15 18 33)"/>
    <!-- Tallo y hoja verde -->
    <path d="M26 25 C26 20 28 17 31 15" fill="none" stroke="#78350f" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M26.5 23 C29 17 36 16 38 20 C35 24 30 25 26.5 23 Z" fill="#22c55e" stroke="#0f172a" stroke-width="1.7" stroke-linejoin="round"/>
    <!-- Ojos grandes y sonrisa alegre de la manzana -->
    <ellipse cx="21.5" cy="38.5" rx="3.4" ry="3.8" fill="#ffffff" stroke="#0f172a" stroke-width="1.5"/>
    <ellipse cx="31.5" cy="38.5" rx="3.4" ry="3.8" fill="#ffffff" stroke="#0f172a" stroke-width="1.5"/>
    <circle cx="22.1" cy="38.8" r="1.8" fill="#0f172a"/>
    <circle cx="32.1" cy="38.8" r="1.8" fill="#0f172a"/>
    <circle cx="21.4" cy="37.6" r="0.8" fill="#ffffff"/>
    <circle cx="31.4" cy="37.6" r="0.8" fill="#ffffff"/>
    <path d="M22.5 45.5 Q26.5 51 30.5 45.5 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.7" stroke-linejoin="round"/>
    <circle cx="17.5" cy="43.5" r="2" fill="#fda4af" opacity="0.85"/>
    <circle cx="35.5" cy="43.5" r="2" fill="#fda4af" opacity="0.85"/>
  </svg>`,
};
