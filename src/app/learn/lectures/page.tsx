import { redirect } from 'next/navigation';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { LmsCourseCatalog } from '@/components/lms/LmsCourseCatalog';
import { getLearningRepository } from '@/lib/lms/services';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Learn | MentoraLM Learning' };

export default function LearnPage() {
  return (
    <LmsBoundary
      load={async () => {
        const courses = await (await getLearningRepository()).courses();
        if (courses.length === 1) redirect(`/learn/courses/${courses[0].id}`);
        return <LmsCourseCatalog courses={courses} />;
      }}
    />
  );
}
