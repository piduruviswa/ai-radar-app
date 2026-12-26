// Design v5, "Watch & scroll": plain words, one family (Geist), soft grey canvas, colour taken from the day's top video.
import { useColorScheme } from 'react-native';

const light = {
  canvas: '#f5f5f3', card: '#ffffff', ink: '#16171a', muted: '#5d6068', line: '#e2e2de', edge: '#80838a', /* outline of an empty control, 3:1 on canvas and card */ body: '#33363d', soft: '#ececE9',
  button: '#16171a', onButton: '#ffffff', link: '#1f4fbf',
  success: '#1f7a3e', okBg: '#eef7f0', warning: '#92400e', warnBg: '#fdf6e7',
};
const dark: typeof light = {
  canvas: '#121314', card: '#1c1d20', ink: '#f1f1ef', muted: '#a3a6ad', line: '#2c2e33', edge: '#74777f', body: '#d4d5d9', soft: '#24262a',
  button: '#f1f1ef', onButton: '#121314', link: '#9db8ff',
  success: '#6fd08f', okBg: '#12261a', warning: '#fbbf24', warnBg: '#2a2110',
};
export type Colors = typeof light;
export const space = { s1: 4, s2: 8, s3: 16, s4: 24, s5: 32, s6: 48 };
export const radius = { control: 10, card: 14, thumb: 12, hero: 18 };
export const font = { regular: 'Geist_400Regular', medium: 'Geist_500Medium', semi: 'Geist_600SemiBold', bold: 'Geist_700Bold' };
export const DEFAULT_TINT = '#5b6b7a';
export function useColors(): Colors { return useColorScheme() === 'dark' ? dark : light; }

// Mix a hex colour toward white (light) or the canvas (dark), like color-mix(in oklab, tint 22%, #fff).
export function tintPanel(hex: string, darkMode: boolean): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); const h = m ? m[1] : DEFAULT_TINT.slice(1);
  const rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  const base = darkMode ? [28, 29, 32] : [255, 255, 255]; const a = 0.24; // color-mix(in oklab, tint 24%, card)
  return '#' + rgb.map((v, i) => Math.round(base[i] + (v - base[i]) * a).toString(16).padStart(2, '0')).join('');
}
