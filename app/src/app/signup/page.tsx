/**
 * Create a workspace.
 *
 * A server component whose only job is the gate: with `SIGNUP_ACCESS_CODE` unset this
 * page does not exist, and `notFound()` renders a 404 rather than a "signup is
 * disabled" message. A disabled feature that explains itself is a feature an attacker
 * knows to come back for.
 *
 * The form itself is a client component below.
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { signupAccessCode } from '@/lib/auth/signup';
import { SignupForm } from '@/components/auth/SignupForm';

/**
 * Rendered per request, never prerendered.
 *
 * Without this the page is static, `signupAccessCode()` runs at BUILD time, and the gate
 * freezes into the bundle: a deployment built without the variable would answer 404 for
 * ever even after the secret was set on the Worker, and one built with it would keep
 * serving the form after the variable was removed. The build log is what caught it —
 * the route was marked ○ (static) rather than ƒ.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Create your workspace — CardDesk',
  description: 'Set up CardDesk for your business. Connect your systems whenever you are ready.',
};

export default function SignupPage() {
  if (!signupAccessCode()) notFound();
  return <SignupForm />;
}
