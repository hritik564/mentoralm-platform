import { notFound } from 'next/navigation';
import { getLearningRepository } from '@/lib/lms/services';
import { bunnyDemoConfig, signedBunnyDemoEmbed } from '@/lib/lms/bunny-demo';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };

/**
 * Development-only proof that a signed Bunny iframe can be displayed AFTER
 * MentoraLM's canonical lesson entitlement check. It is intentionally not
 * linked from the LMS, does not change lesson publication, and uses no
 * persistent provider mapping. Never deploy this route as an LMS feature.
 */
export default async function BunnyDemo({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; lesson?: string }>;
}) {
  const config = bunnyDemoConfig();
  if (!config) notFound();

  const { course, lesson } = await searchParams;
  if (course !== config.courseId || lesson !== config.lessonId) notFound();

  // This check verifies active student identity, enrollment, course and
  // published lesson access. Denied/disabled students cannot get a token.
  const repo = await getLearningRepository();
  const authorized = await repo.lesson(config.courseId, config.lessonId);
  if (authorized.format !== 'VIDEO') notFound();

  const src = signedBunnyDemoEmbed(config);
  return (
    <main className="lms-section">
      <h1>Recording playback test</h1>
      <p>{authorized.title} — Development-only Bunny Stream preview.</p>
      <div style={{ position: 'relative', paddingTop: '56.25%' }}>
        <iframe
          src={src}
          title={authorized.title}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="accelerometer; gyroscope; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          style={{
            border: 0,
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
          }}
        />
      </div>
      <p>
        This signed URL expires after ten minutes. Refresh this page to request
        a new token after your course access is checked again.
      </p>
    </main>
  );
}
