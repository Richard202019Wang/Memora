import { useState } from 'react';
import { models, summary, records, readers, type Reader } from './metrics';
import { Icon, repo, useCopy } from './ui';
import './engineering.css';

const java = 'memora-server/src/main/java/com/memora/';
const link = (path: string) => repo + '/blob/main/' + path;

export function Engineering() {
  const t = useCopy(),
    [active, choose] = useState(0);
  const topics = [
    {
      name: t('Frontend', '前端'),
      title: t('A citation you can open', '引用可以直接打开'),
      text: t(
        'A streamed reply can change while it arrives. React shows the progress and waits for the final event before saving an answer in the tab. Corrections carry the original note IDs and revisions.',
        '流式回答途中可能变化。React 展示进度，收到最终事件才把回答加入本页历史。纠错时会携带原始笔记 ID 和版本号。',
      ),
      flow: [
        ['React', 'web/src/main.tsx'],
        ['NDJSON', 'web/src/assistant/stream.ts'],
        [t('Sources', '来源'), 'web/src/assistant/index.tsx'],
        [t('Corrections', '纠正'), 'web/src/assistant/CorrectionEditor.tsx'],
      ],
      guide: 'web/README.md',
      label: t('Read the client guide', '阅读客户端文档'),
    },
    {
      name: t('Backend', '后端'),
      title: t('One photo, two notes', '同一张照片，两条笔记'),
      text: t(
        'When you save the same photo twice, PostgreSQL keeps one original in your account. The two notes keep their own titles and revisions. The server checks ownership again when you open a source.',
        '同一账户保存两次相同照片，PostgreSQL 只保留一份原图。两条笔记各自保留标题和版本。打开来源时服务端再次验证归属。',
      ),
      flow: [
        ['Spring Security', java + 'account/SecurityConfig.java'],
        ['Note API', java + 'memory/MemoryController.java'],
        ['ImageStore', java + 'memory/ImageStore.java'],
        ['PostgreSQL', 'memora-server/src/main/resources/db/postgresql/V17__shared_image_originals.sql'],
      ],
      guide: 'docs/api.md',
      label: t('Explore the API', '查看 API'),
    },
    {
      name: t('AI & retrieval', 'AI 与检索'),
      title: t('What happens when readers disagree?', '两次阅读有分歧怎么办？'),
      text: t(
        'For short notes the local 4B model checks evidence from two perspectives. If the sets differ, it reads in reverse order. Java maps the votes to stable note IDs and keeps each source with two votes.',
        '短笔记由本地 4B 模型从两个角度检查。有分歧时再倒序读一次。Java 按固定的笔记 ID 计票，保留得到两票的来源。',
      ),
      flow: [
        ['pgvector', java + 'assistant/NoteIndex.java'],
        ['BGE', java + 'assistant/LocalReranker.java'],
        ['Qwen3 4B', java + 'assistant/ShortNoteReader.java'],
        [t('Evidence', '证据'), java + 'assistant/NotebookAssistant.java'],
      ],
      guide: 'docs/phase-3-recall.md',
      label: t('Follow one question', '追踪一次提问'),
    },
    {
      name: t('Infrastructure', '基础设施'),
      title: t('Where did 3.30 seconds go?', '3.30 秒花在哪里？'),
      text: t(
        'In one recorded query, ranking took 1.60 s and reading took 1.31 s. OpenTelemetry spans make the difference visible in Grafana. For background imports, a separate Kubernetes lab checks two workers against 640 synthetic notes.',
        '一次实测中，排序用了 1.60 秒，阅读用了 1.31 秒。Grafana 可查看 OpenTelemetry 记录的各步耗时。独立的 Kubernetes 实验用 640 条模拟笔记检查双工作进程导入。',
      ),
      flow: [
        ['Spring Boot', java + 'assistant/AssistantController.java'],
        ['OpenTelemetry', java + 'ops/LocalTracing.java'],
        ['Tempo', 'compose.trace.yaml'],
        ['Grafana', 'docs/grafana.md'],
      ],
      guide: 'docs/tracing.md',
      label: t('See the recorded example', '查看实测案例'),
    },
  ];
  const topic = topics[active];
  return (
    <>
      <section id="engineering" className="technical">
        <div className="frame">
          <div className="byline">
            <h2>{t('Inside Memora', '技术实现')}</h2>
            <a href="https://github.com/Richard202019Wang">
              <Icon name="github" />
              {t('Built by Richard Wang', '开发者 Richard Wang')}
              <Icon name="out" size={16} />
            </a>
          </div>
          <div className="topics">
            {topics.map((item, i) => (
              <button key={i} aria-pressed={i === active} onClick={() => choose(i)}>
                {item.name}
              </button>
            ))}
          </div>
          <div className="decision" aria-live="polite">
            <div>
              <h3>{topic.title}</h3>
              <p>{topic.text}</p>
              <a className="jump" href={link(topic.guide)}>
                {topic.label}
                <Icon name="out" size={15} />
              </a>
              {active === 3 && (
                <a className="jump" href={link('docs/cluster.md')}>
                  {t('Worker lab', '工作进程实验')}
                  <Icon name="out" size={15} />
                </a>
              )}
            </div>
            <ol className="trail" aria-label={t('Implementation on GitHub', 'GitHub 实现')}>
              {topic.flow.map(([name, file], i) => (
                <li key={file}>
                  <a href={link(file)}>
                    <small>0{i + 1}</small>
                    <b>{name}</b>
                    <span>{file.split('/').at(-1)}</span>
                    <Icon name="out" size={16} />
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
      <Benchmark />
    </>
  );
}

function Benchmark() {
  const t = useCopy();
  const [language, set] = useState('all'),
    [id, select] = useState(44);
  const rows = records.filter((r) => r.lang === language || language === 'all');
  const results = models.map((model) => ({ model, ...summary(rows, model) }));
  const cases = [
    [
      44,
      t('Train and bus', '往返交通'),
      t(
        'The question asks for both legs. The train leaves Union Station at 6:15 am. The bus returns to Town Hall at 9:20 pm. The 4B reader missed the return trip.',
        '题目询问往返两程。火车早上 6:15 从联合车站出发，巴士晚上 9:20 到市政厅。4B 漏了回程。',
      ),
    ],
    [
      60,
      t('Missing time', '缺少时间'),
      t(
        'The vet booked Milo for September 6. The question asks for the time of day. Selecting the appointment note still counts as an unsupported answer.',
        'Milo 的看诊日期是 9 月 6 日。题目问几点，笔记没有写。选择这条预约笔记仍算无依据回答。',
      ),
    ],
    [
      79,
      t('Extra source', '多余引用'),
      t(
        'The question asks when and where the two pottery classes took place. A price note adds no evidence. Even with both classes found, that extra source fails the exact-set check.',
        '题目只问两次陶艺课的时间和地点。即使两次课都找到了，多引用一条价格笔记也不能算完全正确。',
      ),
    ],
    [
      1,
      t('Changed plans', '计划变更'),
      t(
        'Monday moved to the piano room at 7 pm. Wednesday moved to the dance studio at 5:30 pm. All three methods skipped the superseded schedule.',
        '周一改到晚上七点在琴房，周三改到下午五点半在舞蹈室。三种方式都排除了旧时间表。',
      ),
    ],
  ] as const;
  const sample = records[id - 1];
  const row = cases.find((r) => r[0] === id)!;
  const sec = (ms: number) => (ms / 1000).toFixed(3) + ' s';
  const format = (ids: number[]) => ids.join(' + ') || t('None', '无');
  return (
    <section className="frame report" id="benchmarks">
      <div className="byline">
        <h2>{t('The reader benchmark', '阅读模型评测')}</h2>
        <div className="filters">
          {[
            ['all', t('All', '全部')],
            ['en', t('English', '英文')],
            ['zh', t('Chinese', '中文')],
          ].map(([code, label]) => (
            <button key={code} onClick={() => set(code)} aria-pressed={language === code}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="scope">
        {t(
          'Recorded on an M1 Pro with 16 GB of memory. Each reader saw the same candidate notes. Times cover evidence selection only.',
          '在 16 GB 内存的 M1 Pro 上实测。每种方式阅读同一批候选笔记，耗时仅包含证据筛选。',
        )}
      </p>
      <div className="scoreArea" aria-live="polite">
        <table>
          <caption>
            {t('Synthetic questions', '模拟题')} · {rows.length}
          </caption>
          <thead>
            <tr>
              {[
                t('Reader', '阅读模型'),
                t('Exact sets', '完全匹配'),
                t('Recall', '召回率'),
                t('Multi-source', '多来源正确'),
                t('Unsupported', '无依据误答'),
                t('Median', '中位数'),
                t('P95', 'P95'),
              ].map((h) => (
                <th scope="col" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.model}>
                <th scope="row">{readers[r.model]}</th>
                <td>
                  {r.exact}/{r.n}
                </td>
                <td>{((r.hits / r.required) * 100).toFixed(1)}%</td>
                <td>
                  {r.completeMulti}/{r.multi}
                </td>
                <td>
                  {r.unsupported}/{r.absent}
                </td>
                <td>{sec(r.p50)}</td>
                <td>{sec(r.p95)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="fine">
        {t(
          'An exact match requires every expected citation and no extras. Unsupported counts selections on questions with no evidence. NLI adds a separate entailment check to 4B.',
          '完全匹配要求引用不多不少。无依据误答统计无答案时仍选中笔记的次数。NLI 在 4B 后追加一次语义蕴含检查。',
        )}
      </p>
      <div className="caseStudy">
        <div>
          <h3>{t('What the scores miss', '走进具体案例')}</h3>
          <p>
            {t(
              'Compare individual cases from the full bilingual set. Numbers identify notes within each question.',
              '对照完整双语测试集中的案例。编号仅表示每题内的候选笔记。',
            )}
          </p>
          <div className="cases">
            {cases.map(([key, name]) => (
              <button key={key} onClick={() => select(key)} aria-pressed={id === key}>
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="sample" aria-live="polite">
          <b>
            {t('Case', '案例')} {id} · {row[1]}
          </b>
          <p>{row[2]}</p>
          <dl>
            {(['expected', ...models] as ('expected' | Reader)[]).map((m) => (
              <div key={m}>
                <dt>{m === 'expected' ? t('Expected', '正确引用') : readers[m]}</dt>
                <dd>{format(m === 'expected' ? sample.expected : sample[m].ids)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <a className="jump" href={link('docs/phase-3-recall.md')}>
        {t('Read the model decision', '阅读模型选择报告')}
        <Icon name="out" size={15} />
      </a>
    </section>
  );
}
