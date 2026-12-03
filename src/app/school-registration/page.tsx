import { SchoolRegistration } from '@/lib/school-registration/student';
import { schoolBrowser, schoolActor } from '@/lib/school-registration/server';
import { getDatabase } from '@/lib/db/client';
import {
  RegistrationFlow,
  RegistrationUnavailable,
} from '@/components/school-registration/RegistrationFlow';
import '@/styles/school-registration.css';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'School registration',
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};
export default async function Page() {
  let view;
  try {
    const browser = await schoolBrowser();
    if (browser) {
      const actor = await schoolActor();
      const repo = new SchoolRegistration(getDatabase());
      if (actor) await repo.claim(browser, actor.id);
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
