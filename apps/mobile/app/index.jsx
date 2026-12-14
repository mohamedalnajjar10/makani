import {useEffect, useState} from 'react';
import {FlatList, Pressable, StyleSheet, Text, View} from 'react-native';
import {Link} from 'expo-router';
import {SafeAreaView} from 'react-native-safe-area-context';
import {getGovernorates} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {baseUrl} from '../src/api.mjs';
import {colors, radii, spacing} from '../src/theme.mjs';

const copy = messages.ar;

export default function Home() {
  const [governorates, setGovernorates] = useState(/** @type {import('@makani/api-client').GetGovernorates200Item[]} */ ([]));
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!baseUrl) {
      setStatus('error');
      return;
    }
    const controller = new AbortController();
    setStatus('loading');
    getGovernorates({baseUrl, signal: controller.signal}).then(response => {
      if (controller.signal.aborted) return;
      if (response.status !== 200 || !Array.isArray(response.data)) throw new Error();
      setGovernorates(response.data);
      setStatus('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setStatus('error');
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <SafeAreaView style={styles.screen}>
      {/* M01 Top Bar */}
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <View style={styles.logoMark}>
            <Text style={styles.logoLetter}>{copy.web.slice(0, 1)}</Text>
          </View>
          <Text style={styles.brandTitle}>{copy.web}</Text>
        </View>
        <Link href="/sign-in" style={styles.accountLink}>{copy.identity.account}</Link>
      </View>

      {/* M01 Pine 900 Hero Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroPill}>
          <Text style={styles.heroPillText}>{copy.mobileUi.brandBadge}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.heroHeading}>{copy.governorates}</Text>
        <Text style={styles.heroSubtitle}>{copy.mobileUi.heroSubtitle}</Text>
        {status === 'ready' && (
          <View style={styles.statRow}>
            <Text style={styles.statValue}>{governorates.length}</Text>
            <Text style={styles.statLabel}>{copy.mobileUi.governoratesCount}</Text>
          </View>
        )}
      </View>

      {status === 'loading' && <Text style={styles.label}>{copy.loadingGovernorates}</Text>}

      {status === 'error' && (
        <View style={styles.errorCard}>
          <Text accessibilityRole="alert" style={styles.errorText}>{copy.governoratesError}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.retryButton}>
            <Text style={styles.retryButtonText}>{copy.retry}</Text>
          </Pressable>
        </View>
      )}

      {status === 'ready' && (
        <FlatList
          data={governorates}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={styles.listContent}
          renderItem={({item}) => (
            <View style={styles.rowCard}>
              <Text style={styles.rowTitle}>{item.nameAr}</Text>
              <Text style={styles.rowSlug}>{item.slug}</Text>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    direction: 'rtl',
    paddingHorizontal: spacing[5],
    paddingTop: spacing[3],
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[4],
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    backgroundColor: colors.pine800,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: {
    color: colors.gold300,
    fontSize: 18,
    fontWeight: '700',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.foreground,
  },
  accountLink: {
    backgroundColor: colors.accent,
    color: colors.pine800,
    fontWeight: '600',
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  heroCard: {
    backgroundColor: colors.pine900,
    borderRadius: radii.xl,
    padding: spacing[5],
    marginBottom: spacing[4],
  },
  heroPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.featuredBg,
    borderRadius: radii.full,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
    marginBottom: spacing[2],
  },
  heroPillText: {
    color: colors.featured,
    fontSize: 12,
    fontWeight: '600',
  },
  heroHeading: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.onPrimary,
    textAlign: 'right',
    marginBottom: spacing[1],
  },
  heroSubtitle: {
    fontSize: 13,
    color: colors.pine100,
    textAlign: 'right',
    lineHeight: 20,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing[2],
    marginTop: spacing[3],
    paddingTop: spacing[3],
    borderTopWidth: 1,
    borderTopColor: colors.pine800,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.gold300,
  },
  statLabel: {
    fontSize: 13,
    color: colors.pine100,
  },
  label: {
    textAlign: 'right',
    color: colors.mutedForeground,
    marginBottom: spacing[3],
  },
  errorCard: {
    backgroundColor: colors.rejectedBg,
    borderColor: colors.rejectedBorder,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing[4],
    gap: spacing[3],
  },
  errorText: {
    textAlign: 'right',
    color: colors.rejectedFg,
    fontWeight: '600',
  },
  retryButton: {
    alignSelf: 'flex-start',
    backgroundColor: colors.pine800,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    borderRadius: radii.md,
  },
  retryButtonText: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
  listContent: {
    paddingBottom: spacing[6],
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    marginBottom: spacing[2],
  },
  rowTitle: {
    color: colors.foreground,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'right',
  },
  rowSlug: {
    color: colors.mutedForeground,
    fontSize: 12,
    backgroundColor: colors.muted,
    paddingHorizontal: spacing[2],
    paddingVertical: 3,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
});
