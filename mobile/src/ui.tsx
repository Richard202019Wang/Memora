import {createContext, useContext} from 'react';
import type {PropsWithChildren} from 'react';
import {
  ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type TextInputProps, type ViewStyle,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import {ApiError, type Language} from './api';

export const LanguageContext = createContext<Language>('en');
export type Translate = (en: string, zh: string) => string;
export function useText(): Translate {
  const language = useContext(LanguageContext);
  return language === 'zh' ? (_, zh) => zh : en => en;
}

export const color = {
  ink: '#1d1d1b', paper: '#faf9f6', muted: '#696661', sun: '#ffdb44', line: '#e6e3dc',
  cloud: '#f1efe9', warm: '#fff0af', danger: '#a73027',
};

export const s = StyleSheet.create({
  fill: {flex: 1},
  page: {flex: 1, backgroundColor: color.paper},
  row: {flexDirection: 'row', alignItems: 'center', gap: 10},
  wrap: {flexWrap: 'wrap'},
  between: {justifyContent: 'space-between'},
  stack: {gap: 15},
  scroll: {flexGrow: 1, padding: 18, gap: 20, paddingBottom: 36},
  center: {alignItems: 'center', justifyContent: 'center'},
  heading: {fontSize: 31, letterSpacing: -1.2, fontWeight: '800', color: color.ink},
  title: {fontSize: 21, fontWeight: '700', letterSpacing: -0.4, color: color.ink},
  body: {fontSize: 16, lineHeight: 24, color: color.ink},
  small: {fontSize: 14, color: color.muted, lineHeight: 20},
  label: {color: color.ink, fontWeight: '600', fontSize: 14},
  card: {
    borderColor: color.line, borderWidth: 1, borderRadius: 20, padding: 18,
    gap: 14, backgroundColor: '#fff',
  },
  tape: {height: 17, width: 64, position: 'absolute', alignSelf: 'center', top: -9,
    backgroundColor: '#ffdb44b8', transform: [{rotate: '-5deg'}]},
  input: {backgroundColor: '#fff', borderWidth: 1, borderColor: color.line, paddingHorizontal: 14,
    paddingVertical: 12, minHeight: 48, fontSize: 16, color: color.ink, borderRadius: 14},
  blank: {borderWidth: 0, paddingHorizontal: 0, paddingVertical: 5},
  button: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44,
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: 24, gap: 7},
  icon: {width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center'},
  rule: {height: 1, backgroundColor: color.line},
  issue: {backgroundColor: '#ffebdf', color: color.danger, lineHeight: 20, borderRadius: 12, padding: 11},
});

const icons = {
  grid: 'grid', add: 'plus', ask: 'message-square', search: 'search', close: 'x',
  heart: 'heart', photo: 'image', camera: 'camera', send: 'arrow-up', open: 'arrow-up-right', lock: 'lock',
} as const;
type IconName = keyof typeof icons;
export function Icon({name, size = 21, ink = color.ink, filled = false}:
  {name: IconName; size?: number; ink?: string; filled?: boolean}) {
  if (name === 'heart' && filled) return <Text accessible={false} style={{color: ink, fontSize: size + 4}}>♥</Text>;
  return <Feather accessible={false} name={icons[name]} color={ink} size={size}/>;
}

export function Logo() {
  return <View style={[s.row, {gap: 7}]}>
    <Image source={require('../assets/icon.png')} style={{height: 31, width: 31, borderRadius: 9}}/>
    <Text style={[s.title, {fontWeight: '900', letterSpacing: -1}]}>Memora</Text>
  </View>;
}

export function Heading({children}: PropsWithChildren) {
  return <View style={{alignSelf: 'flex-start'}}>
    <Text accessibilityRole="header" style={s.heading}>{children}</Text>
    <View style={{alignSelf: 'flex-end', width: 84, height: 8}}>
      <View style={{backgroundColor: '#fa9339', height: 3, borderRadius: 3, transform: [{rotate: '-3deg'}]}}/>
      <View style={{backgroundColor: '#fa9339', marginLeft: 18, width: 46, height: 2, borderRadius: 3,
        transform: [{rotate: '-6deg'}]}}/>
    </View>
  </View>;
}

export function Scroll({children, style}: PropsWithChildren<{style?: ViewStyle}>) {
  return <ScrollView contentContainerStyle={[s.scroll, style]} keyboardShouldPersistTaps="handled"
    keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>{children}</ScrollView>;
}

export function Field({label, style, ...props}: TextInputProps & {label?: string}) {
  const input = <TextInput placeholderTextColor="#77746e" selectionColor="#c98000"
    accessibilityLabel={label || props.placeholder} {...props} style={[s.input, style]}/>;
  return label ? <View style={{gap: 7}}><Text style={s.label}>{label}</Text>{input}</View> : input;
}

type Control = {label: string; onPress: () => void; disabled?: boolean; busy?: boolean};
export function Action({label, onPress, disabled, busy, icon, tone = 'ink', style}:
  Control & {icon?: IconName; tone?: 'ink' | 'sun' | 'subtle' | 'plain' | 'delete'; style?: ViewStyle}) {
  const ink = tone === 'ink' ? '#fff' : tone === 'delete' ? color.danger : color.ink;
  const backgroundColor = tone === 'ink' || tone === 'sun' ? color[tone] : tone === 'subtle' ? color.cloud : 'transparent';
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled || busy}
    accessibilityState={{disabled: disabled || busy, busy}} onPress={onPress}
    style={({pressed}) => [s.button, {backgroundColor, opacity: disabled || pressed ? 0.55 : 1}, style]}>
    {busy ? <ActivityIndicator color={ink}/> : icon && <Icon name={icon} size={18} ink={ink}/>}
    <Text style={{fontSize: 15, fontWeight: '700', color: ink, flexShrink: 1}}>{label}</Text>
  </Pressable>;
}

export function Problem({error}: {error: unknown}) {
  const t = useText();
  if (!error) return null;
  const messages: Record<number,string> = {
    [-1]: t('Use the private Wi-Fi address on your Mac.', '请使用 Mac 上显示的局域网地址。'),
    [-2]: t('Enter the 12-digit code from your Mac.', '请输入 Mac 上的 12 位配对码。'),
    400: t('Check the details and try again.', '请检查输入内容后再试。'),
    401: t('Check your login and device pairing.', '请检查登录信息或设备配对。'),
    403: t('Check the code on your Mac and try again.', '请核对 Mac 上的配对码后再试。'),
    404: t('This note is no longer available.', '这条笔记已不可用。'),
    409: t('This name or email is already in use.', '用户名或邮箱已被使用。'),
    413: t('Try a smaller photo.', '请选择一张较小的照片。'),
    422: t('Check the verification code or file and try again.', '请检查验证码或文件后再试。'),
    429: t('Please wait before trying again.', '请稍等后再试。'),
    503: t('The service is unavailable. Check your Mac.', '服务暂不可用，请检查 Mac。'),
    507: t('Photo storage is full.', '图片存储已满。'),
  };
  const message = typeof error === 'string' ? error : error instanceof ApiError
    ? messages[error.status] || t('Memora could not complete that request.', '暂时无法完成请求。')
    : t('Check Wi-Fi, the Mac and the trusted certificate.', '请检查 Wi-Fi、Mac 连接和已信任的证书。');
  return <Text accessibilityRole="alert" style={s.issue}>{message}</Text>;
}
