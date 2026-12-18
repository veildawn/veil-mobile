import { Platform, UIManager } from 'react-native';

// Existing development clients may predate the SVG native module.
const vector = UIManager.hasViewManagerConfig(Platform.OS === 'android' ? 'RNSVGSvgViewAndroid' : 'RNSVGSvgView')
  ? require('react-native-svg') as typeof import('react-native-svg') : null;

// Use a common 20-unit grid, with optical adjustments for open and filled shapes.
const paths: Record<string, string> = {
  back: 'M13.25 2.75 6 10l7.25 7.25',
  add: 'M10 2.5v15M2.5 10h15',
  close: 'M4 4l12 12M16 4 4 16',
  refresh: 'M17.25 7.25A7.5 7.5 0 1 0 17.4 12M17.25 2.5v4.75H12.5',
  filter: 'M2 6h8.5M15 6h3M2 14h3M9.5 14H18 M15 6a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 1 1 4.5 0 ' +
    'M9.5 14a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 1 1 4.5 0',
  search: 'M15 8.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M13.1 13.1 18 18',
  clear: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M7.25 7.25l5.5 5.5m0-5.5-5.5 5.5',
  down: 'M3 6.5l7 7 7-7',
  photo: 'M5 3h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z ' +
    'M2.5 15l4-4 3 3 4.5-5 4 4M8.5 7.5a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  keyboard: 'M4 4h12a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 16 16H4a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 4 4Z ' +
    'M5 7.5h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1M5 10.25h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1M7 13h6',
  copy: 'M5 13.5h-.5A2.5 2.5 0 0 1 2 11V4.5A2.5 2.5 0 0 1 4.5 2H11a2.5 2.5 0 0 1 2.5 2.5V5 ' +
    'M9 6.5h6.5A2.5 2.5 0 0 1 18 9v6.5a2.5 2.5 0 0 1-2.5 2.5H9a2.5 2.5 0 0 1-2.5-2.5V9A2.5 2.5 0 0 1 9 6.5Z',
  quote: 'M8 4C4 5 2 7.8 2 12v2a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2h-.8C5.5 8.6 6.4 7.5 8 7Z ' +
    'M18 4c-4 1-6 3.8-6 8v2a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2h-.8c.3-1.4 1.2-2.5 2.8-3Z',
  share: 'M6 8.5H5A2.5 2.5 0 0 0 2.5 11v4.5A2.5 2.5 0 0 0 5 18h10a2.5 2.5 0 0 0 2.5-2.5V11A2.5 2.5 0 0 0 15 8.5h-1 ' +
    'M10 12V1.75m-4 4 4-4 4 4',
  check: 'M2.5 10.5 7.5 15.5 17.5 4.5',
};

export function drawGlyph(name: string, size: number, color: string) {
  if (!vector || (name !== 'more' && !paths[name])) return null;
  const { Svg, Circle, Path } = vector;
  const stroke = name === 'down' ? 2.4 : name === 'back' ? 2 : 1.75;
  return <Svg width={size} height={size} viewBox="0 0 20 20" pointerEvents="none" accessible={false} aria-hidden>
    {name === 'more' ? [3.5, 10, 16.5].map(x => <Circle key={x} cx={x} cy={10} r={1.6} fill={color} />) :
      <Path d={paths[name]} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />}
  </Svg>;
}
