import { useState } from 'react';
import { language } from './client';
import { label } from './ReaderControls';
import type { Activity } from './connectors';

function date(value: string) {
  return new Intl.DateTimeFormat(language, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(new Date(value));
}

function describe(outcome: string) {
  const names: Record<string, string> = {
    complete: label('Synced', '已同步'),
    partial: label('Partial scan', '部分同步'),
    network: label('Connection interrupted', '网络或服务中断'),
    incomplete: label('Incomplete response', '返回的列表不完整'),
    quota: label('Request limit reached', '请求已达上限'),
    verification: label('Verification required', '需要本人验证'),
    login: label('Sign in again', '需要重新登录'),
    'wrong-account': label('Account mismatch', '账号不匹配'),
    disabled: label('API disabled', 'API 未启用'),
    denied: label('Permission denied', '没有读取权限'),
    missing: label('Playlist unavailable', '播放列表不可用'),
    interrupted: label('Helper stopped', '助手已中断'),
  };
  return names[outcome] ?? label('Sync failed', '同步失败');
}

type Props = {
  activity?: Activity | null;
  manual: boolean;
  busy: boolean;
  helperOffline?: boolean;
  videos?: boolean;
};

export function SyncActivity({activity, manual, busy, helperOffline, videos}: Props) {
  const [expanded, expand] = useState(false);
  if (!activity) return null;
  const { nextSync, retrying, history } = activity;
  const triggers: Record<string, string> = {
    manual: label('Manual', '手动同步'),
    restore: label('After restart', '重启后恢复'),
    retry: label('Retry', '自动重试'),
    automatic: label('Scheduled', '定时同步'),
  };
  const due = nextSync && Date.parse(nextSync) <= Date.now();
  return (
    <section className="sync-log" aria-label={label('Sync activity', '同步动态')}>
      {!busy && (
        <div className="sync-next">
          <strong>
            {manual ? label('Manual sync only', '仅手动同步')
              : !nextSync ? label('Auto-sync paused', '自动同步已暂停')
              : retrying ? label('Next retry', '下次重试') : label('Next sync', '下次同步')}
          </strong>
          {!manual && nextSync && (
            <time dateTime={nextSync}>
              {due ? (helperOffline ? label('Waiting for helper', '等待助手上线')
                : label('Due now', '即将同步')) : date(nextSync)}
            </time>
          )}
        </div>
      )}
      {helperOffline && !manual && nextSync && (
        <p className="connection-copy">{label('Start the local helper to run scheduled syncs.', '请启动本地助手以执行定时同步。')}</p>
      )}
      {history.length > 0 && (
        <>
          <div className="sync-log-title">
            <strong>{label('Sync history', '同步记录')}</strong>
            {history.length > 2 && (
              <button type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
                {expanded ? label('Show less', '收起') : label('View all', '查看全部') + ' (' + history.length + ')'}
              </button>
            )}
          </div>
          <ol>
            {history.slice(0, expanded ? history.length : 2).map(({ at, trigger, outcome, count, failed }, i) => (
              <li key={at + i} data-ok={outcome === 'complete'}>
                <span>{triggers[trigger]}</span>
                <time dateTime={at}>{date(at)}</time>
                <span>
                  {describe(outcome)}
                  {['complete','partial'].includes(outcome) && ' · ' + (videos
                    ? label(count + (count === 1 ? ' video' : ' videos'), count + ' 个视频')
                    : label(count + ' scanned', '已扫描 ' + count + ' 条'))}
                  {failed > 0 && ' · ' + (videos
                    ? label(failed + ' unavailable', failed + ' 个不可用')
                    : label(failed + ' failed', failed + ' 条失败'))}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
