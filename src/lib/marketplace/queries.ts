import 'server-only';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { parseInput } from '../admin/validation';
import { publicOfferingSelect, toPublicOffering } from './offering-projection';
import { publicOfferingsInput } from './validation';
import { findPublicProgramCategory } from '@/content/public-program-categories';

export type PublicOfferingsQuery = {
  page?: number;
  limit?: number;
  featured?: boolean;
  category?: string;
};
/** Direct, uncached read with an explicit whitelist; database injection is test-only. */
export async function readPublishedOfferings(
  db: PrismaClient,
  options: PublicOfferingsQuery = {},
) {
  const p = parseInput(publicOfferingsInput, options);
  const category = findPublicProgramCategory(p.category);
  const categoryConditions: Prisma.MarketplaceOfferingWhereInput[] =
    category?.aliases.map((alias) => ({
      category:
        alias.mode === 'equals'
          ? { equals: alias.value, mode: 'insensitive' }
          : { contains: alias.value, mode: 'insensitive' },
    })) ?? [];
  const where: Prisma.MarketplaceOfferingWhereInput = {
    publicationStatus: 'PUBLISHED',
    ...(p.featured ? { featured: true } : {}),
    ...(categoryConditions.length ? { AND: [{ OR: categoryConditions }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.marketplaceOffering.findMany({
      where,
      select: publicOfferingSelect,
      skip: (p.page - 1) * p.limit,
      take: p.limit,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
    }),
    db.marketplaceOffering.count({ where }),
  ]);
  const offerings = await Promise.all(rows.map(toPublicOffering));
  return { status: 'ready' as const, offerings, total, page: p.page };
}

export { readPublishedProgram } from './program-queries';
