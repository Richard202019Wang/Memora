import {useEffect, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import type {AnswerLanguage, Client, Profile, Usage} from './api';
import {Board} from './Board';
import {Entry} from './Entry';
import {Ask, LanguageChoice} from './Ask';
import {Action, Heading, Icon, Logo, Problem, Scroll, color, s, useText} from './ui';

type Props = {client: Client; username: string; switchLanguage: () => void; signedOut: () => void};
type Preferences = {preference: AnswerLanguage; changed: (value: AnswerLanguage) => void};

function Account({client, username, preference, changed, signedOut}: Omit<Props, 'switchLanguage'> & Preferences) {
  const t = useText();
  const [profile, setProfile] = useState<Profile>();
  const [usage, setUsage] = useState<Usage>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    client.profile().then(setProfile).catch(setError);
    client.usage().then(setUsage).catch(setError);
  }, [client]);
  async function save(next?: AnswerLanguage) {
    setBusy(true);
    setError(undefined);
    try {
      if (next) {
        await client.prefer(next);
        changed(next);
      } else {
        await client.logout();
        signedOut();
      }
    } catch (e) { setError(e); }
    finally { setBusy(false); }
  }
  return <Scroll>
    <Heading>{t('My profile', '个人主页')}</Heading>
    <View style={s.card}>
      <View style={s.tape}/>
      <Text style={s.title}>{profile?.displayName || username}</Text>
      <Text style={s.small}>@{username}</Text>
      {!!profile?.bio && <Text style={s.body}>{profile.bio}</Text>}
      {profile && <Text style={s.body}>{profile.email}</Text>}
      <View style={s.rule}/>
      {profile && <Text style={s.body}>{t('Saved notes', '已保存笔记')} · {profile.noteCount}</Text>}
      {usage && <Text style={s.body}>{t('Photo storage', '图片存储')} · {(usage.usedBytes / 1048576).toFixed(1)}
        {usage.quotaBytes ? ' / ' + (usage.quotaBytes / 1048576).toFixed(0) : ''} MiB</Text>}
      <View style={s.rule}/>
      <Text style={s.label}>{t('Default answer language', '默认回答语言')}</Text>
      <LanguageChoice choice={preference} change={save} disabled={busy}/>
      <View style={s.rule}/>
      <Text style={s.small}>{client.origin}</Text>
      <Problem error={error}/>
      <Action label={t('Sign out', '退出登录')} tone="subtle" onPress={() => save()} disabled={busy}/>
    </View>
  </Scroll>;
}

export function Notebook({client, username, switchLanguage, signedOut}: Props) {
  const t = useText();
  const [tab, setTab] = useState<'board' | 'ask' | 'profile'>('board');
  const [entry, setEntry] = useState<number | 'new'>();
  const [revision, setRevision] = useState(0);
  const [preference, setPreference] = useState<AnswerLanguage>('auto');
  useEffect(() => {
    client.preference().then(p => setPreference(p.answerLanguage)).catch(() => {});
  }, [client]);
  return <>
    <View style={entry ? styles.hidden : s.fill}>
      <View style={[s.row, s.between, styles.header]}>
        <Logo/>
        <View style={[s.row, {gap: 4}]}>
          <Action label={t('简体中文', 'English')} tone="plain" onPress={switchLanguage}/>
          <Pressable accessibilityRole="button" accessibilityLabel={t('My profile', '个人主页')}
            style={[s.icon, {backgroundColor: tab === 'profile' ? color.sun : '#ffe1cc'}]} onPress={() => setTab('profile')}>
            <Text style={s.label}>{username[0]?.toUpperCase()}</Text>
          </Pressable>
        </View>
      </View>
      <View style={tab === 'board' ? s.fill : styles.hidden}>
        <Board client={client} revision={revision} open={setEntry}/>
      </View>
      <View style={tab === 'ask' ? s.fill : styles.hidden}>
        <Ask client={client} preference={preference} open={setEntry}/>
      </View>
      {tab === 'profile' && <Account client={client} username={username} signedOut={signedOut}
        preference={preference} changed={setPreference}/>}
      <View style={[s.row, styles.nav]}>
        <Pressable accessibilityRole="tab" accessibilityState={{selected: tab === 'board'}}
          style={[s.fill, s.center, styles.tab]} onPress={() => setTab('board')}>
          <Icon name="grid" ink={tab === 'board' ? color.ink : color.muted}/>
          <Text style={tab === 'board' ? s.label : s.small}>{t('Board', '灵感板')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('New note', '新建笔记')}
          style={[s.center, styles.plus]} onPress={() => setEntry('new')}>
          <Icon name="add" size={28} ink="#fff"/>
        </Pressable>
        <Pressable accessibilityRole="tab" accessibilityState={{selected: tab === 'ask'}}
          style={[s.fill, s.center, styles.tab]} onPress={() => setTab('ask')}>
          <Icon name="ask" ink={tab === 'ask' ? color.ink : color.muted}/>
          <Text style={tab === 'ask' ? s.label : s.small}>{t('Ask', '问笔记')}</Text>
        </Pressable>
      </View>
    </View>
    {entry && <Entry client={client} id={entry} close={changed => {
      if (changed) {
        setRevision(n => n + 1);
        if (entry === 'new') setTab('board');
      }
      setEntry(undefined);
    }}/>}
  </>;
}

const styles = StyleSheet.create({
  header: {paddingHorizontal: 18, paddingVertical: 9},
  nav: {paddingVertical: 8, borderTopWidth: 1, borderTopColor: color.line, backgroundColor: '#fff'},
  hidden: {display: 'none'},
  plus: {width: 54, height: 54, borderRadius: 27, backgroundColor: color.ink},
  tab: {gap: 4, minHeight: 50},
});
