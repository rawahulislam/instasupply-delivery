import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { PROVIDER_GOOGLE } from 'react-native-maps';

// Google Maps on both platforms. iOS crashes at launch if the Google SDK has no
// key, so a build without GOOGLE_MAPS_IOS_API_KEY falls back to Apple Maps.
const hasIosKey = Boolean(Constants.expoConfig?.extra?.googleMapsIos);

export const mapProvider = Platform.OS === 'ios' && !hasIosKey ? undefined : PROVIDER_GOOGLE;
