import { asset } from './assets';
import { useEffect, useState, useRef, type FormEvent } from 'react';
import { Brand, Dialog, Icon, useCopy, type SymbolName } from './ui';
import {
  samples,
  prompts,
  fallback,
  filterNotes,
  maxBody,
  maxTitle,
  maxQuestion,
  maxNotes,
} from './notebook';
import type { Entry } from './examples';
import './demo.css';

const live = document.documentElement.dataset.localReader === 'yes';
type Answer = {
  kind: 'reader' | 'example' | 'search';
  answer: string;
  ids: string[];
  notice?: string;
};
function Ask({ notes, edited, open }: { notes: Entry[]; edited: boolean; open: (n: Entry) => void }) {
  const t = useCopy();
  const [question, setQuestion] = useState(''),
    [result, display] = useState<Answer>(),
    [remaining, count] = useState<number>();
  const busy = useRef<AbortController | null>(null);
  const [waiting, wait] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => () => busy.current?.abort(), []);
  async function ask(value: string) {
    const q = value.trim();
    if (!q || busy.current) return;
    setQuestion(q);
    display(undefined);
    let notice = '';
    if (live && notes.length) {
      const ac = new AbortController();
      busy.current = ac;
      wait(true);
      try {
        const response = await fetch('/guest/ask', {
          method: 'POST',
          signal: ac.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: q,
            notes: notes.map(({ id, title, body }) => ({ id, title, body })),
          }),
        });
        if (response.ok) {
          const { ids, remaining } = await response.json();
          if (!Array.isArray(ids) || !ids.every((id) => notes.some((n) => n.id === id))) throw new Error();
          if (!ac.signal.aborted) {
            count(remaining);
            display({ kind: 'reader', answer: '', ids });
          }
          return;
        }
        if (response.status === 429) {
          count(0);
          notice = t('Daily AI limit reached.', '今天的 AI 次数已用完。');
        } else if (response.status === 422)
          notice = t('Too much text for this preview model.', '内容超出演示模型的处理范围。');
        else throw new Error();
      } catch {
        notice = t('The local reader is unavailable.', '本地模型暂不可用。');
      } finally {
        if (!ac.signal.aborted) {
          busy.current = null;
          wait(false);
        }
      }
      if (ac.signal.aborted) return;
    }
    display({ ...fallback(notes, q, t, edited), notice });
  }
  const label = live
    ? t('Local AI · quoted answers', '本地 AI · 原文回答')
    : t('Guided examples & text search', '示例回答与文字搜索');
  const picked = result?.ids.map((id) => notes.find((n) => n.id === id)!).filter(Boolean) || [];
  return (
    <section className="ask" aria-label={t('Ask Memora', '提问')}>
      <div className="askMeta">
        {label}
        {live && (
          <span>
            {remaining ?? 10}
            {remaining == null ? t(' per day', ' 次/天') : t(' left today', ' 次剩余')}
          </span>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <Icon name="spark" size={26} />
        <input
          ref={field}
          aria-label={t('Your question', '你的问题')}
          maxLength={maxQuestion}
          readOnly={waiting}
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
            display(undefined);
          }}
          placeholder={
            live
              ? t('What would you like to remember?', '你想找什么？')
              : t('Search the sample notes…', '搜索示例笔记…')
          }
        />
        {waiting ? (
          <button
            key="cancel"
            type="button"
            className="btn outline"
            onClick={() => {
              busy.current?.abort();
              busy.current = null;
              wait(false);
            }}
          >
            {t('Cancel', '取消')}
          </button>
        ) : (
          <button key="send" className="btn dark" disabled={!question.trim()}>
            {live ? t('Ask', '提问') : t('Search', '搜索')}
            <Icon name="arrow" size={17} />
          </button>
        )}
      </form>
      {!waiting && !result && (
        <div className="prompts">
          {prompts(t).map((p) => (
            <button key={p.q} onClick={() => ask(p.q)}>
              {p.q}
            </button>
          ))}
        </div>
      )}
      <div role="status" aria-live="polite">
        {waiting && <p className="working">{t('Reading the sample notes…', '正在阅读示例笔记…')}</p>}
        {result && (
          <div className="answer">
            <div className="answerHeading">
              <b>
                {result.kind === 'reader'
                  ? t('From the notebook · Local AI', '笔记原文 · 本地 AI')
                  : result.kind === 'example'
                    ? t('Illustrative answer', '示例回答')
                    : t('Text matches', '文字匹配')}
              </b>
              <button
                onClick={() => {
                  display(undefined);
                  setQuestion('');
                  field.current?.focus();
                }}
              >
                {t('Clear', '清空')}
                <Icon name="x" size={15} />
              </button>
            </div>
            {result.notice && <p className="notice">{result.notice}</p>}
            {result.answer && <p>{result.answer}</p>}
            {!picked.length && (
              <p>
                {result.kind === 'reader'
                  ? t(
                      'I couldn’t find evidence for that in these notes.',
                      '在这些笔记中没有找到支持这个答案的证据。',
                    )
                  : t('No matches. Try a word from a note.', '没有匹配结果，试试笔记里的词。')}
              </p>
            )}
            {picked.map((note) => (
              <button className="evidence" key={note.id} onClick={() => open(note)}>
                {note.image ? (
                  <img src={asset('photos/' + note.image + '.webp')} alt="" />
                ) : (
                  <Icon name="note" size={22} />
                )}
                <span>
                  <b>{note.title}</b>
                  {note.body}
                </span>
                <Icon name="out" size={17} />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Details({
  note,
  close,
  save,
  remove,
}: {
  note: Entry;
  close: () => void;
  save: (n: Entry) => void;
  remove: () => void;
}) {
  const t = useCopy(),
    fresh = !note.id;
  const [mode, change] = useState(fresh ? 'edit' : 'read');
  const [title, name] = useState(note.title),
    [body, write] = useState(note.body);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (title.trim() && body.trim())
      save({ ...note, id: note.id || crypto.randomUUID(), title: title.trim(), body: body.trim() });
  }
  return (
    <Dialog
      title={
        mode === 'read'
          ? note.title
          : fresh
            ? t('New demo note', '新建演示笔记')
            : mode === 'edit'
              ? t('Edit note', '编辑笔记')
              : t('Remove this note?', '要移除这条笔记吗？')
      }
      close={close}
    >
      {mode === 'edit' ? (
        <form className="guestEdit" onSubmit={submit}>
          <p className="overline">
            {t(
              'Use fictional details only. Changes disappear when you leave the demo.',
              '仅输入虚构内容。退出演示后修改将消失。',
            )}
          </p>
          <label>
            {t('Title', '标题')}
            <input required value={title} maxLength={maxTitle} onChange={(e) => name(e.target.value)} />
          </label>
          <label>
            {t('Note', '正文')}
            <textarea
              required
              rows={5}
              value={body}
              maxLength={maxBody}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <div className="modalActions">
            <button type="button" onClick={close}>
              {t('Cancel', '取消')}
            </button>
            <button type="submit" className="btn dark" disabled={!body.trim() || !title.trim()}>
              {t('Save note', '保存笔记')}
            </button>
          </div>
        </form>
      ) : mode === 'delete' ? (
        <>
          <p className="copy">{note.title}</p>
          <div className="modalActions">
            <button onClick={() => change('read')}>{t('Cancel', '取消')}</button>
            <button className="btn dark" onClick={remove}>
              {t('Remove', '移除')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="overline">
            {t('Demo notebook', '演示笔记本')} · {note.date}
          </p>
          {note.image && (
            <img className="fullImage" src={asset('photos/' + note.image + '.webp')} alt={note.title} />
          )}
          <p className="copy">{note.body}</p>
          <div className="modalActions">
            <button onClick={() => change('delete')}>
              <Icon name="trash" size={16} />
              {t('Remove', '移除')}
            </button>
            <button className="btn dark" onClick={() => change('edit')}>
              <Icon name="edit" size={16} />
              {t('Edit', '编辑')}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

function Board({
  notes,
  newEntry,
  open,
}: {
  notes: Entry[];
  newEntry: () => void;
  open: (n: Entry) => void;
}) {
  const t = useCopy(),
    [filter, select] = useState(0);
  const [query, find] = useState('');
  const shown = filterNotes(notes, query).filter((n) => !filter || (filter === 1 ? !!n.image : !n.image));
  return (
    <section className="guestBoard">
      <div className="tools">
        <div className="filters">
          {[t('All notes', '全部'), t('Photos', '照片'), t('Text', '文字')].map((label, i) => (
            <button key={i} aria-pressed={filter === i} onClick={() => select(i)}>
              {label}
            </button>
          ))}
        </div>
        <label>
          <Icon name="search" size={17} />
          <input
            type="search"
            aria-label={t('Filter notes', '筛选笔记')}
            value={query}
            onChange={(e) => find(e.target.value)}
            placeholder={t('Filter notes', '筛选笔记')}
          />
        </label>
        <button className="btn sun" onClick={newEntry} disabled={notes.length >= maxNotes}>
          <Icon name="plus" />
          {t('New note', '新笔记')}
        </button>
      </div>
      {notes.length >= maxNotes && (
        <p className="overline">
          {t(
            'This demo holds up to 18 notes. Remove one to add another.',
            '演示最多放 18 条笔记，移除一条后再添加。',
          )}
        </p>
      )}
      {!shown.length && (
        <p className="working">
          {t('No notes match. Clear the filter or add a note.', '没有匹配的笔记。清除筛选或新建笔记。')}
        </p>
      )}
      <div className="cards">
        {shown.map((n) => {
          const [icon, type]: [SymbolName, string] =
            n.kind === 'voice'
              ? ['mic', t('Voice transcript', '语音转写')]
              : n.kind === 'pdf'
                ? ['note', t('PDF excerpt', 'PDF 摘录')]
                : n.kind === 'list'
                  ? ['check', t('Checklist', '清单')]
                  : ['note', t('Note', '笔记')];
          return (
            <button
              key={n.id}
              className={'guestCard ' + (n.image ? 'snapshot' : n.kind || '')}
              onClick={() => open(n)}
            >
              {n.image ? (
                <img src={asset('photos/' + n.image + '.webp')} alt="" />
              ) : (
                <small>
                  <Icon name={icon} size={16} />
                  {type}
                </small>
              )}
              <strong>{n.title}</strong>
              {!n.image && <span>{n.body}</span>}
              <small>
                {n.date}
                <Icon name="out" size={15} />
              </small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function Demo({ toggle, zh }: { toggle: () => void; zh: boolean }) {
  const t = useCopy();
  const [picked, open] = useState<Entry>(),
    [confirm, askReset] = useState(false);
  const [changes, modify] = useState<Map<string, Entry | null>>(new Map());
  const [version, refresh] = useState(0);
  const originals = samples(t);
  const notes = [
    ...Array.from(changes.values())
      .filter((entry): entry is Entry => !!entry && !originals.some((n) => n.id === entry.id))
      .reverse(),
    ...originals.map((n) => (changes.has(n.id) ? changes.get(n.id) : n)).filter((n): n is Entry => !!n),
  ];
  function update(id: string, n: Entry | null) {
    const next = new Map(changes);
    if (n || originals.some((o) => o.id === id)) next.set(id, n);
    else next.delete(id);
    modify(next);
    open(undefined);
    refresh((v) => v + 1);
  }
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    document.title = t('Demo notebook — Memora', '演示笔记本 — Memora');
  }, [zh]);
  return (
    <div className="guest">
      <header>
        <div className="frame top">
          <Brand />
          <div className="end">
            <button className="language" onClick={toggle}>
              <Icon name="globe" size={17} />
              {t('中文', 'English')}
            </button>
            <a href="#home" className="exit">
              <Icon name="back" size={17} />
              {t('Exit demo', '退出演示')}
            </a>
          </div>
        </div>
      </header>
      <main className="frame">
        <div className="guestTitle">
          <h1>{t('Demo notebook', '演示笔记本')}</h1>
          <button className="reset" onClick={() => askReset(true)}>
            <Icon name="refresh" size={16} />
            {t('Reset', '重置')}
          </button>
        </div>
        <p className="hint">
          {t(
            'Fictional samples. Edits last until you leave or reload.',
            '演示内容均为虚构，退出或刷新后修改将消失。',
          )}
        </p>
        <Ask notes={notes} open={open} edited={changes.size > 0} key={'ask' + zh + version} />
        <Board
          notes={notes}
          open={open}
          key={'board' + zh + version}
          newEntry={() =>
            open({
              id: '',
              date: new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', { month: 'short', day: 'numeric' }).format(
                new Date(),
              ),
              title: '',
              body: '',
            })
          }
        />
      </main>
      {picked && (
        <Details
          note={picked}
          close={() => open(undefined)}
          save={(n) => update(n.id, n)}
          remove={() => update(picked.id, null)}
        />
      )}
      {confirm && (
        <Dialog title={t('Reset the demo?', '重置演示？')} close={() => askReset(false)}>
          <p className="copy">
            {t(
              'This clears your temporary changes and restores all the samples.',
              '将清除你的临时改动，并恢复全部示例笔记。',
            )}
          </p>
          <div className="modalActions">
            <button onClick={() => askReset(false)}>{t('Cancel', '取消')}</button>
            <button
              className="btn dark"
              onClick={() => {
                modify(new Map());
                refresh((n) => n + 1);
                askReset(false);
              }}
            >
              {t('Reset demo', '重置演示')}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
