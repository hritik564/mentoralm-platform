import { Icon } from '@/components/ui/Icon';
export function HumanStories() {
  const placeholders = Array.from({ length: 5 }, (_, index) => index + 1);
  return (
    <section
      id="stories"
      className="home-stories"
      aria-labelledby="home-stories-heading"
    >
      <div className="container">
        <header className="home-section-heading home-stories__heading">
          <span className="home-stories__badge">
            <Icon name="spark" /> Learner Success Stories
          </span>
          <h2 id="home-stories-heading">Real voices matter.</h2>
          <p>
            Learner stories will be shared here only after they are approved and
            the learner has given permission.
          </p>
        </header>
        <div
          className="home-stories__rail"
          role="region"
          aria-label="Stories awaiting approval"
          tabIndex={0}
        >
          {placeholders.map((item) => (
            <article className="home-story-placeholder" key={item}>
              <span
                className="home-story-placeholder__avatar"
                aria-hidden="true"
              >
                <Icon name="mentor" />
              </span>
              <span className="home-story-placeholder__label">
                Approved learner story pending
              </span>
              <p>Shared with permission when a learner is ready.</p>
            </article>
          ))}
        </div>
        <p className="home-stories__note">
          These cards are placeholders, not testimonials. No learner outcome or
          rating is claimed.
        </p>
      </div>
    </section>
  );
}
