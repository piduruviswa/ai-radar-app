import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

// On GitHub rather than our own server, so the policy opens even when the server is asleep or not in use.
const REPO = 'https://github.com/piduruviswa/ai-radar-app';
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || `${REPO}/blob/main/PRIVACY.md`;
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || '';

export const openPrivacy = () => { WebBrowser.openBrowserAsync(PRIVACY_URL).catch(() => {}); };
export const openSupport = () => {
  const web = () => { WebBrowser.openBrowserAsync(`${REPO}/issues`).catch(() => {}); };
  if (SUPPORT_EMAIL) Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=AI%20Radar`).catch(web); else web(); // no mail app: use the web page
};
