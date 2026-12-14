import { useState } from 'react';
import { Archive } from './Archive';
import type { Note, Locator } from './types';
import { endpoint, photoTitle, photoDescription, text, write, read } from './client';

export function PhotoStatus({ status }: { status: Note['analysisStatus'] }) {
  return status === 'pending' || status === 'failed' ? (
    <small className={'photo-status ' + status}>
      {text(status === 'pending' ? 'pendingPhoto' : 'cardFailed')}
    </small>
  ) : null;
}
export function Photo({ note, location, match }: { note: Note; location?: Locator; match?: string }) {
  if (note.attachments?.length) return <Archive note={note} location={location} match={match} />;
  return <LegacyPhoto note={note} />;
}
function LegacyPhoto({ note }: { note: Note }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState<Note>();
  if (!note.hasImage) return null;
  const current = note.analysisStatus === 'failed' && retry?.id === note.id ? retry : note;
  const url = endpoint + '/' + note.id;
  async function analyze() {
    setBusy(true);
    setError(false);
    try {
      const result = await write(url + '/retry-analysis', 'POST', {});
      if (!result.ok) throw new Error();
      setRetry(await read<Note>(url));
      document.dispatchEvent(new Event('memora:refresh'));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <figure className="photo-view">
      <a href={url + '/image'} target="_blank" rel="noopener">
        <img loading="lazy" alt={photoTitle(note)} src={url + '/image'} />
        <span>{text('original')} ↗</span>
      </a>
      {current.analysisStatus === 'pending' && <PhotoStatus status="pending" />}
      {current.analysisStatus === 'failed' && (
        <>
          <small>{text('failedPhoto')}</small>
          <button type="button" disabled={busy} onClick={analyze}>
            {text('retryPhoto')}
          </button>
        </>
      )}
      {error && <small role="alert">{text('failure')}</small>}
      {current.photoDescription && (
        <details>
          <summary>{text('captionLabel')}</summary>
          <p>{photoDescription(current)}</p>
        </details>
      )}
      {current.recognizedText && (
        <details>
          <summary>{text('detected')}</summary>
          <p>{current.recognizedText}</p>
        </details>
      )}
    </figure>
  );
}
