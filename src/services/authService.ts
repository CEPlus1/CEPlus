import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { AuthUser, GlobalAppConfig, UserRole } from '../types';
import { isSupabaseConfigured, supabase } from './supabaseClient';

/**
 * ============================================================================
 * CEPlus — Servicio de Autenticación Dual (Modo Local Preview + Supabase Auth)
 * ============================================================================
 * - En entorno de vista previa local sin conexión activa a Supabase:
 *     * Opera completamente en modo local (`localStorage`) con cuentas aisladas.
 *     * Precarga automáticamente la cuenta base de Superadministrador (`role: 'admin'`)
 *       ya verificada: `pablorenzogil@gmail.com` (contraseña inicial local: `admin`),
 *       sin bloquear el inicio de sesión por la regla de longitud mínima de 8 caracteres.
 * - En producción con Supabase configurado (`VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`):
 *     * Registro: supabase.auth.signUp({ email, password })
 *     * Verificación 6 dígitos: supabase.auth.verifyOtp({ email, token, type: 'signup' })
 *     * Login: supabase.auth.signInWithPassword({ email, password })
 *     * Cierre de sesión: supabase.auth.signOut()
 */

export const MIN_PASSWORD_LENGTH = 8;
export const DEFAULT_ADMIN_EMAIL = 'pablorenzogil@gmail.com';
export const LOGIN_USERNAME_DOMAIN = 'ceplus.app';
export const LOCAL_SEED_ADMIN_ID = 'local-admin-pablorenzogil';
export const LOCAL_SEED_ADMIN_EMAIL = 'pablorenzogil@gmail.com';
export const LOCAL_SEED_TINCER_ID = 'local-user-ceiptincer';
export const LOCAL_SEED_TINCER_EMAIL = 'ceiptincer@ceplus.app';

const LOCAL_USERS_STORAGE_KEY = 'ceplus_local_auth_users_v1';
const LOCAL_SESSION_STORAGE_KEY = 'ceplus_local_auth_session_v1';

interface LocalAccountRecord {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  verified: boolean;
  active: boolean;
  createdAt: string;
  initialSchoolName?: string;
  passwordSalt: string;
  passwordHash: string;
}

interface LocalSessionRecord {
  userId: string;
  email: string;
}

let adminEmailOverride: string | null = null;
let superadminMemoryToken: string | null = null;

export function setAdminEmailForTests(email: string | null): void {
  adminEmailOverride = email ? normalizeEmail(email) : null;
}

export function getConfiguredAdminEmail(): string {
  if (adminEmailOverride) return adminEmailOverride;
  const metaEnv = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  )?.env;
  const fromVite = metaEnv?.VITE_ADMIN_EMAIL;
  const fromNode =
    typeof process !== 'undefined' && process.env
      ? process.env.VITE_ADMIN_EMAIL
      : undefined;
  return (
    normalizeEmail(fromVite || fromNode || DEFAULT_ADMIN_EMAIL) ||
    DEFAULT_ADMIN_EMAIL
  );
}

export function isSeedAdminUser(
  user: Pick<AuthUser, 'id' | 'email'> | null | undefined
): boolean {
  if (!user) return false;
  return (
    user.id === LOCAL_SEED_ADMIN_ID ||
    normalizeEmail(user.email) === LOCAL_SEED_ADMIN_EMAIL
  );
}

/**
 * SHA-256 determinista en JavaScript puro para hashear contraseñas locales en vista previa
 * sin depender de crypto.subtle (que requiere contexto seguro HTTPS) ni almacenar texto plano.
 */
function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, W[i - 15]) ^ rotr(18, W[i - 15]) ^ (W[i - 15] >>> 3);
      const s1 = rotr(17, W[i - 2]) ^ rotr(19, W[i - 2]) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

function hashLocalPassword(password: string, salt: string): string {
  return sha256Hex(`${salt}:${password}`);
}

const LOCAL_SEED_ADMIN_SALT = 'ceplus-local-preview-v1';
const LOCAL_SEED_ADMIN_HASH = hashLocalPassword('admin', LOCAL_SEED_ADMIN_SALT);
const LOCAL_SEED_TINCER_SALT = 'ceplus-local-tincer-v1';
const LOCAL_SEED_TINCER_HASH =
  'd3ea19e245d3907f7a642d013a2c9f9a3e6e322593301710ea89584903ee398c';

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  initialSchoolName?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface PasswordResetConfirmPayload {
  email: string;
  code: string;
  newPassword: string;
  confirmPassword: string;
}

export type AuthOperationResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

/** Interfaz mínima de supabase.auth para permitir pruebas unitarias limpias sin red. */
export interface SupabaseAuthLike {
  getUser?: () => Promise<{
    data: { user: User | null };
    error: { message: string } | null;
  }>;
  getSession: () => Promise<{
    data: { session: Session | null };
    error: { message: string } | null;
  }>;
  onAuthStateChange: (
    callback: (event: AuthChangeEvent, session: Session | null) => void
  ) => { data: { subscription: { unsubscribe: () => void } } };
  signUp: (credentials: {
    email: string;
    password: string;
    options?: { data?: Record<string, unknown> };
  }) => Promise<{
    data: { user: User | null; session: Session | null };
    error: { message: string; status?: number } | null;
  }>;
  verifyOtp: (params: {
    email: string;
    token: string;
    type: 'signup' | 'recovery';
  }) => Promise<{
    data: { user: User | null; session: Session | null };
    error: { message: string; status?: number } | null;
  }>;
  resend: (params: {
    type: 'signup';
    email: string;
  }) => Promise<{
    error: { message: string; status?: number } | null;
  }>;
  signInWithPassword: (credentials: {
    email: string;
    password: string;
  }) => Promise<{
    data: { user: User | null; session: Session | null };
    error: { message: string; status?: number } | null;
  }>;
  resetPasswordForEmail: (email: string) => Promise<{
    error: { message: string; status?: number } | null;
  }>;
  updateUser: (attributes: { password: string }) => Promise<{
    data: { user: User | null };
    error: { message: string; status?: number } | null;
  }>;
  signOut: () => Promise<{
    error: { message: string } | null;
  }>;
}

let authClientOverride: SupabaseAuthLike | null = null;
let localStorageOverrideForTests: Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
> | null = null;

function getAuthClient(): SupabaseAuthLike {
  return authClientOverride ?? (supabase.auth as unknown as SupabaseAuthLike);
}

/** Indica si el servicio debe operar en modo local (`localStorage`) sin depender de Supabase. */
export function isLocalAuthMode(): boolean {
  if (authClientOverride !== null) return false;
  return !isSupabaseConfigured();
}

/** Permite inyectar un cliente simulado de Supabase Auth en pruebas unitarias (node:test). */
export function setSupabaseAuthClientForTests(client: SupabaseAuthLike | null): void {
  authClientOverride = client;
}

/** Permite inyectar un localStorage en memoria para pruebas unitarias de modo local. */
export function setLocalAuthStorageForTests(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
): void {
  localStorageOverrideForTests = storage;
}

function getLocalStorageHandle(): Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
> | null {
  if (localStorageOverrideForTests) return localStorageOverrideForTests;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function normalizeEmail(raw: string): string {
  return String(raw ?? '').trim().toLowerCase();
}

/**
 * Resuelve un identificador de inicio de sesión flexible (nombre de usuario o correo):
 * - Si ya contiene '@', se normaliza tal cual como correo electrónico.
 * - Si no contiene '@', elimina espacios, convierte a minúsculas y añade '@ceplus.app'.
 */
export function resolveLoginIdentifierToEmail(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) {
    return normalizeEmail(trimmed);
  }
  const cleanUsername = trimmed.replace(/\s+/g, '').toLowerCase();
  if (!cleanUsername) return '';
  return `${cleanUsername}@${LOGIN_USERNAME_DOMAIN}`;
}

export function isValidEmailFormat(raw: string): boolean {
  const email = normalizeEmail(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function formatUserAuditLabel(
  user: Pick<AuthUser, 'fullName' | 'email'>
): string {
  const name = user.fullName.trim();
  const email = normalizeEmail(user.email);
  return name ? `${name} (${email})` : email;
}

/**
 * Garantiza que exista en `localStorage` la cuenta de Superadministrador local precargada
 * (`pablorenzogil@gmail.com`, ya verificada y con rol `admin`) lista para entrar de inmediato.
 */
export function ensureLocalSeedAdminAccount(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): LocalAccountRecord[] {
  const storage = storageOverride ?? getLocalStorageHandle();
  let accounts: LocalAccountRecord[] = [];

  if (storage) {
    try {
      const raw = storage.getItem(LOCAL_USERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          accounts = parsed.filter(
            (item): item is LocalAccountRecord =>
              Boolean(item && typeof item === 'object' && typeof item.email === 'string')
          );
        }
      }
    } catch {
      accounts = [];
    }
  }

  let mutated = false;

  const hasSeedAdmin = accounts.some(
    (acc) => normalizeEmail(acc.email) === LOCAL_SEED_ADMIN_EMAIL
  );

  if (!hasSeedAdmin) {
    accounts.unshift({
      id: LOCAL_SEED_ADMIN_ID,
      fullName: 'Pablo Lorenzo',
      email: LOCAL_SEED_ADMIN_EMAIL,
      role: 'admin',
      verified: true,
      active: true,
      createdAt: new Date().toISOString(),
      passwordSalt: LOCAL_SEED_ADMIN_SALT,
      passwordHash: LOCAL_SEED_ADMIN_HASH,
    });
    mutated = true;
  }

  const hasSeedTincer = accounts.some(
    (acc) => normalizeEmail(acc.email) === LOCAL_SEED_TINCER_EMAIL
  );

  if (!hasSeedTincer) {
    accounts.push({
      id: LOCAL_SEED_TINCER_ID,
      fullName: 'CEIP Tincer',
      email: LOCAL_SEED_TINCER_EMAIL,
      role: 'user',
      verified: true,
      active: true,
      createdAt: new Date().toISOString(),
      initialSchoolName: 'CEIP Tincer',
      passwordSalt: LOCAL_SEED_TINCER_SALT,
      passwordHash: LOCAL_SEED_TINCER_HASH,
    });
    mutated = true;
  }

  if (mutated && storage) {
    try {
      storage.setItem(LOCAL_USERS_STORAGE_KEY, JSON.stringify(accounts));
    } catch {
      // Silenciar error de cuota
    }
  }

  return accounts;
}

function saveLocalAccounts(
  accounts: LocalAccountRecord[],
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): void {
  const storage = storageOverride ?? getLocalStorageHandle();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_USERS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // Silenciar error de cuota
  }
}

function saveLocalSession(
  record: LocalSessionRecord | null,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): void {
  const storage = storageOverride ?? getLocalStorageHandle();
  if (!storage) return;
  try {
    if (!record) {
      storage.removeItem(LOCAL_SESSION_STORAGE_KEY);
    } else {
      storage.setItem(LOCAL_SESSION_STORAGE_KEY, JSON.stringify(record));
    }
  } catch {
    // Silenciar error de cuota
  }
}

function readLocalSession(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): LocalSessionRecord | null {
  const storage = storageOverride ?? getLocalStorageHandle();
  if (!storage) return null;
  try {
    const raw = storage.getItem(LOCAL_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalSessionRecord>;
    if (typeof parsed.email === 'string' && parsed.email) {
      return {
        userId: String(parsed.userId ?? ''),
        email: normalizeEmail(parsed.email),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function mapLocalAccountToAuthUser(
  account: LocalAccountRecord,
  globalConfig?: Pick<GlobalAppConfig, 'users'> | null
): AuthUser {
  const email = normalizeEmail(account.email);
  const role = resolveUserRole({
    email,
    userMetadata: { role: account.role },
    globalConfig,
  });
  const active =
    account.active !== false && !isUserAccountDeactivated(email, globalConfig);

  return {
    id: account.id,
    fullName: account.fullName,
    email,
    role,
    active,
    verified: account.verified !== false,
    createdAt: account.createdAt,
    initialSchoolName: account.initialSchoolName,
  };
}

/**
 * Resuelve el rol efectivo (`admin` | `user`) de un usuario:
 * 1. Coincidencia con `VITE_ADMIN_EMAIL` (por defecto `pablorenzogil@gmail.com`) -> siempre `admin`.
 * 2. Campo `role: 'admin'` en `app_metadata` o `user_metadata` de Supabase -> `admin`.
 * 3. Rol asignado por un administrador en el directorio global (`globalConfig.users`).
 * 4. Por defecto -> `user`.
 */
export function resolveUserRole(params: {
  email?: string | null;
  appMetadata?: Record<string, unknown> | null;
  userMetadata?: Record<string, unknown> | null;
  globalConfig?: Pick<GlobalAppConfig, 'users'> | null;
}): UserRole {
  const email = normalizeEmail(params.email ?? '');
  if (email && email === getConfiguredAdminEmail()) {
    return 'admin';
  }
  const appRole = String(params.appMetadata?.role ?? '').trim().toLowerCase();
  const userRole = String(params.userMetadata?.role ?? '').trim().toLowerCase();
  if (appRole === 'admin' || userRole === 'admin') {
    return 'admin';
  }
  if (email && params.globalConfig?.users) {
    const managed = params.globalConfig.users.find(
      (u) => normalizeEmail(u.email) === email
    );
    if (managed?.role === 'admin') {
      return 'admin';
    }
  }
  return 'user';
}

/** Comprueba si una cuenta ha sido desactivada en el Panel de Administración. */
export function isUserAccountDeactivated(
  email: string,
  globalConfig?: Pick<GlobalAppConfig, 'users'> | null
): boolean {
  const normalized = normalizeEmail(email);
  if (
    !normalized ||
    normalized === getConfiguredAdminEmail() ||
    normalized === LOCAL_SEED_ADMIN_EMAIL
  ) {
    return false;
  }
  const managed = globalConfig?.users.find(
    (u) => normalizeEmail(u.email) === normalized
  );
  return managed ? managed.active === false : false;
}

export function mapSupabaseUser(
  sbUser: User,
  globalConfig?: Pick<GlobalAppConfig, 'users'> | null
): AuthUser {
  const metadata = (sbUser.user_metadata ?? {}) as Record<string, unknown>;
  const appMetadata = (sbUser.app_metadata ?? {}) as Record<string, unknown>;
  const email = normalizeEmail(sbUser.email ?? '');
  const metaName =
    typeof metadata.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : email.split('@')[0] || 'Usuario';
  const metaSchool =
    typeof metadata.initial_school_name === 'string' &&
    metadata.initial_school_name.trim()
      ? metadata.initial_school_name.trim()
      : undefined;

  const role = resolveUserRole({
    email,
    appMetadata,
    userMetadata: metadata,
    globalConfig,
  });
  const active = !isUserAccountDeactivated(email, globalConfig);

  return {
    id: sbUser.id,
    fullName: metaName,
    email,
    role,
    active,
    verified: Boolean(sbUser.email_confirmed_at || sbUser.confirmed_at),
    createdAt: sbUser.created_at || new Date().toISOString(),
    initialSchoolName: metaSchool,
  };
}

export function translateSupabaseAuthError(rawMessage: string | undefined): string {
  const msg = String(rawMessage ?? '').trim();
  const lower = msg.toLowerCase();

  if (!msg) {
    return 'No se pudo completar la operación de autenticación. Inténtalo de nuevo.';
  }
  if (lower.includes('invalid api key') || lower.includes('no api key')) {
    return 'La clave pública (Anon Key) de Supabase no es válida. Verifica VITE_SUPABASE_ANON_KEY con la clave anon public de tu proyecto en Supabase.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Usuario, correo electrónico o contraseña incorrectos.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Tu correo electrónico aún no está verificado. Introduce el código de 6 dígitos enviado a tu bandeja o solicita uno nuevo.';
  }
  if (
    lower.includes('user already registered') ||
    lower.includes('already been registered')
  ) {
    return 'Ya existe una cuenta registrada con ese correo electrónico. Inicia sesión o recupera tu contraseña.';
  }
  if (
    lower.includes('token has expired') ||
    (lower.includes('invalid') && lower.includes('otp')) ||
    lower.includes('otp_expired') ||
    lower.includes('expired or is invalid')
  ) {
    return 'El código de 6 dígitos es incorrecto o ha caducado. Solicita uno nuevo pulsando «Reenviar código».';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('too many requests') ||
    lower.includes('security purposes')
  ) {
    return 'Has solicitado demasiados correos seguidos. Espera un minuto antes de volver a intentarlo.';
  }
  if (lower.includes('password should be at least')) {
    return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (
    lower.includes('same password') ||
    lower.includes('different from the old password')
  ) {
    return 'La nueva contraseña debe ser diferente a la contraseña anterior.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'No se pudo conectar con Supabase. Comprueba tu conexión a internet y la URL del proyecto.';
  }
  return msg;
}

class SupabaseAuthService {
  async getSuperadminStatus(): Promise<{
    configuredEmail: string;
    needsInitialSetup: boolean;
    authenticated: boolean;
  } | null> {
    if (isLocalAuthMode()) {
      ensureLocalSeedAdminAccount();
      return {
        configuredEmail: getConfiguredAdminEmail(),
        needsInitialSetup: false,
        authenticated: Boolean(readLocalSession()),
      };
    }
    if (typeof fetch !== 'function') return null;
    try {
      const headers: Record<string, string> = {};
      if (superadminMemoryToken) {
        headers.Authorization = `Bearer ${superadminMemoryToken}`;
      }
      const res = await fetch('/api/admin-auth/status', { headers });
      if (!res.ok) return null;
      return (await res.json()) as {
        configuredEmail: string;
        needsInitialSetup: boolean;
        authenticated: boolean;
      };
    } catch {
      return null;
    }
  }

  async claimSuperadminPassword(params: {
    email: string;
    password: string;
    confirmPassword: string;
  }): Promise<AuthOperationResult<{ user: AuthUser }>> {
    const email = normalizeEmail(params.email);
    const password = String(params.password ?? '');
    const confirmPassword = String(params.confirmPassword ?? '');

    if (password.length < MIN_PASSWORD_LENGTH) {
      return {
        ok: false,
        error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      };
    }
    if (password !== confirmPassword) {
      return {
        ok: false,
        error: 'Las contraseñas introducidas no coinciden.',
      };
    }

    try {
      const res = await fetch('/api/admin-auth/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthUser;
        error?: string;
      };
      if (!res.ok || !json.user || !json.token) {
        return {
          ok: false,
          error:
            json.error ||
            'No se pudo configurar la contraseña inicial de superadministrador.',
        };
      }
      superadminMemoryToken = json.token;
      return {
        ok: true,
        user: {
          ...json.user,
          role: 'admin',
          active: true,
          verified: true,
        },
      };
    } catch {
      return {
        ok: false,
        error: 'No se pudo contactar con el servidor de administración.',
      };
    }
  }

  private async tryServerSuperadminLogin(
    email: string,
    password: string
  ): Promise<
    | {
        handled: true;
        result: AuthOperationResult<{
          user?: AuthUser;
          requiresAdminSetup?: boolean;
          email?: string;
        }>;
      }
    | { handled: false }
  > {
    if (typeof fetch !== 'function' || authClientOverride !== null) {
      return { handled: false };
    }
    if (normalizeEmail(email) !== getConfiguredAdminEmail()) {
      return { handled: false };
    }
    try {
      const res = await fetch('/api/admin-auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthUser;
        needsInitialSetup?: boolean;
        error?: string;
      };
      if (json.needsInitialSetup) {
        return {
          handled: true,
          result: {
            ok: true,
            requiresAdminSetup: true,
            email,
          },
        };
      }
      if (res.ok && json.user && json.token) {
        superadminMemoryToken = json.token;
        return {
          handled: true,
          result: {
            ok: true,
            user: {
              ...json.user,
              role: 'admin',
              active: true,
              verified: true,
            },
          },
        };
      }
      if (res.status === 401) {
        return {
          handled: true,
          result: {
            ok: false,
            error: json.error || 'Correo electrónico o contraseña incorrectos.',
          },
        };
      }
      return { handled: false };
    } catch {
      return { handled: false };
    }
  }

  async getCurrentSessionUser(
    globalConfig?: Pick<GlobalAppConfig, 'users'> | null
  ): Promise<AuthUser | null> {
    if (isLocalAuthMode()) {
      const accounts = ensureLocalSeedAdminAccount();
      const session = readLocalSession();
      if (!session) return null;
      const found = accounts.find(
        (acc) =>
          acc.id === session.userId || normalizeEmail(acc.email) === session.email
      );
      if (!found) {
        saveLocalSession(null);
        return null;
      }
      const mapped = mapLocalAccountToAuthUser(found, globalConfig);
      if (mapped.active === false) {
        saveLocalSession(null);
        return null;
      }
      return mapped;
    }

    try {
      const authClient = getAuthClient();
      if (typeof authClient.getUser === 'function') {
        const { data: userData, error: userError } = await authClient.getUser();
        if (!userError && userData.user) {
          const mapped = mapSupabaseUser(userData.user, globalConfig);
          if (mapped.active === false) {
            await authClient.signOut();
            return null;
          }
          return mapped;
        }
      }

      const { data, error } = await authClient.getSession();
      if (!error && data.session?.user) {
        const mapped = mapSupabaseUser(data.session.user, globalConfig);
        if (mapped.active === false) {
          await authClient.signOut();
          return null;
        }
        return mapped;
      }
    } catch {
      // Continuar con verificación de sesión de superadmin en memoria
    }

    if (superadminMemoryToken && typeof fetch === 'function') {
      try {
        const res = await fetch('/api/admin-auth/verify', {
          headers: { Authorization: `Bearer ${superadminMemoryToken}` },
        });
        if (res.ok) {
          const json = (await res.json()) as { user?: AuthUser };
          if (json.user) {
            return { ...json.user, role: 'admin', active: true, verified: true };
          }
        }
        superadminMemoryToken = null;
      } catch {
        superadminMemoryToken = null;
      }
    }

    return null;
  }

  onAuthStateChange(
    callback: (user: AuthUser | null, event: AuthChangeEvent) => void,
    getGlobalConfig?: () => Pick<GlobalAppConfig, 'users'> | null
  ): () => void {
    if (isLocalAuthMode()) {
      return () => {
        // En modo local la sesión se gestiona de forma síncrona mediante localStorage
      };
    }

    const {
      data: { subscription },
    } = getAuthClient().onAuthStateChange((event, session) => {
      const mapped = session?.user
        ? mapSupabaseUser(session.user, getGlobalConfig?.())
        : null;
      callback(mapped, event);
    });
    return () => subscription.unsubscribe();
  }

  async register(
    payload: RegisterPayload,
    globalConfig?: Pick<GlobalAppConfig, 'users' | 'featureFlags'> | null
  ): Promise<
    AuthOperationResult<{
      email: string;
      requiresVerification: boolean;
      user?: AuthUser;
    }>
  > {
    if (globalConfig?.featureFlags?.openRegistration === false) {
      return {
        ok: false,
        error:
          'El registro abierto de nuevas cuentas está desactivado temporalmente por el administrador.',
      };
    }

    const fullName = String(payload.fullName ?? '').trim();
    const email = normalizeEmail(payload.email);
    const password = String(payload.password ?? '');
    const confirmPassword = String(payload.confirmPassword ?? '');
    const initialSchoolName = String(payload.initialSchoolName ?? '').trim();

    if (fullName.length < 2) {
      return {
        ok: false,
        error: 'Introduce tu nombre completo (mínimo 2 caracteres).',
      };
    }
    if (!isValidEmailFormat(email)) {
      return {
        ok: false,
        error: 'Introduce un correo electrónico con formato válido.',
      };
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return {
        ok: false,
        error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      };
    }
    if (password !== confirmPassword) {
      return {
        ok: false,
        error: 'Las contraseñas introducidas no coinciden.',
      };
    }

    if (isLocalAuthMode()) {
      const accounts = ensureLocalSeedAdminAccount();
      if (accounts.some((acc) => normalizeEmail(acc.email) === email)) {
        return {
          ok: false,
          error:
            'Ya existe una cuenta registrada con ese correo electrónico. Inicia sesión o recupera tu contraseña.',
        };
      }

      const salt = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const newRecord: LocalAccountRecord = {
        id: `local-user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fullName,
        email,
        role: email === getConfiguredAdminEmail() ? 'admin' : 'user',
        verified: true,
        active: true,
        createdAt: new Date().toISOString(),
        initialSchoolName: initialSchoolName || undefined,
        passwordSalt: salt,
        passwordHash: hashLocalPassword(password, salt),
      };

      const updatedAccounts = [...accounts, newRecord];
      saveLocalAccounts(updatedAccounts);
      saveLocalSession({ userId: newRecord.id, email: newRecord.email });

      return {
        ok: true,
        email,
        requiresVerification: false,
        user: mapLocalAccountToAuthUser(newRecord, globalConfig),
      };
    }

    try {
      const { data, error } = await getAuthClient().signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            initial_school_name: initialSchoolName || undefined,
            role: email === getConfiguredAdminEmail() ? 'admin' : 'user',
          },
        },
      });

      if (error) {
        return {
          ok: false,
          error: translateSupabaseAuthError(error.message),
        };
      }

      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        return {
          ok: false,
          error:
            'Ya existe una cuenta registrada con ese correo electrónico. Inicia sesión o recupera tu contraseña.',
        };
      }

      if (data.session && data.user) {
        return {
          ok: true,
          email,
          requiresVerification: false,
          user: mapSupabaseUser(data.user, globalConfig),
        };
      }

      return {
        ok: true,
        email,
        requiresVerification: true,
      };
    } catch (err) {
      return {
        ok: false,
        error: translateSupabaseAuthError(
          err instanceof Error ? err.message : undefined
        ),
      };
    }
  }

  async verifyRegistrationCode(
    rawEmail: string,
    rawCode: string,
    globalConfig?: Pick<GlobalAppConfig, 'users'> | null
  ): Promise<AuthOperationResult<{ user: AuthUser }>> {
    const email = normalizeEmail(rawEmail);
    const cleanCode = String(rawCode ?? '').replace(/\D/g, '');

    if (cleanCode.length !== 6) {
      return {
        ok: false,
        error: 'Introduce los 6 dígitos del código de verificación.',
      };
    }

    if (isLocalAuthMode()) {
      const accounts = ensureLocalSeedAdminAccount();
      const idx = accounts.findIndex((a) => normalizeEmail(a.email) === email);
      if (idx === -1) {
        return { ok: false, error: 'No se encontró ninguna cuenta con ese correo.' };
      }
      accounts[idx] = { ...accounts[idx], verified: true };
      saveLocalAccounts(accounts);
      saveLocalSession({ userId: accounts[idx].id, email });
      return {
        ok: true,
        user: mapLocalAccountToAuthUser(accounts[idx], globalConfig),
      };
    }

    try {
      const { data, error } = await getAuthClient().verifyOtp({
        email,
        token: cleanCode,
        type: 'signup',
      });

      if (error) {
        return {
          ok: false,
          error: translateSupabaseAuthError(error.message),
        };
      }

      if (!data.user) {
        return {
          ok: false,
          error:
            'No se pudo validar el usuario tras verificar el código. Inténtalo de nuevo.',
        };
      }

      return {
        ok: true,
        user: mapSupabaseUser(data.user, globalConfig),
      };
    } catch (err) {
      return {
        ok: false,
        error: translateSupabaseAuthError(
          err instanceof Error ? err.message : undefined
        ),
      };
    }
  }

  async resendCode(
    rawEmail: string,
    purpose: 'verify_email' | 'reset_password'
  ): Promise<AuthOperationResult<{ email: string }>> {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmailFormat(email)) {
      return {
        ok: false,
        error: 'Introduce un correo electrónico válido.',
      };
    }

    if (isLocalAuthMode()) {
      return { ok: true, email };
    }

    try {
      if (purpose === 'verify_email') {
        const { error } = await getAuthClient().resend({
          type: 'signup',
          email,
        });
        if (error) {
          return {
            ok: false,
            error: translateSupabaseAuthError(error.message),
          };
        }
        return { ok: true, email };
      }

      const { error } = await getAuthClient().resetPasswordForEmail(email);
      if (error) {
        return {
          ok: false,
          error: translateSupabaseAuthError(error.message),
        };
      }
      return { ok: true, email };
    } catch (err) {
      return {
        ok: false,
        error: translateSupabaseAuthError(
          err instanceof Error ? err.message : undefined
        ),
      };
    }
  }

  async login(
    payload: LoginPayload,
    globalConfig?: Pick<GlobalAppConfig, 'users'> | null
  ): Promise<
    AuthOperationResult<{
      user?: AuthUser;
      requiresVerification?: boolean;
      requiresAdminSetup?: boolean;
      email?: string;
    }>
  > {
    const email = resolveLoginIdentifierToEmail(payload.email);
    const password = String(payload.password ?? '');

    if (!isValidEmailFormat(email) || !password) {
      return {
        ok: false,
        error: 'Introduce tu usuario o correo electrónico y contraseña.',
      };
    }

    if (isUserAccountDeactivated(email, globalConfig)) {
      return {
        ok: false,
        error:
          'Esta cuenta ha sido desactivada por el administrador del sistema. Contacta con soporte técnico.',
      };
    }

    // Modo local (vista previa sin Supabase activo): validación directa en localStorage
    // sin exigir 8 caracteres mínimos en el inicio de sesión para cuentas precargadas
    if (isLocalAuthMode()) {
      const accounts = ensureLocalSeedAdminAccount();
      const found = accounts.find((acc) => normalizeEmail(acc.email) === email);

      if (!found) {
        return {
          ok: false,
          error: 'Usuario, correo electrónico o contraseña incorrectos.',
        };
      }

      const candidateHash = hashLocalPassword(password, found.passwordSalt);
      if (candidateHash !== found.passwordHash) {
        return {
          ok: false,
          error: 'Usuario, correo electrónico o contraseña incorrectos.',
        };
      }

      const mapped = mapLocalAccountToAuthUser(found, globalConfig);
      if (mapped.active === false) {
        return {
          ok: false,
          error:
            'Esta cuenta ha sido desactivada por el administrador del sistema. Contacta con soporte técnico.',
        };
      }

      saveLocalSession({ userId: mapped.id, email: mapped.email });
      return {
        ok: true,
        user: mapped,
      };
    }

    try {
      const { data, error } = await getAuthClient().signInWithPassword({
        email,
        password,
      });

      if (error) {
        if (email === getConfiguredAdminEmail()) {
          const fallback = await this.tryServerSuperadminLogin(email, password);
          if (fallback.handled) {
            return fallback.result;
          }
        }

        if (error.message.toLowerCase().includes('email not confirmed')) {
          return {
            ok: true,
            requiresVerification: true,
            email,
          };
        }
        return {
          ok: false,
          error: translateSupabaseAuthError(error.message),
        };
      }

      if (!data.user) {
        return {
          ok: false,
          error: 'No se pudo iniciar sesión. Inténtalo de nuevo.',
        };
      }

      const mapped = mapSupabaseUser(data.user, globalConfig);
      if (mapped.active === false) {
        await getAuthClient().signOut();
        return {
          ok: false,
          error:
            'Esta cuenta ha sido desactivada por el administrador del sistema. Contacta con soporte técnico.',
        };
      }

      return {
        ok: true,
        user: mapped,
      };
    } catch (err) {
      if (email === getConfiguredAdminEmail()) {
        const fallback = await this.tryServerSuperadminLogin(email, password);
        if (fallback.handled) {
          return fallback.result;
        }
      }
      return {
        ok: false,
        error: translateSupabaseAuthError(
          err instanceof Error ? err.message : undefined
        ),
      };
    }
  }

  async requestPasswordReset(
    rawEmail: string
  ): Promise<AuthOperationResult<{ email: string }>> {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmailFormat(email)) {
      return {
        ok: false,
        error: 'Introduce un correo electrónico válido.',
      };
    }

    if (isLocalAuthMode()) {
      const accounts = ensureLocalSeedAdminAccount();
      if (!accounts.some((acc) => normalizeEmail(acc.email) === email)) {
        return {
          ok: false,
          error: 'No existe ninguna cuenta local registrada con ese correo electrónico.',
        };
      }
      return { ok: true, email };
    }

    try {
      const { error } = await getAuthClient().resetPasswordForEmail(email);
      if (error) {
        return {
          ok: false,
          error: translateSupabaseAuthError(error.message),
        };
      }
      return { ok: true, email };
    } catch (err) {
      return {
        ok: false,
        error: translateSupabaseAuthError(
          err instanceof Error ? err.message : undefined
        ),
      };
    }
  }

  async confirmPasswordReset(
    payload: PasswordResetConfirmPayload
  ): Promise<AuthOperationResult<{ email: string }>> {
    const email = normalizeEmail(payload.email);
    const cleanCode = String(payload.code ?? '').replace(/\D/g, '');
    const newPassword = String(payload.newPassword ?? '');
    const confirmPassword = String(payload.confirmPassword ?? '');

    if (cleanCode.length !== 6) {
      return {
        ok: false,
        error: 'Introduce el código de recuperación de 6 dígitos.',
      };
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return {
        ok: false,
        error: `La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      };
    }
    if (newPassword !== confirmPassword) {
      return {
        ok: false,
        error: 'Las nuevas contraseñas no coinciden.',
      };
    }

    if (isLocalAuthMode()) {
      const accounts = ensureLocalSeedAdminAccount();
      const idx = accounts.findIndex((a) => normalizeEmail(a.email) === email);
      if (idx === -1) {
        return { ok: false, error: 'No se encontró ninguna cuenta local con ese correo.' };
      }
      const salt = `local-reset-${Date.now()}`;
      accounts[idx] = {
        ...accounts[idx],
        passwordSalt: salt,
        passwordHash: hashLocalPassword(newPassword, salt),
      };
      saveLocalAccounts(accounts);
      return { ok: true, email };
    }

    try {
      const verifyRes = await getAuthClient().verifyOtp({
        email,
        token: cleanCode,
        type: 'recovery',
      });

      if (verifyRes.error) {
        return {
          ok: false,
          error: translateSupabaseAuthError(verifyRes.error.message),
        };
      }

      const updateRes = await getAuthClient().updateUser({
        password: newPassword,
      });

      if (updateRes.error) {
        return {
          ok: false,
          error: translateSupabaseAuthError(updateRes.error.message),
        };
      }

      await getAuthClient().signOut();
      return { ok: true, email };
    } catch (err) {
      return {
        ok: false,
        error: translateSupabaseAuthError(
          err instanceof Error ? err.message : undefined
        ),
      };
    }
  }

  async logout(): Promise<void> {
    saveLocalSession(null);

    if (superadminMemoryToken && typeof fetch === 'function') {
      const tokenToRevoke = superadminMemoryToken;
      superadminMemoryToken = null;
      try {
        await fetch('/api/admin-auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenToRevoke}` },
        });
      } catch {
        // Ignorar errores de red al cerrar sesión de superadmin
      }
    }

    if (!isLocalAuthMode()) {
      try {
        await getAuthClient().signOut();
      } catch {
        // Ignorar errores de red al cerrar sesión localmente
      }
    }
  }
}

export const authService = new SupabaseAuthService();
