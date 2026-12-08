'use client';
import { useState } from 'react';

type Recording = {
  id: string;
  itemId: string;
  title: string;
  recordingTitle: string | null;
};

export function SessionRecordingPlayer({
  courseId,
  recordings,
  playbackAvailable,
}: {
  courseId: string;
  recordings: Recording[];
  playbackAvailable: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!playbackAvailable)
    return (
      <section
        className="lms-session-player-empty"
        aria-label="Session recording"
      >
        <span className="lms-session-player-empty__icon" aria-hidden="true">
          ▶
        </span>
        <h2>Not available</h2>
        <p>Recording playback is not available for this session.</p>
      </section>
    );
  if (!recordings.length)
    return (
      <section
        className="lms-session-player-empty"
        aria-label="Session recording"
      >
        <span className="lms-session-player-empty__icon" aria-hidden="true">
          ▶
        </span>
        <h2>Not available</h2>
        <p>No recording is available for this session yet.</p>
      </section>
    );
  return (
    <div className="lms-session-recordings">
      {recordings.map((recording) => {
        const src = `/api/lms/recordings/${encodeURIComponent(recording.id)}?course=${encodeURIComponent(courseId)}&item=${encodeURIComponent(recording.itemId)}`;
        return (
          <section className="lms-session-recording" key={recording.id}>
            <h2 className="sr-only">
              {recording.recordingTitle || recording.title}
            </h2>
            {failed === recording.id ? (
              <div className="lms-session-player-empty" role="status">
                <h3>Recording could not be loaded</h3>
                <p>
                  Try again later or contact Support if the problem continues.
                </p>
              </div>
            ) : (
              <video
                controls
                preload="metadata"
                aria-label={
                  recording.recordingTitle || `Recording of ${recording.title}`
                }
                onError={() => setFailed(recording.id)}
              >
                <source src={src} />
                Your browser cannot play this recording.
              </video>
            )}
            <p className="lms-session-recording__title">
              {recording.recordingTitle || recording.title}
            </p>
          </section>
        );
      })}
    </div>
  );
}
