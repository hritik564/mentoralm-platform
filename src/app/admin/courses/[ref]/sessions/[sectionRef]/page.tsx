import { SessionManagementPage } from '@/components/admin/academic/SessionManagementPage';

export default async function Page({
  params,
}: {
  params: Promise<{ ref: string; sectionRef: string }>;
}) {
  const { ref, sectionRef } = await params;
  return <SessionManagementPage courseRef={ref} sectionRef={sectionRef} />;
}
