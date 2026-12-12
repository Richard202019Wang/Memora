import {useState} from 'react';
import {PermissionsAndroid, Platform, Text, View} from 'react-native';
import {ApiError, Client, type Session} from './api';
import {Action, Field, Heading, Icon, Logo, Problem, Scroll, color, s, useText} from './ui';

type Step = 'connect' | 'pair' | 'login' | 'register' | 'reset';
type Props = {
  address: string; expired: boolean;
  switchLanguage: () => void; connected: (client: Client, username: string) => void;
};

export function Connect({address, expired, switchLanguage, connected}: Props) {
  const t = useText();
  const [host, setHost] = useState(address);
  const [client, setClient] = useState<Client>();
  const [step, setStep] = useState<Step>('connect');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [message, setMessage] = useState('');
  const connecting = step === 'connect' || step === 'pair';
  const creating = step === 'register' || step === 'reset';
  const titles = {
    connect: t('Your notebook', '你的笔记本'), pair: t('Pair this phone', '配对手机'),
    login: t('Welcome back', '欢迎回来'), register: t('Create account', '创建账户'),
    reset: t('Reset password', '重设密码'),
  };
  function navigate(to: Step) {
    setStep(to);
    setPassword('');
    setCode('');
    setMessage('');
    setError(undefined);
  }
  function ready(api: Client, session: Session) {
    if (session.username) connected(api, session.username);
    else navigate('login');
  }
  async function submit(sendCode = false) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setMessage('');
    try {
      if (step === 'connect') {
        const api = new Client(host);
        if (Platform.OS === "android" && Platform.Version >= 37) {
          const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_LOCAL_NETWORK);
          if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
            setError(t("Allow local network access in Android Settings.", "请在安卓设置中允许本地网络权限。"));
            return;
          }
        }
        setClient(api);
        try { ready(api, await api.session()); }
        catch (e) {
          if (e instanceof ApiError && e.status === 401) navigate('pair');
          else throw e;
        }
      } else if (client) {
        if (step === 'pair') ready(client, await client.pair(code));
        else if (step === 'login') connected(client, await client.login(name, password));
        else if (sendCode) {
          await client.sendCode(email.trim(), step === 'reset');
          setMessage(t('Check your email for a six-digit code.', '请查看邮件中的六位验证码。'));
        } else {
          await client.register(email.trim(), password, code, step === 'register' ? name.trim() : undefined);
          setName(email.trim());
          navigate('login');
          setMessage(t('You can sign in now.', '现在可以登录了。'));
        }
      }
    } catch (e) { setError(e); }
    finally { setBusy(false); }
  }
  const disabled = step === 'connect' ? !host.trim() : step === 'pair' ? code.length !== 12
    : step === 'login' ? !name.trim() || !password
    : !email.trim() || password.length < 15 || code.length !== 6 || (step === 'register' && !name.trim());

  return <>
    <View style={[s.row, s.between, {paddingHorizontal: 18, paddingVertical: 9}]}>
      <Logo/>
      <Action label={t('简体中文', 'English')} tone="plain" onPress={switchLanguage}/>
    </View>
    <Scroll style={{justifyContent: 'center'}}>
      <View style={[s.card, {paddingTop: 26, paddingBottom: 20, maxWidth: 460, width: '100%', alignSelf: 'center'}]}>
        <View style={s.tape}/>
        <Heading>{titles[step]}</Heading>
        {step === 'connect' && <>
          {expired && <Text style={s.small}>{t('Session expired. Connect again.', '登录已过期，请重新连接。')}</Text>}
          <Text style={s.body}>{t('Open Connect Phone on your Mac and enter its Wi-Fi address below.',
            '在 Mac 上打开 Connect Phone，输入上面显示的 Wi-Fi 地址。')}</Text>
          <Field label={t('Memora URL on your Mac', 'Mac 的局域网地址')} placeholder="https://192.168.1.20:8443"
            value={host} onChangeText={setHost} keyboardType="url" autoCapitalize="none" autoCorrect={false}/>
          <View style={s.row}><Icon name="lock" size={17} ink={color.muted}/>
            <Text style={[s.small, s.fill]}>{t('Use the same private Wi-Fi and verify the certificate from your Mac.',
              '连接到同一个私人 Wi-Fi，并核对来自 Mac 的证书。')}</Text></View>
        </>}
        {client && step !== 'connect' && <Text style={s.small}>{client.origin}</Text>}
        {step === 'pair' && <Field label={t('12-digit code on your Mac', 'Mac 上的 12 位配对码')}
          secureTextEntry autoComplete="off" maxLength={12} keyboardType="number-pad" value={code}
          onChangeText={value => setCode(value.replace(/\D/g,''))}/>}
        {!connecting && step !== 'reset' && <Field label={step === 'login' ? t('Username or email', '用户名或邮箱')
          : t('Username', '用户名')} autoCapitalize="none" autoCorrect={false}
          autoComplete="username" value={name} onChangeText={setName}/>}
        {creating && <>
          <Field label={t('Email', '邮箱')} keyboardType="email-address" autoComplete="email" value={email}
            autoCapitalize="none" autoCorrect={false} onChangeText={setEmail}/>
          <Action label={t('Send code', '发送验证码')} tone="subtle" disabled={busy || !email.trim()}
            onPress={() => submit(true)}/>
          <Field label={t('Verification code', '验证码')} value={code} keyboardType="number-pad"
            maxLength={6} autoComplete="one-time-code" onChangeText={setCode}/>
        </>}
        {!connecting && <Field label={creating ? t('Password (15+ characters)', '密码（至少 15 个字符）') : t('Password', '密码')}
          autoComplete={creating ? 'new-password' : 'current-password'} maxLength={128}
          secureTextEntry value={password} onChangeText={setPassword} autoCapitalize="none"/>}
        {!!message && <Text style={s.small}>{message}</Text>}
        <Problem error={error}/>
        <Action label={step === 'connect' ? t('Connect', '连接') : step === 'login' ? t('Sign in', '登录') : titles[step]}
          disabled={disabled} busy={busy} onPress={() => submit()}/>
        {step === 'login' && <>
          <View style={[s.row, s.wrap, s.between]}>
            <Action label={t('Forgot password?', '忘记密码？')} tone="plain" disabled={busy} onPress={() => navigate('reset')}/>
            <Action label={t('Create account', '创建账户')} tone="subtle" disabled={busy} onPress={() => navigate('register')}/>
          </View>
          <Text style={s.small}>{t('Use Google on the web? Set a Memora password on your Mac first.',
            '用 Google 登录过？请先在 Mac 的个人主页设置 Memora 密码。')}</Text>
        </>}
        {step !== 'connect' && <Action label={creating ? t('Back to login', '返回登录') : t('Change connection', '更换连接')}
          disabled={busy} tone="plain" onPress={() => navigate(creating ? 'login' : 'connect')}/>}
      </View>
    </Scroll>
  </>;
}
