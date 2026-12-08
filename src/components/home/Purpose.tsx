import { Icon } from '@/components/ui/Icon';
export function Purpose() {
  const benefits = [
    {
      icon: 'create' as const,
      title: 'Structured Learning',
      description:
        'Learn with a clear curriculum and step-by-step progression.',
    },
    {
      icon: 'mentor' as const,
      title: 'Expert Guidance',
      description:
        'Access mentor and instructor guidance where included in the program.',
    },
    {
      icon: 'briefcase' as const,
      title: 'Practical Experience',
      description:
        'Apply learning through projects, activities and relevant assignments.',
    },
  ];
  return (
    <section id="about" className="home-why" aria-labelledby="purpose-heading">
      <div className="container">
        <header className="home-section-heading home-why__heading">
          <p className="eyebrow">Why MentoraLM?</p>
          <h2 id="purpose-heading">
            A focused learning platform for real growth.
          </h2>
        </header>
        <div className="home-why__grid">
          {benefits.map((benefit) => (
            <article className="home-why-card" key={benefit.title}>
              <span className="home-why-card__icon">
                <Icon name={benefit.icon} />
              </span>
              <h3>{benefit.title}</h3>
              <p>{benefit.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
