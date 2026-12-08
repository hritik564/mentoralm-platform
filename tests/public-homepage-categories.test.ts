import test from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '../src/generated/prisma/client';
import { publicProgramCategories } from '../src/content/public-program-categories';
import { readPublishedOfferings } from '../src/lib/marketplace/queries';

test('public homepage exposes exactly six unique category filters and local artwork', () => {
  assert.equal(publicProgramCategories.length, 6);
  assert.equal(
    new Set(publicProgramCategories.map(({ slug }) => slug)).size,
    6,
  );
  assert.deepEqual(
    publicProgramCategories.map(({ title }) => title),
    [
      'Artificial Intelligence (AI)',
      'Software Development',
      'Personality Development',
      'Career Development',
      'Entrepreneurship',
      'Communication Skills',
    ],
  );
  for (const category of publicProgramCategories) {
    assert.ok(category.aliases.length > 0);
    assert.ok(category.image.startsWith('/images/homepage/categories/'));
  }
});

test('category catalogue queries remain Published-only and exact to existing Marketplace category data', async () => {
  const calls: Array<Record<string, unknown>> = [];
  const fakeDb = {
    marketplaceOffering: {
      findMany: async (args: Record<string, unknown>) => {
        calls.push(args);
        return [];
      },
      count: async (args: Record<string, unknown>) => {
        calls.push(args);
        return 0;
      },
    },
  } as unknown as PrismaClient;

  const result = await readPublishedOfferings(fakeDb, {
    category: 'artificial-intelligence',
  });
  assert.deepEqual(result.offerings, []);
  assert.equal(result.total, 0);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    const where = call.where as {
      publicationStatus: string;
      AND: Array<{ OR: Array<Record<string, unknown>> }>;
    };
    assert.equal(where.publicationStatus, 'PUBLISHED');
    assert.deepEqual(where.AND[0].OR, [
      {
        category: {
          contains: 'artificial intelligence',
          mode: 'insensitive',
        },
      },
      { category: { equals: 'ai', mode: 'insensitive' } },
    ]);
  }
});
