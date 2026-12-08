import { QuizAssignmentBuilder } from '@/components/admin/academic/QuizAssignmentBuilder';
import { WorkspacePage } from '@/components/admin/WorkspacePage';

export default async function Page({
  params,
}: {
  params: Promise<{ courseRef: string; sectionRef: string }>;
}) {
  const { courseRef, sectionRef } = await params;
  return (
    <WorkspacePage kind="learning" permission="ACADEMICS_MANAGE">
      <main className="admin-workspace quiz-assignment-page">
        <QuizAssignmentBuilder courseRef={courseRef} sectionRef={sectionRef} />
      </main>
    </WorkspacePage>
  );
}
