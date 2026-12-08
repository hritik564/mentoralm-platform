import { WorkspacePage } from '@/components/admin/WorkspacePage';
import { ManageLiveClass } from '@/components/admin/ManageLiveClass';

export default async function Page({
  params,
}: {
  params: Promise<{ ref: string }>;
}) {
  const { ref } = await params;
  return (
    <WorkspacePage kind="learning" batchOnly>
      <ManageLiveClass reference={ref} />
    </WorkspacePage>
  );
}
