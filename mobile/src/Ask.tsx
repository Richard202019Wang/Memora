import {useContext, useEffect, useRef, useState} from 'react';
import {Keyboard, Pressable, Switch, Text, View} from 'react-native';
import {answerLanguage, photoCopy, type AnswerLanguage, type Client, type Language, type Reply} from './api';
import {Action, Field, Heading, Icon, LanguageContext, Problem, Scroll, color, s, useText} from './ui';

export function LanguageChoice({choice, change, disabled}: {
  choice: AnswerLanguage; change: (value: AnswerLanguage) => void; disabled: boolean;
}) {
  const t = useText();
  return <View style={[s.row, s.wrap, {gap: 5}]}>
    {(['auto', 'en', 'zh'] as const).map(key => <Action key={key} disabled={disabled}
      tone={choice === key ? 'sun' : 'subtle'} onPress={() => change(key)}
      label={{auto: t('Auto', '自动'), en: 'English', zh: '中文'}[key]}/>)}
  </View>;
}

type Turn = {full: boolean; question: string; reply: Reply; answerLanguage: Language};
function Answer({turn, open, review, disabled}: {review: () => void; disabled:boolean; turn: Turn; open: (id: number) => void}) {
  const t = useText();
  const language = useContext(LanguageContext);
  const {reply, question} = turn;
  const messages: Record<Reply['status'], string> = {
    answered: '', insufficient: t('No supporting notes found.', '没有找到足够的依据。'),
    indexing: t('Your notes are still being indexed. Please try again.', '笔记仍在建立索引，请稍后重试。'),
    photoPending: t('Your Mac is still reading photos.', 'Mac 仍在识别照片。'),
    needSubject: t('What would you like me to look up?', '你想查找什么？'),
    multipleNames: t('I found more than one match.', '找到了多个匹配结果。'),
  };
  return <View style={s.stack}>
    <View style={s.rule}/>
    <Text style={s.title}>{question}</Text>
    {turn.full && <Text style={s.small}>{t('Full scan', '已逐条检查')}</Text>}
    {!!messages[reply.status] && <Text style={s.body}>{messages[reply.status]}</Text>}
    {reply.correction && <View style={[s.card, {backgroundColor: color.warm}]}>
      <Text style={s.label}>{t('Using your correction', '已使用你的纠正')}</Text>
      <Text style={s.small}>{reply.correction.question}</Text>
      <Text selectable style={s.body}>{reply.correction.answer}</Text>
      {!!reply.correction.reason && <Text style={s.small}>{reply.correction.reason}</Text>}
    </View>}
    {reply.findings.map(({text, source}, index) => {
      const caption = reply.captions?.[source.id];
      const localized = caption && photoCopy(caption, language);
      const title = localized?.title || source.title;
      const quote = caption && source.quote === caption.photoDescription ? localized?.description : source.quote;
      const value = caption && text === caption.title ? photoCopy(caption, turn.answerLanguage).title : text;
      return <View key={source.id + '-' + index} style={{gap: 8}}>
        {value !== reply.correction?.answer && <Text selectable style={s.body}>{value}</Text>}
        <Pressable accessibilityRole="button" onPress={() => open(source.id)} style={s.card}>
          <View style={s.row}>
            <Text style={[s.label,s.fill]}>{title}</Text>
            <Icon name="open" size={17}/>
          </View>
          {!!quote && <Text numberOfLines={3} style={s.small}>{quote}</Text>}
        </Pressable>
      </View>;
    })}
    {!turn.full && <Action label={t("Check for more","可能漏了，再查一次")} disabled={disabled} tone="subtle" onPress={review}/>}
  </View>;
}

type Props = {client: Client; preference: AnswerLanguage; open: (id: number) => void};
export function Ask({client, preference, open}: Props) {
  const t = useText();
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [scan, setScan] = useState(false);
  const [choice, setChoice] = useState<AnswerLanguage>();
  const [error, setError] = useState<unknown>();
  const [status, setStatus] = useState<'asking' | 'indexing'>();
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => active.current?.abort(), []);

  async function ask(original?: Turn) {
    const submitted = original?.question ?? question.trim();
    const full = !!original || scan;
    if (!submitted || active.current) return;
    Keyboard.dismiss();
    const controller = new AbortController();
    active.current = controller;
    setStatus('asking');
    setError(undefined);
    try {
      const language = original?.answerLanguage ?? answerLanguage(submitted, choice ?? preference);
      const end = Date.now() + 60000;
      while (!controller.signal.aborted) {
        const reply = await client.ask(submitted, language, full, controller.signal);
        if (controller.signal.aborted) break;
        if (reply.status !== 'indexing' || Date.now() > end) {
          if (original && reply.status === 'indexing') {setError(new Error(t('Indexing is still in progress.', '索引仍在更新。'))); break;}
          setTurns(old => [{full, question: submitted, reply, answerLanguage: language}, ...old].slice(0, 10));
          if (!original && reply.status !== 'indexing') setQuestion('');
          break;
        }
        setStatus('indexing');
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e);
    } finally {
      active.current = undefined;
      setStatus(undefined);
    }
  }
  return <Scroll>
    <Heading>{t('Ask my notes', '问笔记')}</Heading>
    <View style={s.card}>
      <View style={s.tape}/>
      <Field maxLength={500} multiline textAlignVertical="top" value={question} onChangeText={setQuestion}
        style={[s.blank, s.body, {minHeight: 90}]} editable={!status}
        placeholder={t('What would you like to find?', '想找些什么？')}/>
      <Text style={s.label}>{t('Answer language','回答语言')}</Text>
      <LanguageChoice choice={choice ?? preference} change={setChoice} disabled={!!status}/>
      <View style={[s.row, s.between]}>
        <Text style={[s.small, s.fill]}>{t('Read all notes (slower)', '逐条查阅全部笔记（较慢）')}</Text>
        <Switch accessibilityLabel={t('Read all notes', '逐条查阅')} value={scan} disabled={!!status}
          trackColor={{true: color.sun}} onValueChange={setScan}/>
      </View>
      {status ? <>
        <Text style={s.small}>{status === 'asking' ? t('Checking your notes…','正在查看笔记…') : t('Indexing recent notes…','正在更新索引…')}</Text>
        <Action label={t('Stop', '停止')} onPress={() => active.current?.abort()}/>
      </> : <Action icon="send" label={t('Ask','提问')} disabled={!question.trim()} onPress={() => ask()}/>}
    </View>
    <Problem error={error}/>
    {turns.length > 0 && <Action label={t('Clear answers', '清空回答')} tone="subtle"
      disabled={!!status} onPress={() => setTurns([])} style={{alignSelf: 'flex-end'}}/>}
    {turns.map((turn, index) => <Answer key={index} turn={turn} open={open} review={()=>ask(turn)} disabled={!!status}/>)}
  </Scroll>;
}
