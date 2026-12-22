// Design system v4 from ui-ux-pro-max, shared with the AI Radar web page:
// Minimalism & Swiss Style, editorial news type (Newsreader + Roboto), breaking red + link blue.
import { useColorScheme } from 'react-native';

const light = {
  canvas: '#ffffff', tint: '#fef2f2', ink: '#18181b', muted: '#475569', line: '#e7e5e4', rule: '#18181b',
  red: '#dc2626', onRed: '#ffffff', blue: '#1e40af', onBlue: '#ffffff', bluePressed: '#1e3a8a',
  success: '#15803d', okBg: '#f0fdf4', warning: '#92400e', warnBg: '#fffbeb',
};
const dark: typeof light = {
  canvas: '#111113', tint: '#1d1416', ink: '#f4f4f5', muted: '#a1a1aa', line: '#2a2a2e', rule: '#f4f4f5',
  red: '#f87171', onRed: '#1a0505', blue: '#93b4ff', onBlue: '#0b1640', bluePressed: '#b4cbff',
  success: '#4ade80', okBg: '#0f2417', warning: '#fbbf24', warnBg: '#261c0b',
};
export type Colors = typeof light;
export const space = { s1: 4, s2: 8, s3: 16, s4: 24, s5: 32, s6: 48 };
export const radius = 4; // controls only; panels are square
export const font = {
  regular: 'Roboto_400Regular', medium: 'Roboto_500Medium', bold: 'Roboto_700Bold',
  serif: 'Newsreader_500Medium', serifSemi: 'Newsreader_600SemiBold', serifBold: 'Newsreader_700Bold',
};
export function useColors(): Colors { return useColorScheme() === 'dark' ? dark : light; }
