import type { IconName } from '@/components/ui/Icon';

export type PublicProgramCategory = {
  slug: string;
  title: string;
  description: string;
  icon: IconName;
  image: string;
  aliases: readonly { value: string; mode: 'contains' | 'equals' }[];
};

/** Editorial filters only; matching offerings must still be Published in the database. */
export const publicProgramCategories = [
  {
    slug: 'artificial-intelligence',
    title: 'Artificial Intelligence (AI)',
    description: 'Explore learning in artificial intelligence.',
    icon: 'spark',
    image: '/images/homepage/categories/artificial-intelligence.webp',
    aliases: [
      { value: 'artificial intelligence', mode: 'contains' },
      { value: 'ai', mode: 'equals' },
    ],
  },
  {
    slug: 'software-development',
    title: 'Software Development',
    description: 'Discover software and coding programs.',
    icon: 'create',
    image: '/images/homepage/categories/software-development.webp',
    aliases: [
      { value: 'software development', mode: 'contains' },
      { value: 'software engineering', mode: 'contains' },
      { value: 'programming', mode: 'contains' },
    ],
  },
  {
    slug: 'personality-development',
    title: 'Personality Development',
    description: 'Explore personal growth and communication programs.',
    icon: 'mentor',
    image: '/images/homepage/categories/personality-development.webp',
    aliases: [
      { value: 'personality development', mode: 'contains' },
      { value: 'personal development', mode: 'contains' },
    ],
  },
  {
    slug: 'career-development',
    title: 'Career Development',
    description: 'Find programs focused on career development.',
    icon: 'briefcase',
    image: '/images/homepage/categories/career-development.webp',
    aliases: [
      { value: 'career development', mode: 'contains' },
      { value: 'career readiness', mode: 'contains' },
    ],
  },
  {
    slug: 'entrepreneurship',
    title: 'Entrepreneurship',
    description: 'Explore entrepreneurship and venture-building programs.',
    icon: 'sunrise',
    image: '/images/homepage/categories/entrepreneurship.webp',
    aliases: [{ value: 'entrepreneur', mode: 'contains' }],
  },
  {
    slug: 'communication-skills',
    title: 'Communication Skills',
    description: 'Discover programs for communication skills.',
    icon: 'globe',
    image: '/images/homepage/categories/communication-skills.webp',
    aliases: [{ value: 'communication', mode: 'contains' }],
  },
] as const satisfies readonly PublicProgramCategory[];

export type PublicProgramCategorySlug =
  (typeof publicProgramCategories)[number]['slug'];

export function findPublicProgramCategory(value: string | undefined) {
  return publicProgramCategories.find((category) => category.slug === value);
}
