import { useRef } from 'react';
import { language } from './client';

export const label = (en: string, zh: string) => (language === 'zh' ? zh : en);

const paths = {
  place: 'M12 22S4 14.5 4 9a8 8 0 0 1 16 0c0 5.5-8 13-8 13ZM9 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  note: 'M5 2h10l5 5v15H5zM14 2v6h6M9 12h7M9 16h6',
  calendar: 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18',
  edit: 'M4 16 16 4a3 3 0 0 1 4 4L8 20l-5 1zm10-10 4 4',
  heart: 'M12 21C9 18 2 14 2 8.5 2 2.7 8.8 1 12 6c3.2-5 10-3.3 10 2.5C22 14 15 18 12 21Z',
  expand: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  voice: 'M3 10v4M7 6v12m5-15v18m5-15v12m4-8v4',
  web: 'M3 5h18v14H3zM3 9h18M7 7h.1M10 7h.1',
  options: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0m5 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  close: 'm6 6 12 12M18 6 6 18',
};
export function Glyph({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Grip({ close }: { close: () => void }) {
  const start = useRef(0);
  return (
    <div
      aria-hidden="true"
      className="sheet-grip"
      onPointerDown={(e) => {
        start.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId) && e.clientY - start.current > 42) close();
      }}
    />
  );
}

export function Highlight({ body, match }: { body: string; match?: string }) {
  const index = match ? body.indexOf(match) : -1;
  if (index < 0 || !match) return <>{body}</>;
  return (
    <>
      {body.slice(0, index)}
      <mark>{match}</mark>
      {body.slice(index + match.length)}
    </>
  );
}
