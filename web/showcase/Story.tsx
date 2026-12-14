import { asset } from './assets';
import { useState } from 'react';
import { Icon, Dialog, useCopy, repo } from './ui';
import { trip, type Entry } from './examples';

function Sketch() {
  return (
    <svg
      className="sketch"
      viewBox="0 0 600 500"
      aria-hidden="true"
      fill="none"
      stroke="#211f1c"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g strokeWidth="4">
        <path d="M39 78 20 55M51 67 43 36M29 98 2 90" />
        <path
          d="M512 415c44 10 73-22 59-44-10-15-32 0-20 19 13 20 51 4 38-46"
          strokeWidth="2.8"
          strokeDasharray="6 7"
        />
        <path d="m578 355 9-19 12 14" strokeWidth="3" />
      </g>
      <path d="M471 34q-5 24-21 24 18 4 17 23 6-21 22-22-18-2-18-25Z" fill="#ffdf42" strokeWidth="2.6" />
      <path d="M502 15q0 13-11 15 11 1 12 12 2-11 10-12-9-1-11-15Z" strokeWidth="2.2" />
    </svg>
  );
}
export function Hero({ open }: { open: (n: Entry) => void }) {
  const t = useCopy(),
    [food, diary, fuji] = trip(t);
  return (
    <section className="hero">
      <div className="frame heroInner">
        <div className="intro">
          <h1>
            {t('Save anything.', '随手记录。')}
            <br />
            {t('Find it ', '随时')}
            <em>
              {t('again.', '找回。')}
              <svg viewBox="0 0 290 33" preserveAspectRatio="none" aria-hidden="true">
                <path
                  fill="#ffda37"
                  d="M2 22C69 2 196-4 272 9l13 5-7 2 11 6-11-1 7 6C189 13 70 21 6 32l5-5-10 1 9-5Z"
                />
              </svg>
            </em>
          </h1>
          <p>
            {t(
              'Your private AI notebook for notes, photos, and documents. Ask in your own words and jump straight to the source.',
              '你的私人 AI 笔记本，收好文字、照片和文档。用自己的话提问，一键回到原始记录。',
            )}
          </p>
          <div className="actions">
            <a className="btn sun" href="#demo">
              {t('Try the demo', '体验演示')}
              <Icon name="arrow" size={21} />
            </a>
            <a className="btn outline" href={repo}>
              <Icon name="github" size={21} />
              {t('View on GitHub', '查看源码')}
            </a>
          </div>
        </div>
        <div className="scene">
          <Sketch />
          <button
            className="print"
            onClick={() => open(fuji)}
            aria-label={t('Open the Mount Fuji photo', '打开富士山照片')}
          >
            <img src={asset('photos/fuji.webp')} alt="" />
            <span>
              {t('Mount Fuji, April 12', '富士山，4 月 12 日')}
              <svg viewBox="0 0 34 28" aria-hidden="true">
                <path
                  d="M17 26Q-3 14 3 5Q10-2 16 10Q24-3 31 4Q36 12 17 26Z"
                  stroke="currentColor"
                  fill="none"
                  strokeWidth="2.5"
                />
              </svg>
            </span>
          </button>
          <button
            className="stick"
            onClick={() =>
              open({
                id: 'list',
                date: '04.14',
                title: t('Tokyo list', '东京清单'),
                kind: 'list',
                body: t('✓ Ueno Park\n✓ Sora Sushi\n□ Pick up film', '✓ 上野公园\n✓ 空寿司\n□ 取胶卷'),
              })
            }
          >
            <strong>{t('Tokyo list', '东京清单')}</strong>
            {[t('Ueno Park', '上野公园'), t('Sora Sushi', '空寿司'), t('Pick up film', '取胶卷')].map(
              (task, i) => (
                <span key={i}>
                  <i>{i < 2 && <Icon name="check" />}</i>
                  {task}
                </span>
              ),
            )}
            <svg className="clip" aria-hidden="true" viewBox="0 0 38 97">
              <path
                d="M29 31v43a13 13 0 0 1-26 0V12C3-1 22-1 22 12v55c0 11-12 11-12 1V26"
                stroke="#675b3e"
                fill="none"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              <path
                d="M29 31v43a13 13 0 0 1-26 0V12C3-1 22-1 22 12v55c0 11-12 11-12 1V26"
                stroke="#fffcdf"
                fill="none"
                strokeWidth="1.6"
              />
            </svg>
          </button>
          <div className="reply">
            <div className="replyQ">
              <Icon name="spark" />
              {t('Where did we eat sushi in Tokyo?', '我们在东京哪儿吃的寿司？')}
            </div>
            <p>
              {t('You went to ', '你去了')}
              <mark>{t('Sora Sushi', '空寿司')}</mark>
              {t(' near Ueno Park.', '，就在上野公园附近。')}
            </p>
            <div className="sources">
              {[food, diary].map((n) => (
                <button key={n.id} onClick={() => open(n)}>
                  <img src={asset('photos/' + n.image + '.webp')} alt="" />
                  {n.title}
                  <Icon name="out" size={13} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Draw({ i }: { i: number }) {
  return (
    <svg
      className="draw"
      width="61"
      height="61"
      viewBox="0 0 62 62"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {
        [
          <g key="paper">
            <g transform="rotate(-14 26 28)">
              <rect x="7" y="9" width="33" height="40" rx="3" fill="#ffdc46" />
              <path d="M12 16h14m-14 7h14" />
            </g>
            <g transform="rotate(10 36 33)">
              <rect x="19" y="15" width="35" height="38" rx="3" fill="#fff" />
              <path d="M24 20h25v24H24z" fill="#add7ff" />
              <path d="M24 37l8-8 7 8 5-5 5 5v7H24Z" fill="#fcf8ef" />
              <circle cx="42" cy="26" r="2" fill="#fff" />
            </g>
          </g>,
          <g key="bubble">
            <path d="M12 37c-12-26 15-32 33-24 18 9 12 35-8 35H24l-12 7 2-13Z" fill="#c8bcff" />
            <path d="M30 17q2 11 12 12-10 2-12 12-1-10-11-12 10-2 11-12Z" fill="white" />
            <path d="M49 4v10m-5-5h10m-2 11 6-2" />
          </g>,
          <g key="lock" transform="rotate(9 31 31)">
            <path d="M16 28v-8a14 14 0 0 1 28 0v8h-6v-8a8 8 0 0 0-16 0v8Z" fill="white" />
            <rect x="10" y="24" width="40" height="30" rx="7" fill="#ffab87" />
            <circle cx="30" cy="36" r="3.5" fill="currentColor" />
            <path d="M30 37v8" strokeWidth="4" />
            <path d="M50 15l5-6m-3 13 7-2" />
          </g>,
        ][i]
      }
    </svg>
  );
}
export function Benefits() {
  const t = useCopy();
  return (
    <section className="frame benefits" aria-label={t('Features', '功能')}>
      {[
        [
          t('Capture anything', '多种方式记录'),
          t(
            'Notes, screenshots, PDFs, and voice memos in one place.',
            '文字、截图、PDF 和语音备忘，尽在一处。',
          ),
        ],
        [
          t('Ask in your own words', '用自己的话提问'),
          t(
            'Answers in English or Chinese link back to your notes.',
            '中英文都能问，每条回答都能回到原始笔记。',
          ),
        ],
        [
          t('Private by design', '隐私优先'),
          t(
            'Your notebook and AI models run on your own computer.',
            '笔记和 AI 模型都保留在你自己的电脑上。',
          ),
        ],
      ].map(([title, text], i) => (
        <div key={i}>
          <Draw i={i} />
          <div>
            <h2>{title}</h2>
            <p>{text}</p>
          </div>
        </div>
      ))}
    </section>
  );
}
export function Stepper({ open }: { open: (n: Entry) => void }) {
  const t = useCopy(),
    [step, select] = useState(0);
  const n = trip(t)[0];
  return (
    <section id="how" className="frame steps">
      <div>
        <h2>{t('How it works', '使用流程')}</h2>
        {[
          [
            t('Save a moment', '保存瞬间'),
            t(
              'Add a quick note or paste a photo. Memora indexes it in the background.',
              '随手记一句，或粘贴一张照片。Memora 在后台建立索引。',
            ),
          ],
          [
            t('Ask a question', '随口提问'),
            t(
              'Your local AI looks through relevant passages, even across languages.',
              '本地 AI 可以跨语言查找相关段落。',
            ),
          ],
          [
            t('Check the source', '核对来源'),
            t(
              'Open a citation to read the original or see the photo. Correct mistakes with the right sources.',
              '打开引用查看原文或照片，还能选对来源来纠正错误。',
            ),
          ],
        ].map(([title, detail], i) => (
          <button key={i} aria-pressed={step === i} onClick={() => select(i)}>
            <span>0{i + 1}</span>
            <span>
              {title}
              <small>{detail}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="stepArt" aria-live="polite">
        <div key={step} className="tourCard">
          <small>
            <img width="24" height="24" src={asset('mark.svg')} alt="" />{' '}
            {t('Sample notebook', '示例笔记本')}
          </small>
          {step !== 1 && (
            <img className="tourImage" src={asset('photos/sushi.webp')} loading="lazy" alt={n.title} />
          )}
          <h3>
            {
              [
                n.title,
                t('Where did we eat sushi in Tokyo?', '我们在东京哪儿吃的寿司？'),
                t('Original note', '原始笔记'),
              ][step]
            }
          </h3>
          <p>
            {step === 1
              ? t('You went to Sora Sushi near Ueno Park.', '你去了上野公园旁的空寿司。')
              : n.body}
          </p>
          <button className="source" onClick={() => open(n)}>
            <Icon name={step === 1 ? 'photo' : 'note'} size={16} />
            {step === 1 ? n.title : t('Open note', '打开笔记')}
            <Icon name="out" size={15} />
          </button>
        </div>
      </div>
    </section>
  );
}
export function Source({ note, close }: { note: Entry; close: () => void }) {
  const t = useCopy();
  return (
    <Dialog title={note.title} close={close}>
      <p className="overline">
        {t('Sample notebook', '示例笔记本')} · {note.date}
      </p>
      {note.image && (
        <img className="fullImage" src={asset('photos/' + note.image + '.webp')} alt={note.title} />
      )}
      <p className="copy">{note.body}</p>
    </Dialog>
  );
}
