import { useRef, useState, useEffect } from 'react';
import { read, text, write } from './client';
import { label } from './ReaderControls';
import type { Match } from './places';

type Provider = 'Photon' | 'Geoapify';

export function useOnlineProvider() {
  const [provider, setProvider] = useState<Provider>();
  useEffect(() => {
    let current = true;
    read<{ provider: string }>('/api/v1/places/online')
      .then(({ provider }) => {
        if (current && (provider === 'Photon' || provider === 'Geoapify')) setProvider(provider);
      })
      .catch(() => {
        /* The form still works offline. */
      });
    return () => {
      current = false;
    };
  }, []);
  return provider;
}

export function GeoapifyCredit() {
  return (
    <span>
      Powered by{' '}
      <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">
        Geoapify
      </a>{' '}
      · OpenAddresses · GeoNames
    </span>
  );
}

export function AddressSearch({
  value,
  update,
  select,
  initial,
  context,
  jump = false,
}: {
  value: string;
  update: (text: string) => void;
  select: (m: Match) => void;
  initial?: Match[];
  context?: string;
  jump?: boolean;
}) {
  const provider = useOnlineProvider();
  const [matches, show] = useState(initial);
  const [searching, wait] = useState(false);
  const [online, remote] = useState(false);
  const [error, fail] = useState(0);
  const [retry, retryIn] = useState(0);
  const request = useRef(0);
  function clear() {
    request.current++;
    wait(false);
    show(undefined);
    fail(0);
    retryIn(0);
  }
  async function lookup(useOnline = false) {
    if (!value.trim() || searching) return;
    clear();
    const ticket = request.current;
    remote(useOnline);
    wait(true);
    try {
      // Only the explicit online button may send this field outside the local installation.
      const response = useOnline
        ? await write('/api/v1/places/online', 'POST', { label: value.trim(), provider })
        : await write('/api/v1/places/lookup', 'POST', { label: value.trim(), context });
      if (!response.ok) {
        if (ticket === request.current) {
          retryIn(Number(response.headers.get('Retry-After')) || 0);
          fail(response.status);
        }
        return;
      }
      const results: Match[] = await response.json();
      if (ticket === request.current) show(results);
    } catch {
      if (ticket === request.current) fail(502);
    } finally {
      if (ticket === request.current) wait(false);
    }
  }
  return (
    <div className="address-search">
      <label>
        {jump ? label('Move map to', '移动地图到') : label('Address or place', '地址或地点')}
        <input
          value={value}
          maxLength={240}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          placeholder={
            jump
              ? label('City or landmark', '城市或地标')
              : label('Street address, café or city', '输入街道地址、店名或城市')
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void lookup();
            }
          }}
          onChange={(e) => {
            clear();
            update(e.target.value);
          }}
        />
      </label>
      <button
        className="local-lookup"
        type="button"
        onClick={() => lookup()}
        disabled={searching || !value.trim()}
      >
        {searching && !online ? text('loading') : label('Find locally', '本地查找')}
      </button>
      {provider && (
        <>
          <button
            className="online-lookup"
            type="button"
            onClick={() => lookup(true)}
            disabled={searching || !value.trim()}
          >
            {searching && online ? text('loading') : label('Search online', '在线搜索')}
          </button>
          <p className="search-disclosure">
            {label(
              'Online search sends only this field to ' + provider + '.',
              '在线搜索只把输入框中的文字发送给 ' + provider + '。',
            )}{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
              © OpenStreetMap contributors
            </a>{' '}
            {provider === 'Geoapify' && <GeoapifyCredit />}
          </p>
        </>
      )}
      {!!error && (
        <p role="alert">
          {!online
            ? text('failure')
            : error === 429
              ? retry > 0
                ? label('Try online again in about ', '请约 ') +
                  (retry <= 60
                    ? retry + label(' seconds.', ' 秒后再试。')
                    : Math.ceil(retry / 60) + label(' minutes.', ' 分钟后再试。'))
                : label(
                    'Online search is rate limited. Try locally or save the address.',
                    '在线查询已限流，可使用本地查找或先保存地址。',
                  )
              : error === 409
                ? label(
                    'Search settings changed. Reopen this form.',
                    '搜索设置已更新，请重新打开表单。',
                  )
                : error === 503
                  ? label('Online search is disabled on this server.', '本机已关闭在线搜索。')
                  : label(
                      'Online search is unavailable. You can still search locally.',
                      '在线服务暂时不可用，仍可使用本地查找。',
                    )}
        </p>
      )}
      {matches &&
        (matches.length ? (
          <div className="local-results">
            {matches.map((m, i) => (
              <button
                type="button"
                key={i}
                onClick={() => {
                  clear();
                  select(m);
                }}
              >
                <strong>{m.label}</strong>
                <small>
                  {[
                    m.area,
                    online
                      ? m.approximate
                        ? label('Approximate area', '大致范围')
                        : provider
                      : m.saved
                        ? label('Saved on my map', '我的地图')
                        : m.city
                          ? label('City center · approximate', '城市中心 · 大致位置')
                          : label('Local map', '本地地图'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </button>
            ))}
          </div>
        ) : (
          <p role="status">
            {!provider
              ? label(
                  'No local match. Try a city or choose a spot on the map.',
                  '本地未找到匹配，可以查找城市或在地图上选点。',
                )
              : online
                ? label(
                    'No matches. Add a city or try a street address.',
                    '未找到匹配。请加上城市名或换成街道地址。',
                  )
                : label(
                    'No local match. Try Search online with a city name.',
                    '本地未找到匹配。可加上城市名，再点「在线搜索」。',
                  )}
          </p>
        ))}
    </div>
  );
}
