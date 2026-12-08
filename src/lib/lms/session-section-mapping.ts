/** A scheduled class maps through its explicit Section relation. Legacy rows may map through a LIVE_SESSION LearningItem. */
export function batchSessionBelongsToSection(
  sectionId: string,
  session: {
    sectionId: string | null;
    item: { type: string; sectionId: string } | null;
  },
) {
  if (session.sectionId) return session.sectionId === sectionId;
  return (
    session.item?.type === 'LIVE_SESSION' &&
    session.item.sectionId === sectionId
  );
}
