import { asset } from './assets';
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
export const repo = 'https://github.com/Richard202019Wang/Memora';
export const Locale = createContext(false);
export function useCopy() {
  const zh = useContext(Locale);
  return (en: string, cn: string) => (zh ? cn : en);
}

const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  out: 'M5 19 19 5M6 5h13v13',
  down: 'm6 9 6 6 6-6',
  x: 'M6 6l12 12M6 18 18 6',
  plus: 'M5 12h14M12 5v14',
  menu: 'M3 7h18M3 17h18',
  check: 'm4 12 5 5L20 6',
  star: 'm12 2 2.9 6.4 7.1 1-5.2 5 .9 7-5.7-3.3-5.8 3.3 1-7L2 9.4l7-1Z',
  note: 'M5 2.5h9l5 5V21H5zM14 3v5h5M8.5 12h7m-7 4H14',
  photo: 'M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8a1 1 0 1 0 .01 0',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v4M9 22h6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  spark: 'M10 4c1 6 2 8 8 9-6 1-7 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9ZM19 2v6m-3-3h6',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20Z',
  refresh: 'M3 4v6h6M3.6 9a9 9 0 1 1-.1 6',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18',
  edit: 'm4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  back: 'M20 12H4m7-7-7 7 7 7',
};
export type SymbolName = keyof typeof paths | 'github';
export function Icon({ name, size = 19 }: { name: SymbolName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === 'github' ? (
        <path
          fill="currentColor"
          stroke="none"
          d="M12 .5C5.5.5.3 5.8.3 12.3c0 5.2 3.4 9.6 8 11.1.6.1.8-.25.8-.57v-2.2c-3.25.72-3.94-1.38-3.94-1.38-.54-1.37-1.31-1.73-1.31-1.73-1.06-.73.08-.72.08-.72 1.18.08 1.8 1.2 1.8 1.2 1.05 1.82 2.77 1.3 3.44.99.1-.76.41-1.3.75-1.6-2.6-.3-5.34-1.31-5.34-5.82 0-1.28.46-2.33 1.2-3.16-.12-.3-.52-1.49.12-3.1 0 0 .98-.32 3.22 1.2a11 11 0 0 1 5.86 0C17.2 5 18.18 5.32 18.18 5.32c.64 1.6.24 2.8.12 3.1a4.56 4.56 0 0 1 1.2 3.16c0 4.52-2.75 5.52-5.36 5.81.43.37.8 1.09.8 2.19v3.25c0 .32.21.68.81.57a11.73 11.73 0 0 0-3.75-22.9Z"
        />
      ) : (
        <path d={paths[name]} />
      )}
    </svg>
  );
}
export function Brand() {
  return (
    <a className="brand" href="#home">
      <img width="40" height="40" alt="" src={asset('mark.svg')} />
      Memora
    </a>
  );
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useCopy();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modalBody">
        <div className="modalHead">
          <h2>{title}</h2>
          <button aria-label={t('Close', '关闭')} onClick={close}>
            <Icon name="x" size={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
