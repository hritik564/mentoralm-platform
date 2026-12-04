import { SchoolAuth } from '@/components/school-registration/SchoolAuth';
import '@/styles/school-registration.css';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'School student sign in',
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};
export default function Page() {
  return <SchoolAuth />;
}
