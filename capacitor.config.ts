import type { CapacitorConfig } from '@capacitor/cli';

// The iPhone app wraps the same single-file web build (dist/index.html). See docs/TESTFLIGHT.md.
const config: CapacitorConfig = {
  appId: 'com.cnmbuckstudios.crossedchains',
  appName: 'Crossed Chains',
  webDir: 'dist',
  backgroundColor: '#0d0f2b',
  ios: {
    contentInset: 'never',
    scrollEnabled: false,
    backgroundColor: '#0d0f2b',
  },
};

export default config;
