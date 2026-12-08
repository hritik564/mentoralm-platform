import Image from 'next/image';
import { Icon } from '@/components/ui/Icon';
import { websiteHref } from '@/lib/platform/domains';
import { publicProgramCategories } from '@/content/public-program-categories';

export function ProgramCategories() {
  const catalogueHref = websiteHref('/courses');
  return (
    <section
      id="categories"
      className="home-categories"
      aria-labelledby="home-categories-heading"
    >
      <div className="container home-categories__panel">
        <header className="home-section-heading">
          <p className="eyebrow">Choose your area of interest</p>
          <h2 id="home-categories-heading">Find the Right Program for You</h2>
          <p>
            Explore our focused learning programs and build the skills you need
            for your goals.
          </p>
        </header>
        <div className="home-categories__grid">
          {publicProgramCategories.map((category) => (
            <a
              className={`home-category-card home-category-card--${category.slug}`}
              key={category.slug}
              href={`${catalogueHref}?category=${category.slug}`}
              aria-label={`Browse ${category.title} programs`}
            >
              <span className="home-category-card__copy">
                <strong>{category.title}</strong>
                <span>{category.description}</span>
                <span className="home-category-card__link">
                  Browse programs <Icon name="arrow" />
                </span>
              </span>
              <span className="home-category-card__art" aria-hidden="true">
                <Image
                  src={category.image}
                  alt=""
                  fill
                  sizes="(max-width: 600px) 32vw, (max-width: 1000px) 24vw, 150px"
                />
                <Icon name={category.icon} />
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
