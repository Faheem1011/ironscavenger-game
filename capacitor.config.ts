import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ironscavenger.game',
  appName: 'Iron Scavenger',
  webDir: 'dist',
  plugins: {
    ScreenOrientation: {
      orientation: 'landscape'
    }
  }
};

export default config;
