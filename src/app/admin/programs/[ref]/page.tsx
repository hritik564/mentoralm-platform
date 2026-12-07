import { ProgramWorkspace } from '@/components/admin/programs/ProgramWorkspace';
import { WorkspacePage } from '@/components/admin/WorkspacePage';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ addCourse?: string }>;
}) {
  const [{ ref }, query] = await Promise.all([params, searchParams]);
  return (
    <WorkspacePage kind="learning" permission="ACADEMICS_MANAGE">
      <ProgramWorkspace
        programRef={ref}
        openCourseEditor={query.addCourse === '1'}
      />
    </WorkspacePage>
  );
}
