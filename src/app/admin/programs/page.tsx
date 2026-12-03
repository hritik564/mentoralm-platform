import { ProgramsHub } from '@/components/admin/programs/ProgramsHub';
import { WorkspacePage } from '@/components/admin/WorkspacePage';

export default function Page() {
  return (
    <WorkspacePage kind="learning" permission="ACADEMICS_MANAGE">
      <ProgramsHub />
    </WorkspacePage>
  );
}
