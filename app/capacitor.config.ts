import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ar.com.preciospico.app',
  appName: 'Precios Pico',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#F6F7F9',
  },
  plugins: {
    CapacitorHttp: {
      enabled: false,
    },
  },
};

export default config;
