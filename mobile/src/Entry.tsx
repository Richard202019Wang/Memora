import {useContext, useEffect, useState} from 'react';
import {Alert, BackHandler, Image, ScrollView, Text, View} from 'react-native';
import * as Picker from 'expo-image-picker';
import {ImageManipulator, SaveFormat} from 'expo-image-manipulator';
import {photoCopy, type Client, type Note, type Photo} from './api';
import {Action, Field, Heading, LanguageContext, Problem, Scroll, s, useText} from './ui';
import {PhotoView} from './Board';

async function upload(asset: Picker.ImagePickerAsset): Promise<Photo> {
  const large = asset.width * asset.height > 24_000_000 || (asset.fileSize ?? 0) > 10 * 1024 * 1024;
  if (!large && (asset.mimeType === 'image/jpeg' || asset.mimeType === 'image/png')) {
    return {uri: asset.uri, type: asset.mimeType, name: asset.mimeType === 'image/png' ? 'image.png' : 'image.jpg'};
  }
  // The API accepts PNG and JPEG only. Convert HEIC and downsize oversized files on device.
  const context = ImageManipulator.manipulate(asset.uri);
  try {
    if (large && Math.max(asset.width, asset.height) > 3000) {
      context.resize(asset.width >= asset.height ? {width: 3000} : {height: 3000});
    }
    const image = await context.renderAsync();
    try {
      const result = await image.saveAsync({compress: .9, format: SaveFormat.JPEG});
      return {uri: result.uri, type: 'image/jpeg', name: 'image.jpg'};
    } finally { image.release(); }
  } finally { context.release(); }
}

type Props = {client: Client; id: number | 'new'; close: (changed: boolean) => void};
export function Entry({client, id, close}: Props) {
  const t = useText();
  const language = useContext(LanguageContext);
  const [note, setNote] = useState<Note>();
  const [editing, setEditing] = useState(id === 'new');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [photo, setPhoto] = useState<Photo>();
  const dirty = editing && (photo || title !== (note?.title || '') || content !== (note?.content || ''));
  const canSave = photo || (title.trim() && (content.trim() || note?.hasImage));
  const caption = note && photoCopy(note, language);

  function back() {
    if (busy) return;
    function leave() {
      if (editing && note) {
        setEditing(false);
        setPhoto(undefined);
        setError(undefined);
      } else close(false);
    }
    if (dirty) Alert.alert(t('Discard your changes?', '放弃修改？'), undefined, [
      {text: t('Keep writing', '继续编辑'), style: 'cancel'},
      {text: t('Discard', '放弃'), style: 'destructive', onPress: leave},
    ]);
    else leave();
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {back(); return true;});
    return () => subscription.remove();
  });

  useEffect(() => {
    if (id === 'new' || editing) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load(noteId: number) {
      try {
        const result = await client.note(noteId);
        if (!active) return;
        setNote(result);
        if (result.analysisStatus === 'pending') timer = setTimeout(() => load(noteId), 5000);
      } catch (e) { if (active) setError(e); }
    }
    load(id);
    return () => { active = false; clearTimeout(timer); };
  }, [client, id, editing]);

  async function perform(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try { await work(); }
    catch (e) { setError(e); }
    finally { setBusy(false); }
  }

  async function pick(camera: boolean) {
    if (camera && !(await Picker.requestCameraPermissionsAsync()).granted) {
      setError(t('Allow camera access in Settings or choose a photo.', '请在系统设置中允许相机权限，或从相册选择。'));
      return;
    }
    const options: Picker.ImagePickerOptions = {mediaTypes: ['images'], quality: 1, allowsEditing: false};
    try {
      const result = await (camera ? Picker.launchCameraAsync(options) : Picker.launchImageLibraryAsync(options));
      if (!result.canceled && result.assets[0]) setPhoto(await upload(result.assets[0]));
    } catch { setError(t('Try another photo.', '请选择另一张图片。')); }
  }

  function remove(target: Note) {
    Alert.alert(t('Delete this note?', '删除这条笔记？'), target.title, [
      {text: t('Cancel', '取消'), style: 'cancel'},
      {text: t('Delete', '删除'), style: 'destructive', onPress: () => perform(async () => {
        await client.remove(target.id);
        close(true);
      })},
    ]);
  }

  return <Scroll>
    <View style={[s.row, s.between]}>
      <Heading>{editing ? (note ? t('Edit note', '编辑笔记') : t('New note', '新建笔记')) : t('Note', '笔记')}</Heading>
      <Action icon="close" tone="subtle" disabled={busy} label={editing ? t('Cancel', '取消') : t('Close','关闭')} onPress={back}/>
    </View>
    {editing ? <>
      <View style={s.card}>
        <View style={s.tape}/>
        <Field placeholder={t('Note title', '笔记标题')} style={[s.blank, s.title]} maxLength={120}
          value={title} onChangeText={setTitle} editable={!busy}/>
        <View style={s.rule}/>
        <Field placeholder={t('What do you want to remember?', '想记下什么？')} value={content}
          onChangeText={setContent} editable={!busy} multiline textAlignVertical="top"
          style={[s.blank, s.body, {minHeight: 150}]} maxLength={10000}/>
        {!!photo && <>
          <Image source={{uri: photo.uri}} resizeMode="contain" style={{width: '100%', height: 200}}/>
          <Action tone="plain" label={t('Discard selected photo','移除所选照片')} disabled={busy} onPress={() => setPhoto(undefined)}/>
        </>}
        {!photo && note?.hasImage && <PhotoView client={client} note={note} detail/>}
        <View style={[s.row, s.wrap]}>
          <Action icon="photo" tone="sun" label={t('Photos', '相册')} disabled={busy} onPress={() => perform(() => pick(false))}/>
          <Action icon="camera" tone="subtle" label={t('Camera', '相机')} disabled={busy} onPress={() => perform(() => pick(true))}/>
        </View>
        <Text style={s.small}>{note?.hasImage
          ? t('A new photo replaces this attachment when you save.', '保存时，新照片会替换原图。')
          : t('A photo can stand alone. Your Mac can title it for you.', '可以只上传图片，让 Mac 自动生成标题。')}</Text>
      </View>
      <Problem error={error}/>
      <Action label={t('Save note', '保存笔记')} disabled={!canSave} busy={busy} onPress={() => perform(async () => {
        await client.save(title.trim(), content, language, note?.id, photo);
        close(true);
      })}/>
    </> : <>
      <Problem error={error}/>
      {!note && !error && <Text style={s.small}>{t('Opening…', '正在打开…')}</Text>}
      {note && <View style={s.card}>
        <View style={s.tape}/>
        <Text selectable style={s.title}>{caption?.title}</Text>
        {note.hasImage && <ScrollView maximumZoomScale={4} minimumZoomScale={1}>
          <PhotoView client={client} note={note} detail/>
        </ScrollView>}
        {note.analysisStatus === 'pending' && <Text style={s.small}>{t('Saved. Your Mac is reading the photo.', '已保存，Mac 正在识图。')}</Text>}
        {note.analysisStatus === 'failed' && <Action tone="subtle" busy={busy} label={t('Retry photo analysis','重新识图')}
          onPress={() => perform(async () => {await client.retry(note.id); close(true);})}/>}
        {!!note.content && <Text style={s.body} selectable>{note.content}</Text>}
        {!!caption?.description && <Text style={s.small} selectable>{caption.description}</Text>}
        {!!note.recognizedText && <>
          <Text style={s.label}>{t('Recognized text','识别文字')}</Text>
          <Text style={s.body} selectable>{note.recognizedText}</Text>
        </>}
        <View style={s.rule}/>
        <View style={[s.row, s.between]}>
          <Action tone="delete" label={t('Delete', '删除')} disabled={busy} onPress={() => remove(note)}/>
          <Action label={t('Edit note', '编辑笔记')} disabled={busy} onPress={() => {
            setTitle(note.title); setContent(note.content); setEditing(true);
          }}/>
        </View>
      </View>}
    </>}
  </Scroll>;
}
