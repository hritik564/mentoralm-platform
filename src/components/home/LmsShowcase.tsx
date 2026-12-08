import Image from 'next/image';
import { Icon } from '@/components/ui/Icon';
import { platformDomains } from '@/lib/platform/domains';

function GooglePlayMark() {
  return (
    <svg viewBox="0 0 32 36" aria-hidden="true">
      <path
        d="M3 2.8 19.1 18 3 33.2c-.6-.5-1-1.3-1-2.2V5c0-.9.4-1.7 1-2.2Z"
        fill="#35c86b"
      />
      <path d="m3 2.8 20.7 11.5-4.6 3.7L3 2.8Z" fill="#32b6f4" />
      <path d="m19.1 18 4.6 3.7L3 33.2 19.1 18Z" fill="#f13d57" />
      <path
        d="m23.7 14.3 5 2.8c1.3.7 1.3 2.7 0 3.4l-5 2.8-4.6-5.3 4.6-3.7Z"
        fill="#ffc943"
      />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg viewBox="0 0 32 36" aria-hidden="true">
      <path
        fill="currentColor"
        d="M24.9 19.1c0-4 3.3-5.9 3.4-6-1.9-2.8-4.9-3.2-6-3.2-2.5-.3-4.9 1.5-6.2 1.5s-3.3-1.5-5.4-1.4c-2.8 0-5.4 1.6-6.8 4.1-2.9 5-.7 12.4 2.1 16.4 1.4 2 3 4.2 5.2 4.1 2.1-.1 2.9-1.3 5.4-1.3s3.2 1.3 5.4 1.3c2.2 0 3.6-2 5-4.1 1.6-2.3 2.2-4.6 2.3-4.7-.1 0-4.4-1.7-4.4-6.7ZM20.8 7.2c1.1-1.4 1.8-3.3 1.6-5.2-1.6.1-3.6 1.1-4.8 2.5-1.1 1.2-2 3.1-1.7 4.9 1.8.1 3.8-.9 4.9-2.2Z"
      />
    </svg>
  );
}

function StoreBadge({ store }: { store: 'Google Play' | 'App Store' }) {
  const isGoogle = store === 'Google Play';
  return (
    <div className="lms-store-badge" aria-label={`${store}, coming soon`}>
      <span className="lms-store-badge__mark">
        {isGoogle ? <GooglePlayMark /> : <AppleMark />}
      </span>
      <span className="lms-store-badge__copy">
        <small>{isGoogle ? 'GET IT ON' : 'Download on the'}</small>
        <strong>{store}</strong>
        <span>COMING SOON</span>
      </span>
    </div>
  );
}

export function LmsShowcase() {
  return (
    <section
      className="home-lms-showcase"
      id="lms"
      aria-labelledby="home-lms-heading"
    >
      <div className="container">
        <div className="home-lms-showcase__panel">
          <div
            className="home-lms-showcase__devices"
            aria-label="MentoraLM LMS on desktop and mobile"
          >
            <div className="home-laptop">
              <div className="home-laptop__screen">
                <Image
                  src="/images/homepage/lms-showcase-desktop.webp"
                  alt="Authentic MentoraLM Student LMS desktop interface, shown with sanitized Development data."
                  width={1440}
                  height={950}
                  sizes="(max-width: 900px) 92vw, 58vw"
                />
              </div>
              <div className="home-laptop__base" aria-hidden="true" />
            </div>
            <div className="home-phone">
              <span className="home-phone__camera" aria-hidden="true" />
              <Image
                src="/images/homepage/lms-showcase-mobile.webp"
                alt="Authentic MentoraLM Student LMS mobile Home, shown with sanitized Development data."
                width={390}
                height={820}
                sizes="(max-width: 600px) 36vw, 170px"
              />
            </div>
          </div>
          <div className="home-lms-showcase__copy">
            <p className="home-lms-showcase__eyebrow">
              Introducing MentoraLM LMS
            </p>
            <h2 id="home-lms-heading">
              The smartest way to learn. <span>All in one place.</span>
            </h2>
            <p className="home-lms-showcase__description">
              MentoraLM&apos;s Learning Management System brings your courses,
              classes, assignments and learning progress together in one
              easy-to-use platform.
            </p>
            <ul className="home-lms-showcase__highlights">
              <li>
                <Icon name="check" /> Access Your Courses
              </li>
              <li>
                <Icon name="check" /> Attend Live Classes
              </li>
              <li>
                <Icon name="check" /> Track Your Progress
              </li>
            </ul>
            <div
              className="home-lms-showcase__stores"
              aria-label="Mobile apps coming soon"
            >
              <StoreBadge store="Google Play" />
              <StoreBadge store="App Store" />
            </div>
            <a className="home-lms-showcase__cta" href={platformDomains.lms}>
              Explore Your LMS <Icon name="arrow" />
            </a>
          </div>
        </div>
        <p className="home-lms-showcase__caption">
          LMS screens are genuine product captures with sanitized Development
          data. Native mobile apps are not available yet.
        </p>
      </div>
    </section>
  );
}
