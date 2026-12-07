import Link from 'next/link';
import { requireStudentIdentity } from '@/lib/auth/session';
import { getLearningRepository } from '@/lib/lms/services';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { LmsIcon } from '@/components/lms/LmsPrimitives';
import { UserAvatar } from '@/components/auth/UserAvatar';
import { ProductIconTile } from '@/components/ui/ProductIconTile';
import { MobileLmsSignOut } from '@/components/lms/MobileLmsAccountActions';
import { lmsHref, websiteHref } from '@/lib/platform/domains';

export const metadata = { title: 'More | MentoraLM Learning' };

const links = [
  { label: 'Assignments', href: '/learn/assignments', icon: 'assignment' },
  { label: 'Assessments', href: '/learn/assessments', icon: 'quiz' },
  { label: 'My Progress', href: '/learn/progress', icon: 'attendance' },
  { label: 'Settings', href: '/learn/profile', icon: 'settings' },
  { label: 'Privacy & Security', href: '/learn/profile', icon: 'security' },
  { label: 'Chat', href: '/learn/chat', icon: 'chat' },
] as const;

export default function MorePage() {
  return (
    <LmsBoundary
      load={async () => {
        const [user, courses] = await Promise.all([
          requireStudentIdentity(),
          (await getLearningRepository()).courses(),
        ]);
        return (
          <div className="lms-mobile-more">
            <header className="lms-mobile-greeting">
              <span className="lms-eyebrow">Your account</span>
              <h1>More</h1>
            </header>
            <Link
              className="lms-mobile-profile-card"
              href={lmsHref('/learn/profile')}
            >
              <UserAvatar user={user} />
              <span>
                <strong>{user.name || 'Your profile'}</strong>
                <small>{user.email}</small>
              </span>
              <span aria-hidden="true">→</span>
            </Link>
            <section
              className="lms-mobile-card"
              aria-labelledby="mobile-more-learning"
            >
              <h2 id="mobile-more-learning">My Learning</h2>
              <nav className="lms-mobile-more-list">
                {links.slice(0, 3).map((item) => (
                  <Link key={item.href} href={lmsHref(item.href)}>
                    <ProductIconTile size="small">
                      <LmsIcon name={item.icon} />
                    </ProductIconTile>
                    <span>{item.label}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                ))}
              </nav>
              <p className="lms-mobile-progress-summary">
                {courses.length} authorized course
                {courses.length === 1 ? '' : 's'}
              </p>
            </section>
            <section
              className="lms-mobile-card"
              aria-labelledby="mobile-more-account"
            >
              <h2 id="mobile-more-account">Account</h2>
              <nav className="lms-mobile-more-list">
                {links.slice(3).map((item) => (
                  <Link
                    key={item.label}
                    href={`${lmsHref(item.href)}${item.label === 'Privacy & Security' ? '#account-security' : ''}`}
                  >
                    <ProductIconTile size="small">
                      <LmsIcon name={item.icon} />
                    </ProductIconTile>
                    <span>{item.label}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                ))}
                <Link href={websiteHref('/privacy')}>
                  <ProductIconTile size="small" tone="cyan">
                    <LmsIcon name="resource" />
                  </ProductIconTile>
                  <span>Privacy Policy</span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </nav>
              <div className="lms-mobile-notice">
                <ProductIconTile size="small" tone="gold">
                  <LmsIcon name="calendar" />
                </ProductIconTile>
                <span>
                  <strong>Notifications</strong>
                  <small>Notification settings are not available yet.</small>
                </span>
                <span className="lms-mobile-unavailable">Not available</span>
              </div>
            </section>
            <div className="lms-mobile-signout">
              <MobileLmsSignOut />
            </div>
          </div>
        );
      }}
    />
  );
}
