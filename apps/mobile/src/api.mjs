/* global __DEV__ */
import {Platform} from 'react-native';

const localHost = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
export const baseUrl = process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? `http://${localHost}:3002` : undefined);
