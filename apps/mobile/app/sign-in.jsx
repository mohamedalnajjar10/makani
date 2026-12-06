import {useEffect, useState} from 'react';
import {Platform, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {deleteItemAsync, getItemAsync, setItemAsync} from 'expo-secure-store';
import {getMe, login, logout, refresh} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {baseUrl} from '../src/api.mjs';

const copy = messages.ar.identity;
const refreshKey = 'makani.refresh';
const platform = Platform.OS === 'ios' ? 'IOS' : 'ANDROID';

/** @param {import('@makani/api-client').Login200} tokens */
async function storeSession(tokens) {
  await setItemAsync(refreshKey, tokens.refreshToken);
  const profile = await getMe({baseUrl, headers: {authorization: `Bearer ${tokens.accessToken}`}});
  if (Number(profile.status) !== 200) throw new Error();
  return profile.data.fullName;
}

/** @type {Promise<string | null> | undefined} */
let loading;

function resume() {
  loading ??= (async () => {
    const token = await getItemAsync(refreshKey);
    if (!token || !baseUrl) return null;
    const result = await refresh({refreshToken: token}, {baseUrl});
    if (Number(result.status) === 401) {
      await deleteItemAsync(refreshKey);
      return null;
    }
    if (Number(result.status) !== 200) throw new Error();
    return storeSession(result.data);
  })().finally(() => { loading = undefined; });
  return loading;
}

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState(/** @type {string | null} */ (null));
  const [pending, setPending] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    resume().then(name => { if (active) setFullName(name); })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, []);

  async function submit() {
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      if (!baseUrl) throw new Error();
      if (fullName) {
        const token = await getItemAsync(refreshKey);
        if (token) {
          const result = await logout({refreshToken: token}, {baseUrl});
          if (Number(result.status) !== 204) throw new Error();
        }
        await deleteItemAsync(refreshKey);
        setFullName(null);
      } else {
        const result = await login({email: email.trim(), password, platform}, {baseUrl});
        if (Number(result.status) !== 200) throw new Error();
        setFullName(await storeSession(result.data));
        setPassword('');
      }
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return <SafeAreaView style={styles.screen}>
    <Text accessibilityRole="header" style={styles.heading}>{copy.account}</Text>
    {fullName ? <Text style={styles.label}>{fullName}</Text> : <View>
      <Text style={styles.label}>{copy.email}</Text>
      <TextInput accessibilityLabel={copy.email} value={email} onChangeText={setEmail}
        keyboardType="email-address" autoComplete="email" autoCapitalize="none" style={styles.input} />
      <Text style={styles.label}>{copy.password}</Text>
      <TextInput accessibilityLabel={copy.password} value={password} onChangeText={setPassword}
        secureTextEntry autoComplete="current-password" style={styles.input} />
    </View>}
    {error && <Text accessibilityRole="alert" style={styles.error}>{copy.error}</Text>}
    <Pressable accessibilityRole="button" disabled={pending} onPress={() => void submit()} style={styles.button}>
      <Text style={styles.buttonText}>{fullName ? copy.logout : copy.login}</Text>
    </Pressable>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: {flex: 1, paddingHorizontal: 24, paddingVertical: 26, backgroundColor: '#f8fafc'},
  heading: {color: '#18332c', fontSize: 26, fontWeight: '700', textAlign: 'right', marginBottom: 22},
  label: {color: '#18332c', textAlign: 'right', marginBottom: 5},
  input: {backgroundColor: 'white', borderColor: '#94a3b8', borderWidth: 1, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 10, marginBottom: 14},
  error: {color: '#991b1b', textAlign: 'right', marginBottom: 10},
  button: {alignSelf: 'flex-end', backgroundColor: '#115e59', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 8},
  buttonText: {color: 'white', fontWeight: '700'},
});
