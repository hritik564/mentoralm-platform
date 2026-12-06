'use client';
import { useEffect, useState } from 'react';

type Recording = {
  sessionId: string;
  courseId: string;
  itemId: string;
  title: string;
  courseTitle: string;
  batch: string;
  batchCode: string;
  startsAt: string;
  recordingTitle: string | null;
};
type Page = {
  rows: Recording[];
  nextOffset: number | null;
  historyLimitReached?: boolean;
  playbackAvailable: boolean;
};

export function RecordingLibrary() {
  const [state, setState] = useState<{
      offset: number;
      page: Page;
      error: string;
    }>({
      offset: -1,
      page: { rows: [], nextOffset: null, playbackAvailable: false },
      error: '',
    }),
    [offset, setOffset] = useState(0),
    [playing, setPlaying] = useState<string | null>(null);
  const loading = state.offset !== offset,
    page = loading
      ? { rows: [], nextOffset: null, playbackAvailable: false }
      : state.page,
    error = loading ? '' : state.error;
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('lms:focus-mode', {
        detail: { active: Boolean(playing) },
      }),
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent('lms:focus-mode', { detail: { active: false } }),
      );
    };
  }, [playing]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/lms/recordings?offset=${offset}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = (await response.json()) as Page & { error?: string };
        if (!response.ok)
          throw new Error(result.error || 'Recordings are unavailable.');
        setState({ offset, page: result, error: '' });
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setState({
            offset,
            page: { rows: [], nextOffset: null, playbackAvailable: false },
            error:
              reason instanceof Error
                ? reason.message
                : 'Recordings are unavailable.',
          });
      });
    return () => controller.abort();
  }, [offset]);
  return (
    <section className="lms-section" aria-labelledby="recording-library-title">
      <h2 id="recording-library-title">Session recordings</h2>
      <p>
        Published recordings for your eligible course and Batch memberships.
        Watching a recording does not change attendance or completion.
      </p>
      <p role="status" aria-live="polite">
        {loading ? 'Loading recordings…' : error}
      </p>
      {!loading && !error && !page.playbackAvailable && (
        <p>
          Private recording playback is not configured for this environment.
        </p>
      )}
      {!loading &&
        !error &&
        page.playbackAvailable &&
        page.rows.length === 0 && (
          <p>
            {page.nextOffset !== null
              ? 'No matching recording appeared in this page. More recordings may be available; load the next page to continue searching.'
              : page.historyLimitReached
                ? 'The searchable recording history limit was reached. Some older results may not be shown.'
                : 'No published recordings are currently available for your eligible Batches.'}
          </p>
        )}
      {page.rows.length > 0 && (
        <ul className="lms-dense-list">
          {page.rows.map((recording) => (
            <li className="lms-learning-row" key={recording.sessionId}>
              <div className="lms-row-main">
                <span className="lms-eyebrow">
                  {recording.courseTitle} · {recording.batch} (
                  {recording.batchCode})
                </span>
                <h3>{recording.recordingTitle || recording.title}</h3>
                <p>
                  {recording.title} ·{' '}
                  {new Date(recording.startsAt).toLocaleString('en-GB')}
                </p>
              </div>
              {playing === recording.sessionId ? (
                <div className="lms-recording-player">
                  <video
                    controls
                    preload="none"
                    playsInline
                    aria-label={`Recording for ${recording.title}`}
                    src={`/api/lms/recordings/${encodeURIComponent(recording.sessionId)}?course=${encodeURIComponent(recording.courseId)}&item=${encodeURIComponent(recording.itemId)}`}
                  />
                  <button
                    className="lms-action lms-action--secondary"
                    onClick={() => setPlaying(null)}
                  >
                    Close player
                  </button>
                </div>
              ) : (
                <button
                  className="lms-action"
                  onClick={() => setPlaying(recording.sessionId)}
                >
                  Watch recording
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {page.nextOffset !== null && (
        <button
          className="lms-action lms-action--secondary"
          disabled={loading}
          onClick={() => setOffset(page.nextOffset!)}
        >
          Load more recordings
        </button>
      )}
      {!loading &&
        !error &&
        page.historyLimitReached &&
        page.rows.length > 0 && (
          <p role="status">
            The searchable recording history limit was reached. Some older
            results may not be shown.
          </p>
        )}
    </section>
  );
}
