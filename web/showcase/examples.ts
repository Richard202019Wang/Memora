export type Entry = {
  id: string;
  title: string;
  body: string;
  date: string;
  image?: string;
  kind?: 'pdf' | 'voice' | 'list';
};
export function trip(t: (en: string, zh: string) => string): Entry[] {
  return [
    {
      id: 'sushi',
      date: '04.14',
      title: t('Sushi in Ueno', '上野的寿司'),
      image: 'sushi',
      body: t(
        'We had dinner at Sora Sushi near Ueno Park in Tokyo. Order the scallop nigiri again.',
        '我们在东京上野公园附近的空寿司吃了晚餐。下次还要点扇贝握寿司。',
      ),
    },
    {
      id: 'diary',
      date: '04.14',
      title: t('Tokyo journal', '东京日记'),
      image: 'street',
      body: t(
        'After a long walk through Ueno Park, we found Sora Sushi down a side street. Two seats at the counter, no wait.',
        '逛完上野公园，我们在小巷里找到了空寿司。吧台刚好有两个座位，不用排队。',
      ),
    },
    {
      id: 'fuji',
      date: '04.12',
      title: t('Mount Fuji', '富士山'),
      image: 'fuji',
      body: t(
        'We took the photo of Mount Fuji at Chureito Pagoda just after sunrise. The cherry blossoms were still out.',
        '日出后不久，我们在忠灵塔拍下了富士山。那时樱花还在盛开。',
      ),
    },
  ];
}
