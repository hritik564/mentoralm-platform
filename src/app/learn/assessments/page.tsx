import { getLearningRepository } from '@/lib/lms/services';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { LmsPageHeader, LmsStatusBadge } from '@/components/lms/LmsPrimitives';
import { ProductButton } from '@/components/ui/ProductButton';
import { learningItemHref } from '@/lib/platform/domains';

export const metadata = { title: 'Assessments | MentoraLM Learning' };

export default function AssessmentsPage() {
  return (
    <LmsBoundary
      load={async () => {
        const courses = await (await getLearningRepository()).courses();
        const assessments = courses.flatMap((course) =>
          course.sections.flatMap((section) =>
            section.items
              .filter((item) => ['QUIZ', 'ASSESSMENT'].includes(item.type))
              .map((item) => ({ course, section, item })),
          ),
        );
        return (
          <section className="lms-mobile-page">
            <LmsPageHeader
              title="Assessments"
              description="Quizzes and assessments in your courses."
            />
            {assessments.length ? (
              <ul className="lms-dense-list">
                {assessments.map(({ course, section, item }) => {
                  const available = !!item.completion?.eligible;
                  return (
                    <li className="lms-learning-row" key={item.id}>
                      <div className="lms-row-main">
                        <span className="lms-eyebrow">
                          {course.title} · {section.title}
                        </span>
                        <h2>{item.title}</h2>
                      </div>
                      <LmsStatusBadge
                        status={
                          item.completedAt
                            ? 'Completed'
                            : available
                              ? 'Available'
                              : 'Unavailable'
                        }
                      />
                      {available && (
                        <ProductButton
                          href={learningItemHref(course.id, item)}
                          size="small"
                        >
                          Open
                        </ProductButton>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="lms-panel lms-mobile-empty">
                No published assessments are available yet.
              </p>
            )}
          </section>
        );
      }}
    />
  );
}
