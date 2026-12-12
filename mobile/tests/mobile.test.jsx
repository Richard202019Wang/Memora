import React from 'react';
import {render, screen, fireEvent, waitFor} from '@testing-library/react-native';
import App from '../App';
import {bridgeAddress, photoCopy, answerLanguage, Client} from '../src/api';
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: ({children}) => children, SafeAreaView: require("react-native").View,
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  multiGet: jest.fn(async () => []),
  setItem: jest.fn(async () => {}),
}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({}));

test('only accepts HTTPS private IPv4 addresses on the Memora bridge ports', () => {
  expect(bridgeAddress('192.168.1.12')).toBe('https://192.168.1.12:8443');
  expect(bridgeAddress('https://10.1.2.3:18443/')).toBe('https://10.1.2.3:18443');
  for (const input of ['http://10.1.2.3:8443', '172.32.0.1', '10.1.2.3:8080', '10.1.2.03',
    '192.168.0.1/login', '10.1.2.3@evil.example', '10.2.3.400', 'localhost', '127.0.0.1']) {
    expect(() => bridgeAddress(input)).toThrow();
  }
});

test('question language is independent from alternate captions', () => {
  expect(answerLanguage('When is my appointment?', 'auto')).toBe('en');
  expect(answerLanguage('我约了几点？', 'auto')).toBe('zh');
  expect(answerLanguage('我约了几点？', 'en')).toBe('en');
  const note = {title: 'Sunset', alternateTitle: '日落', alternateLanguage: 'zh'};
  expect(photoCopy(note, 'en').title).toBe('Sunset');
  expect(photoCopy(note, 'zh').title).toBe('日落');
});

test('a timed-out session cannot send another write with a stale CSRF token', async () => {
  const client = new Client('172.16.2.3');
  const fetch = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(reply({csrfToken:'start'}))
    .mockResolvedValueOnce(reply(null, 403));
  client.onExpired = jest.fn();
  await client.session();
  await expect(client.remove(123)).rejects.toHaveProperty('status',403);
  expect(client.onExpired).toHaveBeenCalledTimes(1);
  await expect(client.remove(123)).rejects.toHaveProperty('status',401);
  expect(fetch).toHaveBeenCalledTimes(2);
  fetch.mockRestore();
});

const reply = (json, status = 200) => ({
  ok: status >= 200 && status < 300, status, text: async () => json ? JSON.stringify(json) : '',
});

test('pair, login, capture, ask, open a cited source and sign out', async () => {
  const note = {id: 42, title: 'Drawing class', content: 'Studio 206', createdAt: '2026-03-27T12:00:00Z'};
  const origin = 'https://10.0.0.2:8443';
  let paired = false, signedIn = false, saved = false;
  const fetch = jest.spyOn(global, 'fetch').mockImplementation(async (uri, init) => {
    if (init.credentials !== 'include' || init.headers.Origin !== origin) return reply(null, 401);
    const path = uri.slice(origin.length).replace('/api/v1','');
    if (path === '/pair' && init.body === 'code=000000000000') {
      paired = true;
      return reply(null, 204);
    }
    if (!paired) return reply(null,401);
    const token = signedIn ? 'signed-in' : 'anonymous';
    if (init.method !== 'GET' && init.headers['X-CSRF-TOKEN'] !== token) return reply(null,403);
    if (path === '/session') return reply({username:signedIn?'test':null, csrfToken:token});
    if (path === '/login' && init.body === 'username=test&password=preview%2Btest') {
      signedIn = true;
      return reply(null,204);
    }
    if (path === '/profile/preferences') return reply({answerLanguage:'auto'});
    if (path.startsWith('/memories/browse')) return reply({notes:saved?[note]:[], more:false});
    if (path === '/memories' && JSON.parse(init.body).content === note.content) {
      saved = true;
      return reply(note,201);
    }
    if (path === '/memories/42') return reply(note);
    if (path === '/assistant') return reply({status:'answered', findings:[
      {text:'Meet in Studio 206.', source:{id:42,title:note.title,quote:note.content}},
    ]});
    if (path === '/profile' || path === '/profile/storage') return reply({});
    if (path === '/logout') { signedIn = false; return reply(null,204); }
    return reply(null,404);
  });
  const click = async name => fireEvent.press(await screen.findByLabelText(name));
  const enter = async (name, text) => fireEvent.changeText(await screen.findByLabelText(name), text);
  await render(<App/>);
  await enter('Memora URL on your Mac', '10.0.0.2');
  await click('Connect');
  await enter('12-digit code on your Mac', '000000000000');
  await click('Pair this phone');
  await enter('Username or email','test');
  await enter('Password','preview+test');
  await click('Sign in');
  await click('New note');
  await enter('Note title',note.title);
  await enter('What do you want to remember?',note.content);
  await click('Save note');
  await screen.findByText(note.title);
  await fireEvent.press(screen.getByText('Ask'));
  await enter('What would you like to find?', 'Where is class?');
  await click('Ask');
  await screen.findByText('Meet in Studio 206.');
  await fireEvent.press(screen.getByText(note.title));
  await screen.findByText('Edit note');
  await click('Close');
  await click('简体中文');
  await click('个人主页');
  await click('退出登录');
  await waitFor(() => expect(signedIn).toBe(false));
  await screen.findByText('你的笔记本');
  fetch.mockRestore();
});
