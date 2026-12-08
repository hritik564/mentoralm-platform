import { getAcademics, getLearningRepository } from '@/lib/lms/services';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { MyProgressDashboard } from '@/components/lms/MyProgressDashboard';

export const metadata = { title: 'My Progress | MentoraLM Learning' };

export default function ProgressPage() {
  return (
    <LmsBoundary
      load={async () => {
        const [courses, academics] = await Promise.all([
          (await getLearningRepository()).courses(),
          getAcademics(),
        ]);
        const [attendance, assignments, recentResult] = await Promise.all([
          academics.attendance(),
          academics.assignments.list(),
          academics.recentResult(),
        ]);
        return (
          <MyProgressDashboard
            courses={courses}
            attendance={attendance}
            assignments={assignments}
            recentResult={recentResult}
          />
        );
      }}
    />
  );
}
