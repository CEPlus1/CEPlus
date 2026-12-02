import { GlobalBrandingConfig } from '../types';

interface CePlusLogoProps {
  compact?: boolean;
  inverted?: boolean;
  className?: string;
  branding?: Pick<
    GlobalBrandingConfig,
    'platformName' | 'subtitle' | 'logoDataUrl' | 'primaryColor' | 'accentColor'
  >;
}

/**
 * Logotipo SVG minimalista de CEPlus (Comedores Escolares Plus):
 * Soporta marca personalizada global (nombre, subtítulo, colores corporativos y
 * logotipo propio subido desde el Panel de Administración).
 */
export function CePlusLogo({
  compact = false,
  inverted = false,
  className = '',
  branding,
}: CePlusLogoProps) {
  const platformName = branding?.platformName?.trim() || 'CEPlus';
  const subtitle = branding?.subtitle?.trim() || 'Comedores Escolares Plus';
  const accentColor = branding?.accentColor || '#0F2942';
  const primaryColor = branding?.primaryColor || '#064E3B';
  const customLogo = branding?.logoDataUrl;
  const isDefaultName = platformName.toLowerCase() === 'ceplus';

  return (
    <div className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      {customLogo ? (
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border ${
            inverted
              ? 'border-white/20 bg-white/95'
              : 'border-slate-200 bg-white'
          } ${compact ? 'h-8 w-8 p-0.5' : 'h-9 w-9 p-1'}`}
        >
          <img
            src={customLogo}
            alt={`Logotipo de ${platformName}`}
            className="h-full w-full object-contain"
          />
        </div>
      ) : (
        <svg
          width={compact ? 32 : 38}
          height={compact ? 32 : 38}
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={`Logotipo ${platformName}`}
          className="shrink-0"
        >
          <rect
            width="40"
            height="40"
            rx="10"
            fill={inverted ? '#15385A' : accentColor}
            stroke={inverted ? 'rgba(255,255,255,0.16)' : 'none'}
          />
          <path
            d="M27.6 15.8A10.8 10.8 0 1 1 21.8 10.9"
            stroke="#FFFFFF"
            strokeWidth="2.15"
            strokeLinecap="round"
          />
          <path
            d="M12.6 25.4C12.6 18.8 17.4 14.8 24.2 14.8C24.2 21.6 20.1 26.4 13.8 26.4C13.2 26.4 12.6 26.0 12.6 25.4Z"
            fill="#10B981"
          />
          <path
            d="M14.4 24.8L21.3 17.9"
            stroke={accentColor}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M29.5 7.5V14.5M26 11H33"
            stroke="#34D399"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      )}

      <div className="min-w-0 leading-tight">
        <div
          className={`font-display text-base font-bold tracking-tight whitespace-nowrap truncate ${
            inverted ? 'text-white' : ''
          }`}
          style={!inverted ? { color: accentColor } : undefined}
        >
          {isDefaultName ? (
            <>
              CE
              <span
                className={inverted ? 'text-emerald-400' : ''}
                style={!inverted ? { color: primaryColor } : undefined}
              >
                Plus
              </span>
            </>
          ) : (
            platformName
          )}
        </div>
        {!compact && (
          <div
            className={`text-[11px] font-medium whitespace-nowrap truncate ${
              inverted ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}
