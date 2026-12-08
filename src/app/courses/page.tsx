import type { Metadata } from 'next';
import { Navbar } from '@/components/navigation/Navbar';
import { Footer } from '@/components/layout/Footer';
import { MarketplaceGrid } from '@/components/marketplace/MarketplaceGrid';
import { MarketplaceEmptyState } from '@/components/marketplace/MarketplaceEmptyState';
import { getPublicOfferings } from '@/lib/marketplace/public';
import { websiteHref } from '@/lib/platform/domains';
import { findPublicProgramCategory } from '@/content/public-program-categories';
import '@/styles/marketplace.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Courses & Programs',
  alternates: { canonical: '/courses' },
  openGraph: {
    type: 'website',
    title: 'Courses & Programs | MentoraLM',
    description:
      'Discover career, technology and professional courses and programs from MentoraLM.',
    url: '/courses',
  },
  description:
    'Discover career, technology and professional courses and programs from MentoraLM.',
};
export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; category?: string }>;
}) {
  const search = await searchParams;
  const category = findPublicProgramCategory(search.category);
  const requestedPage = Number(search.page);
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, 10000)
      : 1;
  const catalogue = await getPublicOfferings({
    page,
    limit: 20,
    ...(category ? { category: category.slug } : {}),
  });
  const homeHref = websiteHref('/');
  return (
    <div className="marketplace-page" id="top">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <Navbar homeHref={homeHref} />
      <main id="main-content" className="marketplace marketplace-catalogue">
        <div className="container">
          <header className="marketplace-catalogue-heading">
            <p className="marketplace-eyebrow">The MentoraLM catalogue</p>
            <h1>
              {category ? (
                <>
                  {category.title} <span>Programs</span>
                </>
              ) : (
                <>
                  Courses &amp; <span>Programs</span>
                </>
              )}
            </h1>
            <p>
              {category
                ? `Published courses and programs currently listed in ${category.title}.`
                : 'Discover career, technology and professional programs designed to help you move forward with clarity and confidence.'}
            </p>
          </header>
          {catalogue.status === 'unavailable' ? (
            <MarketplaceEmptyState unavailable headingLevel={2} />
          ) : (
            <>
              {catalogue.offerings.length ? (
                <MarketplaceGrid
                  offerings={catalogue.offerings}
                  headingLevel={2}
                />
              ) : category ? (
                <div className="marketplace-empty">
                  <h2>No published programs in this area yet</h2>
                  <p>
                    There are no published courses currently listed under{' '}
                    {category.title}. Browse all programs to explore what is
                    available.
                  </p>
                  <a
                    className="marketplace-text-link"
                    href={websiteHref('/courses')}
                  >
                    View all courses <span aria-hidden="true">→</span>
                  </a>
                </div>
              ) : (
                <MarketplaceEmptyState headingLevel={2} />
              )}
              {(catalogue.total > 20 || catalogue.page > 1) && (
                <nav
                  className="marketplace-pagination"
                  aria-label="Course pages"
                >
                  {catalogue.page > 1 ? (
                    <a
                      href={`${websiteHref('/courses')}?${category ? `category=${category.slug}&` : ''}page=${catalogue.page - 1}`}
                    >
                      Previous page
                    </a>
                  ) : (
                    <span>Previous page</span>
                  )}
                  <span aria-current="page">Page {catalogue.page}</span>
                  {catalogue.page * 20 < catalogue.total ? (
                    <a
                      href={`${websiteHref('/courses')}?${category ? `category=${category.slug}&` : ''}page=${catalogue.page + 1}`}
                    >
                      Next page
                    </a>
                  ) : (
                    <span>Next page</span>
                  )}
                </nav>
              )}
            </>
          )}
        </div>
      </main>
      <Footer homeHref={homeHref} />
    </div>
  );
}
