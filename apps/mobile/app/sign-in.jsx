import {useEffect, useState} from 'react';
import {Platform, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {Link} from 'expo-router';
import {SafeAreaView} from 'react-native-safe-area-context';
import {deleteItemAsync, getItemAsync, setItemAsync} from 'expo-secure-store';
import {getMe, login, logout, refresh} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {baseUrl} from '../src/api.mjs';
import {colors, radii, spacing} from '../src/theme.mjs';

const copy = messages.ar.identity;
const mobileUi = messages.ar.mobileUi;
const refreshKey = 'makani.refresh';
const platform = Platform.OS === 'ios' ? 'IOS' : 'ANDROID';

/** @param {import('@makani/api-client').Login200} tokens */
async function storeSession(tokens) {
  await setItemAsync(refreshKey, tokens.refreshToken);
  const profile = await getMe({baseUrl, headers: {authorization: `Bearer ${tokens.accessToken}`}});
  if (profile.status !== 200) throw new Error();
  return profile.data.fullName;
}

/** @type {Promise<string | null> | undefined} */
let loading;

function resume() {
  loading ??= (async () => {
    const token = await getItemAsync(refreshKey);
    if (!token || !baseUrl) return null;
    const result = await refresh({refreshToken: token}, {baseUrl});
    if (result.status === 401) {
      await deleteItemAsync(refreshKey);
      return null;
    }
    if (result.status !== 200) throw new Error();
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
    resume().then(name => {
      if (active) setFullName(name);
    }).catch(() => {
      if (active) setError(true);
    }).finally(() => {
      if (active) setPending(false);
    });
    return () => { active = false; };
  }, []);

  async function submit() {
    if (!baseUrl) {
      setError(true);
      return;
    }
    setPending(true);
    setError(false);
    try {
      if (fullName) {
        const token = await getItemAsync(refreshKey);
        if (token) {
          const result = await logout({refreshToken: token}, {baseUrl});
          if (Number(result.status) !== 204) throw new Error();
        }
        await deleteItemAsync(refreshKey);
        setFullName(null);
      } else {
        const result = await login({email, password, platform}, {baseUrl});
        if (result.status !== 200) throw new Error();
        setFullName(await storeSession(result.data));
        setPassword('');
      }
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <Link href="/" style={styles.backLink}>{mobileUi.backHome}</Link>

      {/* M08 Brand Header */}
      <View style={styles.banner}>
        <Text accessibilityRole="header" style={styles.heading}>{copy.account}</Text>
        <Text style={styles.subtitle}>{mobileUi.signInSubtitle}</Text>
      </View>

      {/* M08 Auth Card */}
      <View style={styles.card}>
        {fullName ? (
          <View style={styles.signedInBox}>
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>{mobileUi.signedInStatus}</Text>
            </View>
            <Text style={styles.profileName}>{fullName}</Text>
          </View>
        ) : (
          <View>
            <Text style={styles.label}>{copy.email}</Text>
            <TextInput
              accessibilityLabel={copy.email}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoComplete="email"
              autoCapitalize="none"
              placeholder="name@example.com"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
            <Text style={styles.label}>{copy.password}</Text>
            <TextInput
              accessibilityLabel={copy.password}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="current-password"
              style={styles.input}
            />
          </View>
        )}

        {error && (
          <View style={styles.errorBox}>
            <Text accessibilityRole="alert" style={styles.errorText}>{copy.error}</Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={pending}
          onPress={() => void submit()}
          style={[styles.button, fullName && styles.logoutButton, pending && styles.buttonDisabled]}
        >
          <Text style={[styles.buttonText, fullName && styles.logoutButtonText]}>
            {fullName ? copy.logout : copy.login}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    direction: 'rtl',
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[4],
    backgroundColor: colors.background,
  },
  backLink: {
    alignSelf: 'flex-start',
    color: colors.pine800,
    fontWeight: '600',
    marginBottom: spacing[3],
  },
  banner: {
    backgroundColor: colors.pine900,
    borderRadius: radii.xl,
    padding: spacing[5],
    marginBottom: spacing[4],
  },
  heading: {
    color: colors.onPrimary,
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'right',
    marginBottom: spacing[1],
  },
  subtitle: {
    color: colors.pine100,
    fontSize: 13,
    textAlign: 'right',
    lineHeight: 20,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing[5],
  },
  signedInBox: {
    marginBottom: spacing[4],
    gap: spacing[2],
  },
  statusPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.publishedBg,
    borderColor: colors.publishedBorder,
    borderWidth: 1,
    borderRadius: radii.full,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
  },
  statusPillText: {
    color: colors.publishedFg,
    fontSize: 12,
    fontWeight: '600',
  },
  profileName: {
    color: colors.foreground,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'right',
  },
  label: {
    color: colors.foreground,
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'right',
    marginBottom: spacing[1],
  },
  input: {
    height: 44,
    backgroundColor: colors.card,
    borderColor: colors.input,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing[3],
    marginBottom: spacing[4],
    color: colors.foreground,
  },
  errorBox: {
    backgroundColor: colors.rejectedBg,
    borderColor: colors.rejectedBorder,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing[3],
    marginBottom: spacing[3],
  },
  errorText: {
    color: colors.rejectedFg,
    fontSize: 13,
    textAlign: 'right',
  },
  button: {
    height: 48,
    backgroundColor: colors.pine800,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutButton: {
    backgroundColor: colors.rejectedBg,
    borderColor: colors.rejectedBorder,
    borderWidth: 1,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: colors.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  logoutButtonText: {
    color: colors.rejectedFg,
  },
});
