import crypto from 'node:crypto';

/**
 * ============================================================================
 * CEPlus — Autenticación segura de Superadministrador en servidor (adminAuth.ts)
 * ============================================================================
 * Permite validar el acceso local/preview de la cuenta base de administrador
 * (`VITE_ADMIN_EMAIL`, por defecto `admin@ceplus.es`) sin incrustar nunca
 * contraseñas en texto plano en el código fuente ni en el bundle del navegador:
 * - Si `process.env.ADMIN_INITIAL_PASSWORD` está definida en el servidor, se
 *   deriva con scrypt + salt aleatorio al arrancar.
 * - Si no está definida, el servidor expone un flujo de activación de primer
 *   uso (`claimInitialPassword`) que solo puede ejecutarse una vez.
 * - Emite tokens Bearer aleatorios de 256 bits almacenados únicamente en memoria
 *   del servidor (nunca expone hashes ni contraseñas al cliente).
 */

export const DEFAULT_ADMIN_EMAIL = 'pablorenzogil@gmail.com';
export const MIN_ADMIN_PASSWORD_LENGTH = 8;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas

export interface ServerAdminUser {
  id: string;
  fullName: string;
  email: string;
  role: 'admin';
  verified: true;
  active: true;
  createdAt: string;
}

interface PasswordRecord {
  saltHex: string;
  hashHex: string;
}

interface AdminSessionRecord {
  token: string;
  email: string;
  expiresAt: number;
}

export interface AdminAuthController {
  getConfiguredEmail: () => string;
  needsInitialSetup: () => boolean;
  claimInitialPassword: (
    email: string,
    password: string
  ) => { ok: true; token: string; user: ServerAdminUser } | { ok: false; error: string; status: number };
  login: (
    email: string,
    password: string
  ) =>
    | { ok: true; token: string; user: ServerAdminUser }
    | { ok: false; needsInitialSetup?: boolean; error: string; status: number };
  verifyToken: (token: string | undefined) => ServerAdminUser | null;
  logout: (token: string | undefined) => void;
}

function normalizeEmail(raw: string): string {
  return String(raw ?? '').trim().toLowerCase();
}

function hashPasswordScrypt(password: string, saltHex?: string): PasswordRecord {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return {
    saltHex: salt,
    hashHex: derived.toString('hex'),
  };
}

function verifyPasswordScrypt(password: string, record: PasswordRecord): boolean {
  try {
    const candidate = crypto.scryptSync(password, record.saltHex, 64);
    const expected = Buffer.from(record.hashHex, 'hex');
    if (candidate.length !== expected.length) return false;
    return crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

export function createAdminAuthController(options?: {
  adminEmail?: string;
  initialPassword?: string;
}): AdminAuthController {
  const configuredEmail = normalizeEmail(
    options?.adminEmail ??
      process.env.VITE_ADMIN_EMAIL ??
      DEFAULT_ADMIN_EMAIL
  ) || DEFAULT_ADMIN_EMAIL;

  const envPassword = (
    options?.initialPassword ??
    process.env.ADMIN_INITIAL_PASSWORD ??
    ''
  ).trim();

  let passwordRecord: PasswordRecord | null =
    envPassword.length >= MIN_ADMIN_PASSWORD_LENGTH
      ? hashPasswordScrypt(envPassword)
      : null;

  const bootCreatedAt = new Date().toISOString();
  const sessions = new Map<string, AdminSessionRecord>();

  const buildAdminUser = (): ServerAdminUser => ({
    id: `superadmin-${crypto
      .createHash('sha256')
      .update(configuredEmail)
      .digest('hex')
      .slice(0, 12)}`,
    fullName: 'Superadministrador CEPlus',
    email: configuredEmail,
    role: 'admin',
    verified: true,
    active: true,
    createdAt: bootCreatedAt,
  });

  const pruneExpiredSessions = () => {
    const now = Date.now();
    for (const [token, rec] of sessions.entries()) {
      if (rec.expiresAt <= now) {
        sessions.delete(token);
      }
    }
  };

  const issueSession = (): { token: string; user: ServerAdminUser } => {
    pruneExpiredSessions();
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, {
      token,
      email: configuredEmail,
      expiresAt: Date.now() + SESSION_TTL_MS,
    });
    return { token, user: buildAdminUser() };
  };

  return {
    getConfiguredEmail() {
      return configuredEmail;
    },

    needsInitialSetup() {
      return passwordRecord === null;
    },

    claimInitialPassword(rawEmail: string, rawPassword: string) {
      const email = normalizeEmail(rawEmail);
      const password = String(rawPassword ?? '');

      if (email !== configuredEmail) {
        return {
          ok: false,
          status: 403,
          error: 'El correo indicado no coincide con la cuenta de superadministrador configurada.',
        };
      }
      if (passwordRecord !== null) {
        return {
          ok: false,
          status: 409,
          error: 'La contraseña inicial de superadministrador ya fue configurada.',
        };
      }
      if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
        return {
          ok: false,
          status: 400,
          error: `La contraseña de superadministrador debe tener al menos ${MIN_ADMIN_PASSWORD_LENGTH} caracteres.`,
        };
      }

      passwordRecord = hashPasswordScrypt(password);
      const { token, user } = issueSession();
      return { ok: true, token, user };
    },

    login(rawEmail: string, rawPassword: string) {
      const email = normalizeEmail(rawEmail);
      const password = String(rawPassword ?? '');

      if (email !== configuredEmail) {
        return {
          ok: false,
          status: 401,
          error: 'Credenciales de administrador no válidas.',
        };
      }

      if (passwordRecord === null) {
        return {
          ok: false,
          status: 409,
          needsInitialSetup: true,
          error:
            'La cuenta base de administrador requiere definir una contraseña inicial segura en este primer acceso.',
        };
      }

      if (!verifyPasswordScrypt(password, passwordRecord)) {
        return {
          ok: false,
          status: 401,
          error: 'Correo electrónico o contraseña incorrectos.',
        };
      }

      const { token, user } = issueSession();
      return { ok: true, token, user };
    },

    verifyToken(rawToken: string | undefined): ServerAdminUser | null {
      pruneExpiredSessions();
      if (!rawToken) return null;
      const token = rawToken.replace(/^Bearer\s+/i, '').trim();
      if (!token) return null;
      const rec = sessions.get(token);
      if (!rec || rec.expiresAt <= Date.now()) {
        sessions.delete(token);
        return null;
      }
      return buildAdminUser();
    },

    logout(rawToken: string | undefined) {
      if (!rawToken) return;
      const token = rawToken.replace(/^Bearer\s+/i, '').trim();
      if (token) {
        sessions.delete(token);
      }
    },
  };
}
