import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pacificbudget.app',
  appName: 'Pacific Budget',
  webDir: 'dist',

  // `https` scheme + non-legacy bridge is the modern, faster path on Android.
  // The legacy `http://localhost` scheme has stricter caching rules and a
  // slower JS bridge — noticeably affects navigation on mid-range devices.
  server: {
    androidScheme: 'https',
    hostname: 'pacificbudget.app',
    // Uncomment for live-reload during development (replace with your LAN IP):
    // url: 'http://192.168.X.X:5173',
    // androidScheme: 'http',
  },

  android: {
    // Modern JS bridge — faster message passing between WebView and native
    useLegacyBridge: false,
    // Set to false for Google Play Store release security compliance
    webContentsDebuggingEnabled: false,
  },

  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: true,
      showSpinner: false,
      splashImmersive: false,
      splashFullScreen: false,
    },
  },
};

export default config;
