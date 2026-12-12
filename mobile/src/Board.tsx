import {useContext, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, View, useWindowDimensions} from 'react-native';
import {photoCopy, type Client, type Filter, type Note, type Page} from './api';
import {Action, Field, Heading, Icon, LanguageContext, Problem, color, s, useText} from './ui';

export function PhotoView({client, note, detail = false}: {client: Client; note: Note; detail?: boolean}) {
  const t = useText();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Scope image cache keys to this mount. The authenticated bridge also returns no-store.
  const [key] = useState(() => Date.now().toString(36));
  if (failed) return <Action icon="photo" tone="subtle" label={t('Retry photo', '重新加载图片')}
    onPress={() => { setFailed(false); setAttempt(v => v + 1); }}/>;
  return <Image source={{uri: client.original(note.id) + '?view=' + key + '-' + attempt, cache: 'reload'}}
    resizeMethod="resize" resizeMode={detail ? 'contain' : 'cover'} onError={() => setFailed(true)}
    accessibilityLabel={note.title} style={[styles.image, detail && {height: 300}]}/>;
}

function Tile({client, item, open, changed, problem}: {
  client: Client; item: Note; open: (id: number) => void;
  changed: (note: Note) => void; problem: (error: unknown) => void;
}) {
  const t = useText();
  const lang = useContext(LanguageContext);
  const [saving, setSaving] = useState(false);
  const {title} = photoCopy(item, lang);
  async function toggle() {
    setSaving(true);
    try {
      await client.favorite(item.id, !item.favorite);
      changed({...item, favorite: !item.favorite});
    } catch (e) { problem(e); }
    finally { setSaving(false); }
  }
  const date = new Date(item.createdAt).toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US',
    {month: 'short', day: 'numeric', year: 'numeric'});
  const tint = ['#fff0ac','#ffe1d2','#e5ecfe','#eee5fe'][item.id % 4];
  return <View style={[styles.tile, {backgroundColor: item.hasImage ? '#fff' : tint}]}>
    <Pressable accessibilityRole="button" style={({pressed}) => [s.fill, {opacity: pressed ? 0.6 : 1}]}
      onPress={() => open(item.id)}>
      {item.hasImage && <>
        <PhotoView client={client} note={item}/>
        <View style={s.tape}/>
      </>}
      <View style={{paddingHorizontal: 6, paddingTop: item.hasImage ? 9 : 13, gap: 8}}>
        <Text numberOfLines={2} style={styles.cardTitle}>{title}</Text>
        {item.analysisStatus === 'pending' && <Text style={s.small}>{t('Reading photo…', '正在识图…')}</Text>}
        {!item.hasImage && <Text style={[s.body, {fontSize: 15, lineHeight: 22}]}
          numberOfLines={5}>{item.content.slice(0, 300)}</Text>}
      </View>
    </Pressable>
    <View style={[s.row, {paddingLeft: 6, gap: 0}]}>
      <Text style={[s.small, s.fill, {fontSize: 12}]}>{date}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{selected: item.favorite, disabled: saving}}
        accessibilityLabel={t('Favorite ', '收藏 ') + title} disabled={saving} onPress={toggle} style={s.icon}>
        <Icon name="heart" size={19} filled={item.favorite} ink={item.favorite ? '#bc4138' : color.muted}/>
      </Pressable>
    </View>
  </View>;
}

type Props = { client: Client; revision: number; open: (id: number) => void };
export function Board({client, revision, open}: Props) {
  const t = useText();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState<Page>({notes: [], more: false});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [reload, setReload] = useState(0);
  const request = useRef<AbortController | undefined>(undefined);
  const {width, fontScale} = useWindowDimensions();
  const columns = width / fontScale >= 350 ? 2 : 1;
  const filters: [Filter,string][] = [
    ['all', t('All','全部')], ['favorites', t('Favorites','收藏')], ['photos', t('Photos','照片')],
    ['text', t('Text','文字')], ['voice', t('Voice','语音')],
  ];
  async function load(before?: number) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const next = await client.browse(query, filter, before, controller.signal);
      if (!controller.signal.aborted) {
        setPage(old => before ? {notes: [...old.notes, ...next.notes], more: next.more} : next);
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    setPage({notes: [], more: false});
    setBusy(true);
    const timer = setTimeout(() => load(), query ? 240 : 0);
    return () => { clearTimeout(timer); request.current?.abort(); };
  }, [query, filter, revision, reload]);

  function changed(note: Note) {
    setPage(old => ({
      ...old,
      notes: old.notes.map(row => row.id === note.id ? {...row, favorite: note.favorite} : row)
        .filter(row => filter !== 'favorites' || row.favorite),
    }));
  }
  // Refresh pending items without resetting the scroll position or loaded pages.
  useEffect(() => {
    const pending = page.notes.filter(note => note.analysisStatus === 'pending');
    if (!pending.length) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const results = await Promise.allSettled(pending.slice(0, 4).map(note => client.note(note.id)));
      if (cancelled) return;
      const updated = new Map(results.flatMap(r => r.status === 'fulfilled' ? [[r.value.id, r.value] as const] : []));
      setPage(old => ({...old, notes: old.notes.map(n => updated.get(n.id) ?? n)}));
    }, 5000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [page.notes]);

  return <FlatList key={columns} numColumns={columns} data={page.notes} keyExtractor={n => String(n.id)}
    windowSize={4} initialNumToRender={6} maxToRenderPerBatch={6} keyboardShouldPersistTaps="handled"
    keyboardDismissMode="on-drag" contentContainerStyle={{paddingHorizontal: 12, paddingBottom: 18}}
    refreshing={busy && !page.more} onRefresh={() => setReload(n => n + 1)}
    ListHeaderComponent={<View style={{gap: 14, margin: 6, marginBottom: 20}}>
      <Heading>{t('My board', '灵感板')}</Heading>
      <View style={[s.row, styles.search]}>
        <Icon name="search" ink={color.muted} size={19}/>
        <Field style={[s.fill, s.blank, {minHeight: 42}]} value={query} onChangeText={setQuery}
          placeholder={t('Search your notes', '搜索笔记')} returnKeyType="search" maxLength={200} clearButtonMode="while-editing"/>
      </View>
      <View style={[s.row, s.wrap, {gap: 3}]}>
        {filters.map(([key, label]) => <Pressable key={key} onPress={() => setFilter(key)}
          accessibilityRole="button" accessibilityState={{selected: key === filter}}
          style={[styles.filter, {backgroundColor: key === filter ? color.sun : color.cloud}]}>
          <Text style={s.label}>{label}</Text>
        </Pressable>)}
      </View>
      <Problem error={error}/>
      {!!error && <Action label={t('Try again','重试')} tone="subtle" onPress={() => setReload(n => n + 1)}/>}
    </View>}
    ListEmptyComponent={!error && !busy ? <View style={[s.stack, s.center, {padding: 30}]}>
      <Text style={s.title}>{query || filter !== 'all' ? t('No matches', '暂无匹配结果') : t('A fresh page', '从第一条笔记开始')}</Text>
      <Text style={s.small}>{query || filter !== 'all' ? t('Try another search or filter.', '换个词或筛选条件试试。')
        : t('Tap + to save a thought or photo.', '点击 + 保存想法或照片。')}</Text>
    </View> : undefined}
    ListFooterComponent={page.more ? <Action tone="subtle" label={t('Load more', '加载更多')}
      busy={busy} onPress={() => load(page.notes.at(-1)?.id)}/> : busy ? <ActivityIndicator/> : undefined}
    renderItem={({item, index}) => <View style={{flex: columns === 2 && index === page.notes.length - 1 && index % 2 === 0 ? .5 : 1}}>
      <Tile client={client} item={item} open={open} changed={changed} problem={setError}/>
    </View>}/>;
}

const styles = StyleSheet.create({
  image: {width: '100%', borderRadius: 12, height: 135, backgroundColor: color.cloud},
  search: {paddingHorizontal: 12, backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: color.line},
  filter: {flexGrow: 1, minHeight: 38, paddingHorizontal: 8, borderRadius: 24, alignItems: 'center', justifyContent: 'center'},
  tile: {flex: 1, marginHorizontal: 6, padding: 7, paddingBottom: 1, borderRadius: 16,
    minHeight: 170, marginBottom: 19, borderWidth: 1, borderColor: '#1d1d1b10'},
  cardTitle: {color: color.ink, fontSize: 18, letterSpacing: -0.3, fontWeight: '700'},
});
