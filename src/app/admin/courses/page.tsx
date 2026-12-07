import { AcademicWorkspace } from '@/components/admin/academic/Catalog';
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ program?: string }>;
}) {
  const { program = '' } = await searchParams;
  return <AcademicWorkspace initialProgram={program} />;
}
