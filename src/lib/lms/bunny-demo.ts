import { createHash } from 'node:crypto';

/**
 * An explicitly configured, isolated-staging-only proof of concept.
 * This does not replace the canonical recording pipeline or persist assets.
 * Never expose the signing key or the Bunny API key to client code.
 */
export type BunnyDemoConfig = {
  libraryId: string;
  videoId: string;
  courseId: string;
  lessonId: string;
  signingKey: string;
};

const canonicalId = /^[a-zA-Z0-9_-]{1,100}$/;
const videoGuid = /^[a-fA-F0-9-]{36}$/;

export function bunnyDemoConfig(
  env: Partial<NodeJS.ProcessEnv> = process.env,
): BunnyDemoConfig | null {
  // Opt-in even for production-mode Next.js builds running in Development.
  if (env.MENTORALM_ENV !== 'staging') return null;
  const { BUNNY_STREAM_DEMO_LIBRARY_ID: libraryId,
    BUNNY_STREAM_DEMO_VIDEO_ID: videoId,
    BUNNY_STREAM_DEMO_COURSE_ID: courseId,
    BUNNY_STREAM_DEMO_LESSON_ID: lessonId,
    BUNNY_STREAM_EMBED_TOKEN_KEY: signingKey } = env;
  if (
    !libraryId || !/^\d{1,12}$/.test(libraryId) ||
    !videoId || !videoGuid.test(videoId) ||
    !courseId || !canonicalId.test(courseId) ||
    !lessonId || !canonicalId.test(lessonId) ||
    !signingKey || signingKey.length < 16
  ) return null;
  return { libraryId, videoId, courseId, lessonId, signingKey };
}

export function signedBunnyDemoEmbed(
  config: BunnyDemoConfig,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  if (!Number.isSafeInteger(nowSeconds) || nowSeconds < 0)
    throw new Error('Invalid token clock');
  // Bunny Stream's documented embed-token contract is SHA256(key + videoId + expiry).
  const expires = nowSeconds + 10 * 60;
  const token = createHash('sha256')
    .update(config.signingKey + config.videoId + expires)
    .digest('hex');
  const url = new URL(
    `https://player.mediadelivery.net/embed/${config.libraryId}/${config.videoId}`,
  );
  url.searchParams.set('token', token);
  url.searchParams.set('expires', String(expires));
  url.searchParams.set('autoplay', 'false');
  url.searchParams.set('preload', 'false');
  return url.toString();
}
