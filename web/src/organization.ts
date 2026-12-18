import type { Note } from './types';

export type Related = Pick<Note, 'id' | 'title' | 'alternateLanguage' | 'alternateTitle'>;
export type Reminder = Omit<Related, 'id'> & {
  id: number;
  memoryId: number;
  revision: number;
  dueAt: string;
  enabled: boolean;
  evidence: string;
};

export const purposes = ['plan', 'order', 'reference', 'idea', 'other'] as const;
export const labels = {
  en: {
    plan: 'Plan',
    order: 'Order',
    reference: 'Reference',
    idea: 'Idea',
    other: 'Uncategorized',
    filter: 'All types',
    type: 'Note type',
    newType: 'New type',
    use: 'Apply',
    auto: 'Let Memora choose',
    suggest: 'Suggested',
    editType: 'Change note type',
    confirm: 'Confirm',
    picking: 'Classifying…',
    learn: 'Confirm a type to help classify similar notes. Your choice stays until you change it.',
    related: 'Related notes',
    back: 'Back',
    upcoming: 'Upcoming',
    reminders: 'Reminders',
    due: 'Due now',
    reminder: 'Reminder',
    add: 'Add reminder',
    empty: 'Nothing scheduled',
    emptyHint: 'Open a note to set a time. Memora can also pick up upcoming dates in your notes.',
    autoTime: 'From your note',
    personal: 'Set by you',
    edit: 'Change time',
    save: 'Save time',
    cancel: 'Cancel',
    snooze: 'In one hour',
    tomorrow: 'Tomorrow at 9',
    pickTime: 'Remind me',
    remove: 'Delete reminder',
    off: 'Off',
    help: 'Reminders appear here while Memora is open. Missed reminders wait for you here.',
    invalid: 'Choose a valid future time.',
    stale: 'This has changed. Reopen the note to see the latest version.',
    error: 'Could not save. Try again.',
    offline: 'Could not load. Retry',
    close: 'Close',
    more: 'Showing the first 100 reminders.',
    invalidType: 'Enter a name of up to 32 characters.',
    paused: 'Off for this reminder',
    dismiss: 'Dismiss notification',
  },
  zh: {
    plan: '计划',
    order: '订单',
    reference: '资料',
    idea: '想法',
    other: '未分类',
    filter: '全部类型',
    type: '笔记类型',
    newType: '新建类型',
    use: '应用',
    auto: '让 Memora 自动分类',
    suggest: '建议',
    editType: '更改笔记类型',
    confirm: '确认',
    picking: '正在分类…',
    learn: '确认类型后，Memora 会参考这条笔记给相似内容分类。你的选择会一直保留，直到你修改。',
    related: '相关笔记',
    back: '返回',
    upcoming: '即将到来',
    reminders: '提醒',
    due: '已到时间',
    reminder: '提醒',
    add: '添加提醒',
    empty: '还没有安排',
    emptyHint: '点开笔记就能设置时间。Memora 也会从笔记里识别即将到来的日程。',
    autoTime: '来自原文',
    personal: '手动设置',
    edit: '修改时间',
    save: '保存时间',
    cancel: '取消',
    snooze: '一小时后',
    tomorrow: '明早 9 点',
    pickTime: '提醒时间',
    remove: '删除提醒',
    off: '已关闭',
    help: '打开 Memora 时会收到应用内提醒，错过的提醒也会保留在这里。',
    invalid: '请选择有效的未来时间。',
    stale: '内容已变更，请重新打开笔记查看最新版本。',
    error: '保存失败，请重试。',
    offline: '未能加载，点击重试',
    close: '关闭',
    more: '当前展示前 100 条提醒。',
    invalidType: '请输入不超过 32 个字符的名称。',
    paused: '此提醒已关闭',
    dismiss: '收起通知',
  },
};
export const purposeName = (value: string, locale: keyof typeof labels) =>
  value.startsWith('custom:') ? value.slice(7) : labels[locale][value as (typeof purposes)[number]];

export function localInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function toInstant(input: string, now = Date.now()) {
  const d = new Date(input);
  if (!Number.isFinite(d.getTime()) || d.getTime() <= now || localInput(d) !== input) return null;
  return d.toISOString();
}
export function tomorrow(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return localInput(d);
}
