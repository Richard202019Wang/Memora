import {useEffect, useState} from 'react';
import {KeyboardAvoidingView, Platform, StyleSheet, View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {Client, type Language} from './src/api';
import {LanguageContext, s} from './src/ui';
import {Connect} from './src/Connect';
import {Notebook} from './src/Notebook';

type Account = {client: Client; username: string};

export default function App() {
  const [language, setLanguage] = useState<Language>('en');
  const [address, setAddress] = useState<string>();
  const [account, setAccount] = useState<Account>();
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    AsyncStorage.multiGet(['language', 'address']).then(entries => {
      setLanguage(entries[0]?.[1] === 'zh' ? 'zh' : 'en');
      setAddress(entries[1]?.[1] || '');
    }).catch(() => setAddress(''));
  }, []);

  function switchLanguage() {
    const next = language === 'en' ? 'zh' : 'en';
    setLanguage(next);
    AsyncStorage.setItem('language', next).catch(() => {});
  }
  function end(client: Client, expired: boolean) {
    client.onExpired = undefined;
    setExpired(expired);
    setAccount(current => current?.client === client ? undefined : current);
  }
  function start(client: Client, username: string) {
    client.onExpired = () => end(client, true);
    setAddress(client.origin);
    setAccount({client, username});
    AsyncStorage.setItem('address', client.origin).catch(() => {});
  }

  return <SafeAreaProvider>
    <LanguageContext.Provider value={language}>
      <StatusBar style="dark"/>
      <SafeAreaView style={s.page}>
        <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.content}>
            {account ? <Notebook {...account} switchLanguage={switchLanguage}
              signedOut={() => end(account.client, false)}/>
            : address !== undefined && <Connect address={address} expired={expired}
              switchLanguage={switchLanguage} connected={start}/>}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LanguageContext.Provider>
  </SafeAreaProvider>;
}
const styles = StyleSheet.create({
  content: {alignSelf: 'center', maxWidth: 760, width: '100%', flex: 1},
});
