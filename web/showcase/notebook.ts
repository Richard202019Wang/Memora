import { trip, type Entry } from './examples.ts';
type Translate = (en: string, zh: string) => string;
export function samples(t: Translate): Entry[] {
  const [sushi, diary, fuji] = trip(t);
  return [
    fuji,
    {
      id: 'list',
      date: '04.19',
      kind: 'list',
      title: t('Market list', '周末采购'),
      body: t(
        '✓ Coffee beans\n✓ Croissants\n□ Lemons\n□ Fresh mint',
        '✓ 咖啡豆\n✓ 羊角面包\n□ 柠檬\n□ 新鲜薄荷',
      ),
    },
    sushi,
    {
      id: 'work',
      kind: 'voice',
      date: '04.18',
      title: t('Design review', '设计评审'),
      body: t(
        'Maya will send the revised icons by Thursday. I’ll test the onboarding flow on Friday.',
        '周四前玛雅会把改好的图标发来。我周五测试新用户引导流程。',
      ),
    },
    {
      id: 'pottery',
      date: '04.17',
      title: t('Pottery workshop', '陶艺体验课'),
      image: 'clay',
      body: t(
        'Saturday at 11 am in Studio 4. The pottery teacher provides clay and tools.',
        '周六上午 11 点在 4 号工作室上陶艺课。老师会提供陶土和工具。',
      ),
    },
    {
      id: 'ticket',
      date: '04.15',
      kind: 'pdf',
      title: t('Train ticket', '火车票'),
      body: t(
        'Shinkansen to Kyoto. Tokyo Station, April 16 at 9:15 am. Car 8, seat 12A.',
        '前往京都的新干线。4 月 16 日上午 9:15 从东京站出发。8 号车厢，12A 座。',
      ),
    },
    diary,
    {
      id: 'reading',
      date: '04.10',
      title: t('Reading notes', '读书笔记'),
      body: t(
        'For spaced repetition, review after one day, then a week. Try recalling the answer before turning the card over.',
        '间隔重复学习法：隔一天复习一次，之后隔一周。先尝试自己回想，再看卡片背面。',
      ),
    },
    {
      id: 'coffee',
      image: 'coffee',
      date: '04.09',
      title: t('Breakfast with June', '和小君吃早餐'),
      body: t(
        'Our Sunday ritual at Maple Bakery is a warm croissant and a flat white.',
        '每周日我们都去枫叶面包房，点一个热羊角面包和一杯馥芮白。',
      ),
    },
    {
      id: 'studio',
      kind: 'pdf',
      date: '04.18',
      title: t('Studio welcome guide', '工作室须知'),
      body: t(
        'For the pottery workshop, bring an apron and a small towel. Leave finished pots for glazing.',
        '上陶艺课请带上围裙和小毛巾。做好的陶器请留在工作室上釉。',
      ),
    },
    {
      id: 'shop',
      image: 'shop',
      date: '04.16',
      title: t('Kyoto coffee stop', '京都的咖啡店'),
      body: t(
        'Found a tiny coffee shop in Kyoto with a vending machine by the door.',
        '在京都发现一家小咖啡店，门口有台自动售货机。',
      ),
    },
    {
      id: 'birthday',
      date: '04.08',
      title: t('A birthday idea', '生日灵感'),
      body: t(
        'June’s birthday is on May 6. Look for a pocket sketchbook with blue paper.',
        '小君的生日是 5 月 6 日。找一本蓝色纸张的口袋速写本当礼物。',
      ),
    },
    {
      id: 'menu',
      date: '04.08',
      title: t('Dinner plans', '晚餐计划'),
      body: t(
        'I’ll make lemon pasta. Sam is bringing the salad and a loaf of sourdough.',
        '我来做柠檬意面，萨姆负责带沙拉和酸面包。',
      ),
    },
  ];
}

// Curated examples for the standalone build. Never used as routing rules for the live model.
export function prompts(t: Translate) {
  return [
    {
      q: t('Where did we eat sushi in Tokyo?', '我们在东京哪儿吃的寿司？'),
      answer: t('You went to Sora Sushi near Ueno Park.', '你去了上野公园附近的空寿司。'),
      ids: ['sushi', 'diary'],
    },
    {
      q: t('What should I bring to pottery?', '陶艺课要带什么？'),
      answer: t(
        'Bring an apron and a small towel. The teacher supplies clay and tools.',
        '带围裙和小毛巾。老师会提供陶土和工具。',
      ),
      ids: ['studio', 'pottery'],
    },
    {
      q: t('When is my train to Kyoto?', '去京都的火车几点开？'),
      answer: t('April 16 at 9:15 am from Tokyo Station.', '4 月 16 日上午 9:15 从东京站出发。'),
      ids: ['ticket'],
    },
  ];
}
export function content(n: Pick<Entry, 'title' | 'body'>) {
  return n.title + '\n' + n.body;
}
const normalize = (s: string) => s.toLocaleLowerCase().normalize('NFKC');
export function filterNotes(notes: Entry[], q: string) {
  const term = normalize(q.trim());
  return notes.filter((n) => normalize(content(n)).includes(term));
}

// A browser-only term search. Rank by relative rarity, never label matches as AI output.
export function excerpts(notes: Entry[], q: string) {
  const terms = new Set<string>();
  const normalized = normalize(q.trim());
  if (!normalized) return [];
  const exact = filterNotes(notes, q);
  if (exact.length) return exact;
  for (const word of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(normalized)) {
    if (word.isWordLike && Array.from(word.segment).length > 1) terms.add(word.segment);
  }
  const docs = notes.map((n) => ({ id: n.id, body: normalize(content(n)), score: 0 }));
  for (const term of terms) {
    const hits = docs.filter((d) => d.body.includes(term));
    if (hits.length > Math.max(2, docs.length / 3)) continue;
    for (const hit of hits) hit.score += Math.log(1 + docs.length / hits.length) * term.length;
  }
  const best = Math.max(0, ...docs.map((d) => d.score));
  return docs
    .filter((d) => d.score > 0 && d.score >= best * 0.65)
    .sort((a, b) => b.score - a.score)
    .map((d) => notes.find((n) => n.id === d.id)!);
}
export type Result = { ids: string[] };
export function fallback(notes: Entry[], q: string, t: Translate, edited: boolean) {
  const preset = edited ? undefined : prompts(t).find((p) => p.q === q);
  if (preset) return { kind: 'example' as const, answer: preset.answer, ids: preset.ids };
  const matches = excerpts(notes, q);
  return { kind: 'search' as const, answer: '', ids: matches.map((n) => n.id) };
}
export const maxNotes = 18;
export const maxTitle = 55;
export const maxBody = 320;
export const maxQuestion = 240;
