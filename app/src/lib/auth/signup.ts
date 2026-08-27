/**
 * Signing up a new organisation.
 *
 * Owns the only code path that brings an org into existence from outside. Until now an
 * org appeared as a side effect of the demo sign-in reading `DEMO_ORG_NAME` from the
 * environment, which meant the product could serve exactly one client and only after an
 * engineer edited a variable.
 *
 * SECURITY POSTURE, stated plainly because it is a deliberate trade:
 *
 *   - Signup is gated by `SIGNUP_ACCESS_CODE`. With the variable unset the whole feature
 *     is off and the route answers 404, not 403 — a disabled module must not confirm its
 *     own existence (AGENTS.md). Open signup on a live business system invites junk orgs
 *     and gives an attacker a free tenant to probe from.
 *   - The first user is a manager with their own password hash. This is NOT the shared
 *     booth password path in `/api/auth/signin`, which stays exactly as it is because it
 *     is live at an exhibition. Two paths, two postures: an email plus a private password
 *     for the owner, a shared word for a phone handed round a booth.
 *   - Passwords are held only long enough to hash. Nothing here logs the body.
 *
 * Validation is separated from the write so every rule can be tested without a database.
 */

import { ApiFailure } from '@/lib/api/respond';

export interface SignupInput {
  orgName?: unknown;
  fullName?: unknown;
  email?: unknown;
  password?: unknown;
  accessCode?: unknown;
  city?: unknown;
  sells?: unknown;
}

export interface ValidSignup {
  orgName: string;
  fullName: string;
  email: string;
  password: string;
  accessCode: string;
  city: string | null;
  sells: string | null;
}

/** Deliberately modest: 10 characters beats 8-with-a-symbol for real-world strength. */
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_ORG_NAME_LENGTH = 80;

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * Failure modes, each with a message the person can act on:
 *   - a missing or short field → INVALID_INPUT naming that field
 *   - an email without a single @ and a dot after it → INVALID_INPUT
 *   - a password under MIN_PASSWORD_LENGTH → INVALID_INPUT stating the length
 *
 * Note what is not validated: the shape of the org name beyond its length. A business
 * called "M/s. Sharma & Co. (Unit II)" is a real customer and no regex should be
 * standing between them and an account.
 */
export function validateSignup(input: SignupInput): ValidSignup {
  const orgName = text(input.orgName, MAX_ORG_NAME_LENGTH);
  const fullName = text(input.fullName, 60);
  const email = text(input.email, 120).toLowerCase();
  const password = typeof input.password === 'string' ? input.password : '';
  const accessCode = typeof input.accessCode === 'string' ? input.accessCode.trim() : '';

  if (orgName.length < 2) {
    throw new ApiFailure('INVALID_INPUT', 'Enter your business name.');
  }
  if (fullName.length < 2) {
    throw new ApiFailure('INVALID_INPUT', 'Enter your name.');
  }
  if (!isEmail(email)) {
    throw new ApiFailure('INVALID_INPUT', 'Enter a valid email address.');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new ApiFailure(
      'INVALID_INPUT',
      `Choose a password of at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }

  return {
    orgName,
    fullName,
    email,
    password,
    accessCode,
    city: text(input.city, 60) || null,
    sells: text(input.sells, 280) || null,
  };
}

/**
 * Good enough on purpose.
 *
 * The only thing an email regex can honestly establish is that someone has typed
 * something email-shaped; whether the address exists is a question only a delivered
 * message answers. A stricter pattern would reject valid addresses (plus-addressing,
 * long TLDs, apostrophes) and still not prove anything.
 */
export function isEmail(value: string): boolean {
  if (value.length < 6 || value.length > 120) return false;
  if (/\s/.test(value)) return false;
  const parts = value.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  return local.length > 0 && domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.');
}

/**
 * Whether signup is switched on for this deployment.
 *
 * Returns the expected code so the caller can compare it in constant time; returns null
 * when the feature is off, which the route turns into a 404.
 */
export function signupAccessCode(): string | null {
  const code = process.env.SIGNUP_ACCESS_CODE;
  return typeof code === 'string' && code.trim().length >= 6 ? code.trim() : null;
}
