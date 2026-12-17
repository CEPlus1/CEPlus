import {
  ArrowLeft,
  Building2,
  CalendarDays,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  ClipboardEvent,
  FormEvent,
  KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  MIN_PASSWORD_LENGTH,
  authService,
  isLocalAuthMode,
} from '../services/authService';
import { AuthUser, GlobalAppConfig, NovedadItem } from '../types';
import { formatNovedadDate, sortNovedadesDesc } from '../utils/novedadesUtils';
import { CePlusLogo } from './CePlusLogo';

interface AuthScreenProps {
  globalConfig: GlobalAppConfig;
  novedades?: NovedadItem[];
  onAuthenticated: (user: AuthUser) => void;
}

type AuthStep =
  | 'login'
  | 'register'
  | 'verify_registration'
  | 'forgot_email'
  | 'forgot_reset'
  | 'admin_setup';

const EMPTY_DIGITS = ['', '', '', '', '', ''];

export function AuthScreen({
  globalConfig,
  novedades = [],
  onAuthenticated,
}: AuthScreenProps) {
  const { branding, featureFlags } = globalConfig;
  const openRegistration = featureFlags.openRegistration !== false;
  const sortedNovedades = useMemo(
    () => sortNovedadesDesc(novedades),
    [novedades]
  );

  const [step, setStep] = useState<AuthStep>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Campos de inicio de sesión
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Campos de registro
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [initialSchoolName, setInitialSchoolName] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Flujo de verificación por código de 6 dígitos enviado por correo real
  const [pendingEmail, setPendingEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(EMPTY_DIGITS);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Flujo de recuperación de contraseña
  const [forgotEmail, setForgotEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Configuración inicial segura del Superadministrador (si ADMIN_INITIAL_PASSWORD no está en entorno)
  const [adminSetupEmail, setAdminSetupEmail] = useState('');
  const [adminSetupPassword, setAdminSetupPassword] = useState('');
  const [adminSetupConfirm, setAdminSetupConfirm] = useState('');

  // Enfocar automáticamente la primera casilla del código al entrar en verificación
  useEffect(() => {
    if (step === 'verify_registration' || step === 'forgot_reset') {
      const id = window.setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [step]);

  const switchMainTab = (tab: 'login' | 'register') => {
    setStep(tab);
    setError(null);
    setNotice(null);
  };

  const resetOtpInputs = () => {
    setOtpDigits([...EMPTY_DIGITS]);
  };

  const handleOtpChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, '');
    if (!cleaned) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, 6).split('');
      setOtpDigits((prev) => {
        const next = [...prev];
        for (let i = 0; i < 6; i++) {
          if (chars[i] !== undefined) next[i] = chars[i];
        }
        return next;
      });
      const focusIdx = Math.min(cleaned.length, 5);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });

    if (index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!text) return;
    e.preventDefault();
    const next = [...EMPTY_DIGITS];
    for (let i = 0; i < text.length; i++) {
      next[i] = text[i];
    }
    setOtpDigits(next);
    otpInputRefs.current[Math.min(text.length, 5)]?.focus();
  };

  // 1. Iniciar sesión con Supabase Auth (y fallback seguro en servidor para cuenta base admin)
  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);

    try {
      const result = await authService.login(
        {
          email: loginEmail,
          password: loginPassword,
        },
        globalConfig
      );

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (result.requiresAdminSetup && result.email) {
        setAdminSetupEmail(result.email);
        setAdminSetupPassword(loginPassword.length >= MIN_PASSWORD_LENGTH ? loginPassword : '');
        setAdminSetupConfirm('');
        setStep('admin_setup');
        setNotice(
          'Primer acceso de Superadministrador detectado. Confirma tu contraseña inicial segura para activar esta cuenta en el servidor.'
        );
        return;
      }

      if (result.requiresVerification && result.email) {
        setPendingEmail(result.email);
        resetOtpInputs();
        setStep('verify_registration');
        setNotice(
          'Tu correo aún está pendiente de verificación. Introduce el código de 6 dígitos recibido o pulsa «Reenviar código».'
        );
        return;
      }

      if (result.user) {
        onAuthenticated(result.user);
      }
    } finally {
      setBusy(false);
    }
  };

  // 1b. Activar contraseña inicial del Superadministrador en servidor
  const handleAdminSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const result = await authService.claimSuperadminPassword({
        email: adminSetupEmail,
        password: adminSetupPassword,
        confirmPassword: adminSetupConfirm,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onAuthenticated(result.user);
    } finally {
      setBusy(false);
    }
  };

  // 2. Registro de cuenta nueva con Supabase Auth (signUp)
  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!openRegistration) {
      setError(
        'El registro abierto de nuevos usuarios está desactivado por el administrador.'
      );
      return;
    }

    if (regPassword.length < MIN_PASSWORD_LENGTH) {
      setError(
        `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`
      );
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setBusy(true);
    try {
      const result = await authService.register(
        {
          fullName,
          email: regEmail,
          password: regPassword,
          confirmPassword: regConfirmPassword,
          initialSchoolName: initialSchoolName.trim() || undefined,
        },
        globalConfig
      );

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (!result.requiresVerification && result.user) {
        onAuthenticated(result.user);
        return;
      }

      setPendingEmail(result.email);
      resetOtpInputs();
      setStep('verify_registration');
      setNotice(
        'Te hemos enviado un código de verificación de 6 dígitos a tu correo electrónico.'
      );
    } finally {
      setBusy(false);
    }
  };

  // 3. Verificar código OTP de 6 dígitos con Supabase Auth (verifyOtp type: 'signup')
  const handleVerifyRegistrationSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const code = otpDigits.join('');
    if (code.length !== 6) {
      setError('Introduce los 6 dígitos del código de verificación.');
      return;
    }

    setBusy(true);
    try {
      const result = await authService.verifyRegistrationCode(
        pendingEmail,
        code,
        globalConfig
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onAuthenticated(result.user);
    } finally {
      setBusy(false);
    }
  };

  // 4. Reenviar código por correo real
  const handleResendCode = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const purpose =
        step === 'forgot_reset' ? 'reset_password' : 'verify_email';
      const result = await authService.resendCode(pendingEmail, purpose);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      resetOtpInputs();
      setNotice(
        'Hemos reenviado un nuevo código de 6 dígitos a tu correo electrónico.'
      );
    } finally {
      setBusy(false);
    }
  };

  // 5. Solicitar recuperación de contraseña
  const handleForgotRequestSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);

    try {
      const result = await authService.requestPasswordReset(forgotEmail);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPendingEmail(result.email);
      resetOtpInputs();
      setNewPassword('');
      setConfirmNewPassword('');
      setStep('forgot_reset');
      setNotice(
        'Revisa tu correo electrónico: te hemos enviado el código de 6 dígitos para restablecer tu contraseña.'
      );
    } finally {
      setBusy(false);
    }
  };

  // 6. Confirmar restablecimiento de contraseña
  const handleConfirmResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const code = otpDigits.join('');
    if (code.length !== 6) {
      setError('Introduce los 6 dígitos del código de recuperación.');
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(
        `La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`
      );
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Las contraseñas nuevas no coinciden.');
      return;
    }

    setBusy(true);
    try {
      const result = await authService.confirmPasswordReset({
        email: pendingEmail,
        code,
        newPassword,
        confirmPassword: confirmNewPassword,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setLoginEmail(pendingEmail);
      setLoginPassword('');
      setStep('login');
      setNotice(
        'Contraseña actualizada correctamente. Ya puedes iniciar sesión con tu nueva clave.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:grid lg:grid-cols-12">
      {/* Columna izquierda editorial (identidad de marca global) */}
      <section
        className="relative flex flex-col justify-between px-6 py-8 text-white lg:col-span-5 lg:px-12 lg:py-12"
        style={{ backgroundColor: branding.accentColor || '#0F2942' }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)',
            backgroundSize: '24px 24px',
          }}
        />

        <div className="relative z-10">
          <CePlusLogo inverted branding={branding} />

          <div className="mt-10 lg:mt-16 max-w-md">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-400">
              Gestión integral de comedores escolares
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Planificación nutricional, escandallos y normativa en la nube.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-300">
              Cada cuenta dispone de su espacio privado sincronizado en la nube para gestionar centros escolares, fichas técnicas oficiales, pedidos a proveedores y auditoría higiénico-sanitaria desde cualquier dispositivo.
            </p>
          </div>

          <dl className="mt-10 space-y-5 border-t border-white/10 pt-8 max-w-md">
            <div className="flex items-start gap-3">
              <CalendarDays
                className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <div>
                <dt className="text-sm font-semibold text-white">
                  Calendarios reales y control de festivos
                </dt>
                <dd className="mt-0.5 text-xs text-slate-300">
                  Sincronizado con el calendario escolar real, días no lectivos y ajuste automático de pedidos y costes.
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <div>
                <dt className="text-sm font-semibold text-white">
                  Motor normativo y fichas técnicas oficiales
                </dt>
                <dd className="mt-0.5 text-xs text-slate-300">
                  Analiza pliegos autonómicos en PDF, importa listados de platos con escandallos automáticos y exporta con tu plantilla.
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Cloud
                className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <div>
                <dt className="text-sm font-semibold text-white">
                  Sincronización en la nube y respaldo local
                </dt>
                <dd className="mt-0.5 text-xs text-slate-300">
                  Tus centros, recetas y albaranes se guardan automáticamente en tu cuenta en la nube con copia de respaldo local.
                </dd>
              </div>
            </div>
          </dl>

          {sortedNovedades.length > 0 && (
            <div
              data-testid="login-novedades-section"
              className="mt-8 max-w-md border-t border-white/15 pt-6"
            >
              <div className="flex items-center gap-2">
                <Megaphone
                  className="h-3.5 w-3.5 text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">
                  Novedades
                </h2>
              </div>

              <ul className="mt-3.5 max-h-56 space-y-2.5 overflow-y-auto pr-1">
                {sortedNovedades.slice(0, 6).map((item) => (
                  <li
                    key={item.id}
                    data-testid="login-novedad-item"
                    className="rounded-lg border border-white/10 bg-white/[0.06] px-3.5 py-2.5"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      {item.titulo ? (
                        <p className="text-xs font-semibold text-white">
                          {item.titulo}
                        </p>
                      ) : (
                        <span className="sr-only">Novedad</span>
                      )}
                      <time
                        dateTime={item.created_at}
                        className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-emerald-300/90"
                      >
                        {formatNovedadDate(item.created_at)}
                      </time>
                    </div>
                    <p
                      className={`${item.titulo ? 'mt-1' : 'mt-0.5'} whitespace-pre-line text-xs leading-relaxed text-slate-200`}
                    >
                      {item.texto}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <p className="relative z-10 mt-10 text-xs text-slate-400">
          {isLocalAuthMode()
            ? 'Modo edición local (localStorage) · Datos privados por usuario'
            : 'Verificación real por correo electrónico · Datos privados por usuario'}
        </p>
      </section>

      {/* Columna derecha: formularios de acceso, registro y verificación */}
      <main className="flex items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7 lg:px-14">
        <div className="w-full max-w-md space-y-4">
          {branding.announcementEnabled && branding.announcementMessage.trim() && (
            <div
              role="status"
              data-testid="auth-global-announcement"
              className={`rounded-lg border px-4 py-3 text-xs font-medium ${
                branding.announcementTone === 'maintenance'
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : branding.announcementTone === 'warning'
                    ? 'border-orange-300 bg-orange-50 text-orange-950'
                    : 'border-slate-300 bg-white text-slate-800'
              }`}
            >
              {branding.announcementMessage}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
            {/* Pestañas principales: Iniciar sesión / Crear cuenta (respetando featureFlags.openRegistration) */}
            {(step === 'login' || step === 'register') && (
              openRegistration ? (
                <div
                  role="tablist"
                  aria-label="Modo de acceso"
                  className="mb-6 grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={step === 'login'}
                    onClick={() => switchMainTab('login')}
                    className={`rounded-md px-3 py-2 text-sm font-semibold whitespace-nowrap ${
                      step === 'login'
                        ? 'bg-white text-[#0F2942] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={step === 'register'}
                    onClick={() => switchMainTab('register')}
                    className={`rounded-md px-3 py-2 text-sm font-semibold whitespace-nowrap ${
                      step === 'register'
                        ? 'bg-white text-[#0F2942] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Crear cuenta
                  </button>
                </div>
              ) : (
                <div
                  data-testid="registration-closed-notice"
                  className="mb-5 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600"
                >
                  El registro abierto de nuevas cuentas está desactivado por el administrador. Inicia sesión con tu cuenta autorizada.
                </div>
              )
            )}

            {/* Mensajes de estado */}
            {error && (
              <div
                role="alert"
                className="mb-5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 text-emerald-700 shrink-0"
                  aria-hidden="true"
                />
                <span>{notice}</span>
              </div>
            )}

            {/* VISTA 1: INICIAR SESIÓN */}
            {step === 'login' && (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Accede a tu espacio {branding.platformName}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Introduce tus credenciales para abrir tus colegios y menús.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="login-email"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Usuario
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="login-email"
                      type="text"
                      required
                      autoComplete="username"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="Usuario"
                      className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Contraseña
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(loginEmail.includes('@') ? loginEmail : '');
                        setError(null);
                        setNotice(null);
                        setStep('forgot_email');
                      }}
                      className="text-xs font-medium text-emerald-800 hover:text-emerald-950 hover:underline"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Contraseña"
                      className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      aria-label={
                        showLoginPassword
                          ? 'Ocultar contraseña'
                          : 'Mostrar contraseña'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 disabled:opacity-60"
                >
                  {busy ? 'Iniciando sesión...' : 'Iniciar sesión'}
                </button>
              </form>
            )}

            {/* VISTA 2: CREAR CUENTA */}
            {step === 'register' && (
              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Crea tu cuenta en CEPlus
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Te enviaremos un código de 6 dígitos a tu correo para activar tu espacio privado en la nube.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="reg-fullname"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nombre completo *
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="reg-fullname"
                      type="text"
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ej. María Gómez Serrano"
                      className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-email"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Correo electrónico *
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="reg-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="responsable@colegio.es"
                      className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="reg-password"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Contraseña *
                    </label>
                    <div className="relative">
                      <input
                        id="reg-password"
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={MIN_PASSWORD_LENGTH}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Mín. 8 caracteres"
                        className="w-full rounded-md border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((prev) => !prev)}
                        aria-label={
                          showRegPassword
                            ? 'Ocultar contraseña'
                            : 'Mostrar contraseña'
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                      >
                        {showRegPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-confirm-password"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Confirmar contraseña *
                    </label>
                    <input
                      id="reg-confirm-password"
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      minLength={MIN_PASSWORD_LENGTH}
                      autoComplete="new-password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Repite tu contraseña"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  Mínimo {MIN_PASSWORD_LENGTH} caracteres.{' '}
                  {regPassword.length > 0 && (
                    <span
                      className={
                        regPassword.length >= MIN_PASSWORD_LENGTH
                          ? 'font-medium text-emerald-800'
                          : 'font-medium text-amber-700'
                      }
                    >
                      ({regPassword.length}/{MIN_PASSWORD_LENGTH})
                    </span>
                  )}
                </p>

                <div>
                  <label
                    htmlFor="reg-school-name"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nombre del primer centro / colegio{' '}
                    <span className="font-normal text-slate-400">(opcional)</span>
                  </label>
                  <div className="relative">
                    <Building2
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="reg-school-name"
                      type="text"
                      value={initialSchoolName}
                      onChange={(e) => setInitialSchoolName(e.target.value)}
                      placeholder="Ej. CEIP Federico García Lorca"
                      className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 disabled:opacity-60"
                >
                  {busy
                    ? 'Enviando correo de verificación...'
                    : 'Crear cuenta y verificar correo'}
                </button>
              </form>
            )}

            {/* VISTA 3: VERIFICACIÓN DE CORREO CON CÓDIGO DE 6 DÍGITOS */}
            {step === 'verify_registration' && (
              <form
                onSubmit={handleVerifyRegistrationSubmit}
                className="space-y-5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setStep('register');
                    setError(null);
                    setNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Volver al registro
                </button>

                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Introduce el código enviado a tu correo
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    Hemos enviado un correo con tu código de verificación de 6 dígitos a{' '}
                    <strong className="font-semibold text-slate-900">
                      {pendingEmail}
                    </strong>
                    . Si no aparece en unos segundos, revisa tu carpeta de correo no deseado.
                  </p>
                </div>

                <div>
                  <span className="mb-2 block text-xs font-semibold text-slate-700">
                    Código de verificación
                  </span>

                  <div
                    className="grid grid-cols-6 gap-2"
                    role="group"
                    aria-label="Código de verificación de 6 dígitos"
                  >
                    {otpDigits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(el) => {
                          otpInputRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        aria-label={`Dígito ${index + 1} de 6`}
                        data-testid={`otp-digit-${index}`}
                        value={digit}
                        onChange={(e) => handleOtpChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        onPaste={handleOtpPaste}
                        className="h-12 w-full rounded-md border border-slate-300 bg-white text-center font-mono text-lg font-bold tabular-nums text-[#0F2942] focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/20"
                      />
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 disabled:opacity-50"
                >
                  {busy ? 'Verificando código...' : 'Verificar correo y acceder'}
                </button>

                <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
                  <span className="text-slate-500">¿No has recibido el código?</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResendCode}
                    className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 hover:text-emerald-950 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reenviar código
                  </button>
                </div>
              </form>
            )}

            {/* VISTA 4: RECUPERAR CONTRASEÑA - SOLICITAR CORREO */}
            {step === 'forgot_email' && (
              <form onSubmit={handleForgotRequestSubmit} className="space-y-5">
                <button
                  type="button"
                  onClick={() => {
                    setStep('login');
                    setError(null);
                    setNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Volver a iniciar sesión
                </button>

                <div>
                  <div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-[#0F2942]">
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Recuperar contraseña
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Indica el correo electrónico de tu cuenta y te enviaremos un código de 6 dígitos para establecer una nueva contraseña.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="forgot-email"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Correo electrónico de tu cuenta
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="nombre@colegio.es"
                      className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
                >
                  {busy ? 'Enviando código...' : 'Enviar código de recuperación'}
                </button>
              </form>
            )}

            {/* VISTA 5: RECUPERAR CONTRASEÑA - CÓDIGO + NUEVA CONTRASEÑA */}
            {step === 'forgot_reset' && (
              <form onSubmit={handleConfirmResetSubmit} className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setStep('forgot_email');
                    setError(null);
                    setNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Cambiar correo
                </button>

                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Restablecer contraseña
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Introduce el código enviado a{' '}
                    <strong className="font-semibold text-slate-900">
                      {pendingEmail}
                    </strong>{' '}
                    y elige tu nueva contraseña.
                  </p>
                </div>

                <div>
                  <span className="mb-2 block text-xs font-semibold text-slate-700">
                    Código de recuperación
                  </span>

                  <div
                    className="grid grid-cols-6 gap-2"
                    role="group"
                    aria-label="Código de recuperación de 6 dígitos"
                  >
                    {otpDigits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(el) => {
                          otpInputRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        aria-label={`Dígito de recuperación ${index + 1} de 6`}
                        data-testid={`reset-otp-digit-${index}`}
                        value={digit}
                        onChange={(e) => handleOtpChange(index, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                        onPaste={handleOtpPaste}
                        className="h-11 w-full rounded-md border border-slate-300 bg-white text-center font-mono text-base font-bold tabular-nums text-[#0F2942] focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/20"
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nueva contraseña (mín. {MIN_PASSWORD_LENGTH} caracteres)
                  </label>
                  <div className="relative">
                    <input
                      id="reset-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={MIN_PASSWORD_LENGTH}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Nueva contraseña segura"
                      className="w-full rounded-md border border-slate-300 bg-white py-2 pl-3 pr-10 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={
                        showNewPassword
                          ? 'Ocultar nueva contraseña'
                          : 'Mostrar nueva contraseña'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Confirmar nueva contraseña
                  </label>
                  <input
                    id="reset-confirm-password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Repite la nueva contraseña"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                >
                  {busy ? 'Actualizando contraseña...' : 'Guardar nueva contraseña'}
                </button>

                <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                  <span className="text-slate-500">¿No recibiste el correo?</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResendCode}
                    className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 hover:text-emerald-950 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reenviar código
                  </button>
                </div>
              </form>
            )}
            {/* VISTA 6: ACTIVACIÓN DE CONTRASEÑA INICIAL DE SUPERADMINISTRADOR */}
            {step === 'admin_setup' && (
              <form onSubmit={handleAdminSetupSubmit} className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setStep('login');
                    setError(null);
                    setNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Volver a iniciar sesión
                </button>

                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Activar cuenta de Superadministrador
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Define la contraseña inicial segura para{' '}
                    <strong className="font-semibold text-slate-900">
                      {adminSetupEmail}
                    </strong>{' '}
                    (mínimo {MIN_PASSWORD_LENGTH} caracteres). Se almacenará cifrada únicamente en el servidor.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="admin-setup-pass"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Contraseña inicial de Superadministrador *
                  </label>
                  <input
                    id="admin-setup-pass"
                    type="password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={adminSetupPassword}
                    onChange={(e) => setAdminSetupPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-setup-confirm"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Confirmar contraseña *
                  </label>
                  <input
                    id="admin-setup-confirm"
                    type="password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={adminSetupConfirm}
                    onChange={(e) => setAdminSetupConfirm(e.target.value)}
                    placeholder="Repite la contraseña"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  data-testid="admin-setup-submit"
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                >
                  {busy
                    ? 'Activando cuenta...'
                    : 'Activar Superadministrador y acceder'}
                </button>
              </form>
            )}
          </div>

          <p className="mt-5 text-center text-[11px] text-slate-500">
            {branding.platformName} · {branding.subtitle} · Autenticación y sincronización en la nube
          </p>
        </div>
      </main>
    </div>
  );
}
