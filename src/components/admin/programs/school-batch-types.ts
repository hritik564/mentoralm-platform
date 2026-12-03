import type { GuidedBatches } from '@/lib/admin/guided-batches';
export type Detail = Awaited<ReturnType<GuidedBatches['view']>>;
export type List = Awaited<ReturnType<GuidedBatches['list']>>;
export type Teachers = Awaited<ReturnType<GuidedBatches['instructors']>>;
export type Students = Awaited<ReturnType<GuidedBatches['students']>>;
