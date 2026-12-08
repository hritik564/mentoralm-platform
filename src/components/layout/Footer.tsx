import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { lmsHref, websiteHref } from '@/lib/platform/domains';
import { Brand } from './Brand';

export function Footer({ homeHref = '' }: { homeHref?: string }) {
  return (
    <footer className="footer home-footer" id="contact">
      <div className="container">
        <div className="footer__top">
          <div className="footer__brand">
            <Brand href={homeHref || '#top'} />
            <p>
              Intelligence. Possibility.
              <br />A future that feels like you.
            </p>
            <span className="footer__location">
              <Icon name="globe" />A global outlook. A personal journey.
            </span>
          </div>
          <nav className="footer__navigation" aria-label="Footer navigation">
            <div>
              <h3>Explore</h3>
              <a href={websiteHref('/courses')}>Courses &amp; Programs</a>
              <a href={`${homeHref}#about`}>About MentoraLM</a>
            </div>
            <div>
              <h3>Connect</h3>
              <a href="mailto:care@mentoralm.com">Contact MentoraLM</a>
              <a href={lmsHref('/learn')}>Student LMS</a>
            </div>
            <div>
              <h3>Policies</h3>
              <Link href="/privacy">Privacy Policy</Link>
              <Link href="/terms">Terms &amp; Conditions</Link>
            </div>
          </nav>
        </div>
        <div className="footer__bottom">
          <p>© {new Date().getFullYear()} MentoraLM. All rights reserved.</p>
          <div>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms &amp; Conditions</Link>
            <a href="#top">
              Back to top <Icon name="arrow-up" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
