import fs from 'node:fs';
import type { ExpoConfig } from 'expo/config';

// Public keys only. Secrets live in Supabase function secrets, never in the app.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? './google-services.json';

const config: ExpoConfig = {
  name: 'InstaSupply',
  slug: 'instasupply-delivery',
  scheme: 'instasupply',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  backgroundColor: '#F3F3F1',
  ios: {
    bundleIdentifier: 'ca.instasupply.delivery',
    supportsTablet: false,
    infoPlist: {
      UIBackgroundModes: ['location', 'remote-notification'],
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: 'ca.instasupply.delivery',
    ...(fs.existsSync(googleServicesFile) ? { googleServicesFile } : {}),
    adaptiveIcon: {
      backgroundColor: '#0A0A0A',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    permissions: ['POST_NOTIFICATIONS'],
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-dev-client',
    [
      'expo-location',
      {
        locationWhenInUsePermission: 'InstaSupply uses your location to set the delivery address and to navigate.',
        locationAlwaysAndWhenInUsePermission:
          'While you are delivering, InstaSupply shares your location with the customer, even when the app is in the background.',
        isIosBackgroundLocationEnabled: true,
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    // Small white mark in the status bar, tinted InstaSupply green.
    ['expo-notifications', { color: '#1E9E5A', icon: './assets/notification-icon.png' }],
    [
      'expo-splash-screen',
      { backgroundColor: '#0A0A0A', image: './assets/splash-icon.png', imageWidth: 168, resizeMode: 'contain' },
    ],
    // Free OpenStreetMap vector maps (OpenFreeMap tiles): no API key or billing.
    '@maplibre/maplibre-react-native',
    ['@stripe/stripe-react-native', { merchantIdentifier: 'merchant.ca.instasupply.delivery', enableGooglePay: false }],
    // Stripe's iOS SDK resolves through Swift Package Manager, which needs dynamic frameworks.
    [
      'expo-build-properties',
      {
        ios: { useFrameworks: 'dynamic' },
        // Stripe's optional card push-provisioning classes are not shipped; we don't use them.
        android: { extraProguardRules: '-dontwarn com.stripe.android.pushProvisioning.**' },
      },
    ],
  ],
  extra: {
    eas: { projectId: process.env.EAS_PROJECT_ID },
  },
};

export default config;
