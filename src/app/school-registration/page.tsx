import { SchoolRegistration } from '@/lib/school-registration/student';
import { schoolBrowser, schoolActor } from '@/lib/school-registration/server';
import { getDatabase } from '@/lib/db/client';
import {
  RegistrationFlow,
  RegistrationUnavailable,
} from '@/components/school-registration/RegistrationFlow';
import '@/styles/school-registration.css';
import { schoolRegistrationEnabled } from '@/lib/platform/school-registration';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'School registration',
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};
export default async function Page() {
  if (!schoolRegistrationEnabled()) return <RegistrationUnavailable />;
  let view;
  try {
    const browser = await schoolBrowser();
    if (browser) {
      const actor = await schoolActor();
      const repo = new SchoolRegistration(getDatabase());
      view = await repo.read(browser, actor?.id);
    }
  } catch {
    view = undefined;
  }
  return view ? (
    <RegistrationFlow initial={view} />
  ) : (
    <RegistrationUnavailable />
  );
}
