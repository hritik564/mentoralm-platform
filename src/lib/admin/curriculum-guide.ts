/** Presentation guidance only. Server publication validators remain authoritative. */
export function curriculumGuide(course: {
  published: boolean;
  sections: { published: boolean; items: { published: boolean }[] }[];
}) {
  const sessions = course.sections.length;
  const published = course.sections.filter((s) => s.published).length;
  const items = course.sections.flatMap((s) => s.items);
  const publishedItems = items.filter((i) => i.published).length;
  const next = !sessions
    ? 'Add your first curriculum session.'
    : !items.length
      ? 'Add and configure content in a session.'
      : !publishedItems
        ? 'Configure and publish the content that is ready for students.'
        : !published
          ? 'Publish a session containing ready, published content.'
          : !course.published
            ? 'Review the published sessions, then publish this Course.'
            : 'Review student-visible content or continue building in draft.';
  return {
    sessions,
    published,
    drafts: sessions - published,
    items: items.length,
    publishedItems,
    next,
  };
}
