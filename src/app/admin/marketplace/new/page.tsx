import { MarketplaceEditor } from '@/components/admin/marketplace/MarketplaceEditor';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  return <MarketplaceEditor initialCourseRef={(await searchParams).course} />;
}
