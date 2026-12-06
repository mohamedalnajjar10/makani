/* global __DEV__ */
import {useEffect, useState} from 'react';
import {FlatList, Platform, Pressable, StyleSheet, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {getGovernorates} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';

const copy = messages.ar;
const localHost = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
const baseUrl = process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? `http://${localHost}:3002` : undefined);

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
      <Text accessibilityRole="header" style={styles.heading}>{copy.governorates}</Text>
      {status === 'loading' && <Text style={styles.label}>{copy.loadingGovernorates}</Text>}
      {status === 'error' && (
        <View>
          <Text accessibilityRole="alert" style={styles.label}>{copy.governoratesError}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)}>
            <Text style={styles.retry}>{copy.retry}</Text>
          </Pressable>
        </View>
      )}
      {status === 'ready' && (
        <FlatList data={governorates} keyExtractor={item => String(item.id)}
          renderItem={({item}) => <Text style={styles.row}>{item.nameAr}</Text>} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, direction: 'rtl', paddingHorizontal: 24, backgroundColor: '#f8fafc'},
  heading: {fontSize: 26, fontWeight: '700', color: '#18332c', marginVertical: 20, textAlign: 'right'},
  label: {textAlign: 'right', color: '#334155', marginBottom: 12},
  row: {textAlign: 'right', color: '#18332c', backgroundColor: 'white', marginBottom: 8, borderRadius: 8, padding: 16},
  retry: {textAlign: 'right', color: '#146a58', fontWeight: '700', paddingVertical: 12},
});
