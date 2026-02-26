import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.web2app.template',
  appName: 'Web2App Template',
  webDir: 'dist',
  server: {
    url: 'https://example.com',
    cleartext: false
  }
};

export default config;
