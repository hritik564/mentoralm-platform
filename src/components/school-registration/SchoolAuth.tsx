import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthForm } from '../auth/AuthForm';
import { Brand } from '../layout/Brand';
import { schoolBrowser, schoolActor } from '@/lib/school-registration/server';
import { getDatabase } from '@/lib/db/client';
import { SchoolRegistration } from '@/lib/school-registration/student';
import { RegistrationUnavailable } from './RegistrationFlow';
import { schoolRegistrationEnabled } from '@/lib/platform/school-registration';
export async function SchoolAuth({ signup = false }: { signup?: boolean }) {
  if (!schoolRegistrationEnabled()) return <RegistrationUnavailable />;
  if (await schoolActor()) redirect('/school-registration');
  const browser = await schoolBrowser();
  if (!browser) return <RegistrationUnavailable />;
  let v;
  try {
    v = await new SchoolRegistration(getDatabase()).read(browser);
  } catch {
    return <RegistrationUnavailable />;
  }
  if (signup && !v.canSignup) return <RegistrationUnavailable />;
  return (
    <main className="school-entry">
      <Brand href="/" />
      <section className="school-entry-card">
        <h1>
          {signup
            ? 'Create your student account'
            : 'Sign in for school registration'}
        </h1>
        <p>
          {v.course} · {v.batch}
        </p>
        <AuthForm
          mode={signup ? 'sign-up' : 'sign-in'}
          destination="/school-registration"
          sheet
        />
        <Link href="/school-registration">Back to registration</Link>
        {!signup && v.canSignup && (
          <Link href="/school-registration/sign-up">
            Create account after staff review
          </Link>
        )}
      </section>
    </main>
  );
}
