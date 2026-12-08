import { getLearningRepository } from '@/lib/lms/services';
import { LearningResources } from '@/components/lms/LearningLists';
import { CourseOverview } from '@/components/lms/CourseOverview';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
export default async function Course({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  return (
    <LmsBoundary
      load={async () => {
        const repo = await getLearningRepository();
        const [course, resources] = await Promise.all([
          repo.course(courseId),
          repo.resources(courseId),
        ]);
        const sessionSections = new Set(
          course.sections
            .filter((section) => section.hasLiveSession)
            .map((section) => section.id),
        );
        const courseResources = resources.filter(
          (resource) => !sessionSections.has(resource.sectionId),
        );
        return (
          <CourseOverview course={course}>
            <section
              className="lms-b-course-resources"
              aria-labelledby="lms-b-resource-title"
            >
              <header className="lms-b-section-heading">
                <div>
                  <span className="lms-b-eyebrow">Course materials</span>
                  <h2 id="lms-b-resource-title">Resources</h2>
                </div>
              </header>
              <LearningResources
                resources={courseResources}
                emptyMessage="Not available"
              />
            </section>
          </CourseOverview>
        );
      }}
    />
  );
}
