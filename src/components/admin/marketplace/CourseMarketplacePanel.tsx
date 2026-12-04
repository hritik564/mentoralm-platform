'use client';
import Link from 'next/link';
import { useState } from 'react';
import { adminHref } from '@/lib/platform/domains';
import type { AdminOfferingList } from '@/lib/marketplace/types';
import { marketplacePrice } from './format';
import { MarketplaceStatusBadge } from './MarketplaceStatusBadge';
import { Pager, State } from '../Primitives';
import { useAdminData } from '../client';
import type { Builder } from '../academic/types';

export function CourseMarketplacePanel({ course }: { course: Builder }) {
  const [page, setPage] = useState(1);
  const result = useAdminData<AdminOfferingList>(
    `marketplace/course/${encodeURIComponent(course.ref)}?page=${page}`,
  );
  return (
    <section className="admin-card learning-context-panel">
      <header className="learning-context-heading">
        <div>
          <h2>Marketplace offerings for this Course</h2>
          <p className="admin-muted">
            Each offering remains a separate catalogue and commercial record.
            Linking it to this Course does not include other Courses in the
            Program or grant learning access.
          </p>
        </div>
        <Link
          className="admin-button"
          href={
            adminHref('/admin/marketplace/new') +
            `?course=${encodeURIComponent(course.ref)}`
          }
        >
          Create offering
        </Link>
      </header>
      <State {...result} />
      {result.data &&
        (result.data.rows.length ? (
          <ul className="learning-context-list">
            {result.data.rows.map((offering) => (
              <li className="learning-context-row" key={offering.ref}>
                <div>
                  <strong>{offering.title}</strong>
                  <div className="learning-context-meta">
                    <span>/{offering.slug}</span>
                    <MarketplaceStatusBadge
                      value={offering.publicationStatus}
                    />
                    <span>
                      {marketplacePrice(offering.priceMinor, offering.currency)}
                    </span>
                  </div>
                </div>
                <Link
                  className="admin-button secondary"
                  href={adminHref(`/admin/marketplace/${offering.ref}`)}
                >
                  Edit catalogue &amp; public page →
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="admin-empty">
            <h3>No Marketplace offering is linked to this Course</h3>
            <p>
              Create one explicitly when public catalogue presentation is
              needed. Programs and Courses do not create offers automatically.
            </p>
          </div>
        ))}
      {result.data && (
        <Pager
          page={result.data.page}
          total={result.data.total}
          onPage={setPage}
        />
      )}
    </section>
  );
}
