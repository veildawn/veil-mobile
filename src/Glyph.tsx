import { Platform, UIManager } from 'react-native';

// Existing development clients may predate the SVG native module.
export const vector = UIManager.hasViewManagerConfig(Platform.OS === 'android' ? 'RNSVGSvgViewAndroid' : 'RNSVGSvgView')
  ? require('react-native-svg') as typeof import('react-native-svg') : null;

// Draw at the toolbar's final size so a stroke is always two points wide.
export const toolbarIconSize = 22;
const toolbarPaths = {
  back: 'M14.25 3.5 7.3 10.45Q6.75 11 7.3 11.55L14.25 18.5',
  add: 'M11 3v16M3 11h16',
  close: 'M5 5l12 12M17 5 5 17',
  refresh: 'M18.5 4v5h-5M18.25 8.5A7.75 7.75 0 1 0 18.5 13',
  filter: 'M3 6h16M6 11h10M9 16h4',
  photo: 'M6 3.5h10a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4v-7a4 4 0 0 1 4-4Z ' +
    'M3 16l4-4q1-1 2 0l1.5 1.5 4-4q1-1 2 0l3.5 3.5',
};
export type ToolbarGlyph = keyof typeof toolbarPaths | 'more';

export function drawToolbarGlyph(name: ToolbarGlyph, color: string) {
  if (!vector) return null;
  const { Svg, Circle, Path } = vector;
  return <Svg width={toolbarIconSize} height={toolbarIconSize} viewBox="0 0 22 22"
    pointerEvents="none" accessible={false} aria-hidden>
    {name === 'more' ? [4, 11, 18].map(x => <Circle key={x} cx={x} cy={11} r={1.8} fill={color} />) :
      <Path d={toolbarPaths[name]} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
    {name === 'photo' && <Circle cx={7.5} cy={7.75} r={1.35} fill={color} />}
  </Svg>;
}

// The conversation menu uses one outline weight, including the red archive action.
const menuPaths = {
  draft: 'M10 4H6a2.5 2.5 0 0 0-2.5 2.5v9A2.5 2.5 0 0 0 6 18h10a2.5 2.5 0 0 0 2.5-2.5V13 ' +
    'M9 10.5 15.8 3.7a1.95 1.95 0 0 1 2.8 2.8l-6.8 6.8-3.6.8Z',
  pin: 'M3 19l4.6-4.6M4.2 11a1.35 1.35 0 0 1 .9-2.3l3.2-.35a3 3 0 0 0 2.1-1.25l2.2-3.3a1.8 1.8 0 0 1 2.8-.3l3.1 3.1a1.8 1.8 0 0 1-.3 2.8l-3.3 2.2a3 3 0 0 0-1.25 2.1l-.35 3.2a1.35 1.35 0 0 1-2.3.9Z',
  pencil: 'M3 19l1.2-4.6a3 3 0 0 1 .8-1.4l9-9a2.9 2.9 0 0 1 4.1 4.1l-9 9a3 3 0 0 1-1.4.8ZM12.5 5.5l4.1 4.1',
  copy: 'M7 7V5.5A2.5 2.5 0 0 1 9.5 3h7A2.5 2.5 0 0 1 19 5.5v7a2.5 2.5 0 0 1-2.5 2.5H15 ' +
    'M5.5 7h7A2.5 2.5 0 0 1 15 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 3 16.5v-7A2.5 2.5 0 0 1 5.5 7Z',
  archive: 'M4 8.5v7.3a2.7 2.7 0 0 0 2.7 2.7h8.6a2.7 2.7 0 0 0 2.7-2.7V8.5M9 12h4 ' +
    'M5 4h12a1.8 1.8 0 0 1 1.8 1.8v.9A1.8 1.8 0 0 1 17 8.5H5a1.8 1.8 0 0 1-1.8-1.8v-.9A1.8 1.8 0 0 1 5 4Z',
  subagents: 'M11 5.8a2 2 0 1 0 0-4 2 2 0 1 0 0 4V8M8 8h6a4.5 4.5 0 0 1 4.5 4.5v2A4.5 4.5 0 0 1 14 19H8a4.5 4.5 0 0 1-4.5-4.5v-2A4.5 4.5 0 0 1 8 8Z ' +
    'M1.2 12.5v2M20.8 12.5v2M9 12.5v2m4-2v2',
  changes: 'M6 8v6M6 14c0-5 10 0 10-6M6 8a2.25 2.25 0 1 1 0-4.5A2.25 2.25 0 1 1 6 8Z ' +
    'M16 8a2.25 2.25 0 1 1 0-4.5A2.25 2.25 0 1 1 16 8ZM6 18.5A2.25 2.25 0 1 1 6 14a2.25 2.25 0 1 1 0 4.5Z',
  folder: 'M3 8.5v-2A2.5 2.5 0 0 1 5.5 4h3q1 0 1.7.8l.6.7q.7.8 1.7.8h4A2.5 2.5 0 0 1 19 8.8v7a2.7 2.7 0 0 1-2.7 2.7H5.7A2.7 2.7 0 0 1 3 15.8V8.5ZM3 10.5h16',
};
export type MenuGlyph = keyof typeof menuPaths;

export function drawMenuGlyph(name: MenuGlyph, color: string) {
  if (!vector) return null;
  const { Svg, Path } = vector;
  return <Svg width={22} height={22} viewBox="0 0 22 22" pointerEvents="none" accessible={false} aria-hidden>
    <Path d={menuPaths[name]} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

// Inline icons scale with the surrounding control.
const paths: Record<string, string> = {
  terminal: 'M5 2.5h10a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 15V5A2.5 2.5 0 0 1 5 2.5Z M6 7.5l2.2 2.2L6 12m4.5 0H14',
  wrap: 'M2 5h16M2 10h12a3 3 0 0 1 0 6H9m3-3-3 3 3 3M2 16h2',
  unwrap: 'M2 10h15m-3-3 3 3-3 3M10 2v4m0 8v4',
  chevron: 'M6.5 3l7 7-7 7',
  send: 'M10 17.5v-15M3.5 9 10 2.5 16.5 9',
  latest: 'M10 2.5v15M3.5 11l6.5 6.5 6.5-6.5',
  retry: 'M17 3.5v5h-5M16.8 8A7 7 0 1 0 17 12.5',
  model: 'M2 6.5 10 2l8 4.5-8 4.4Z M2 10.2l8 4.4 8-4.4M2 14l8 4.3 8-4.3',
  shield: 'M10 1.5 17 4.5v6q0 5-7 8-7-3-7-8v-6Z M7.3 9.7l1.9 2 3.8-4',
  hideKeyboard: 'M4 3h12a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5H4a2.5 2.5 0 0 1-2.5-2.5v-5A2.5 2.5 0 0 1 4 3Z M5 6.5h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1M7 10h6M7.3 16l2.7 2.2 2.7-2.2',
  supervisedMode: 'M4.6 10V5.8a1.4 1.4 0 0 1 2.8 0V3.4a1.4 1.4 0 0 1 2.8 0v-.6a1.4 1.4 0 0 1 2.8 0v2a1.4 1.4 0 0 1 2.8 0V12q0 6.3-5.6 6.3-3 0-5-3l-3-4.8q-.8-2.6 2.4-.5l1.2 1.4M7.4 5.8v3M10.2 3.4v5M13 4.8v4',
  editMode: 'M2.5 15l.9-3.5L12.9 2a2.5 2.5 0 0 1 3.5 3.5L7 15l-4.5 1ZM11.5 3.5 15 7M10 17.5h7.5',
  autoMode: 'M2 16 12.5 5.5l2 2L4 18ZM10 8l2 2M5.5 2v4m-2-2h4M16 12v5m-2.5-2.5h5M16 1.8v2m-1-1h2',
  camera: 'M3.5 5.5h2L7 3h6l1.5 2.5h2a2 2 0 0 1 2 2V16a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2Z M13.3 11.5a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0Z',
  photos: 'M5 2.5h10a3.5 3.5 0 0 1 3.5 3.5v8a3.5 3.5 0 0 1-3.5 3.5H5A3.5 3.5 0 0 1 1.5 14V6A3.5 3.5 0 0 1 5 2.5Z M2 13l3.3-3.2q1.2-1.2 2.5 0l7.5 7.5 M14.6 7.5a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 1 1 3.2 0Z',
  files: 'M4.5 6.8v6a5.5 5.5 0 0 0 11 0V5a3.7 3.7 0 0 0-7.4 0v8a1.85 1.85 0 0 0 3.7 0V6.5',
  fullMode: 'M10 1.5 17 4.5v6q0 5-7 8-7-3-7-8v-6Z M10 6.5V10m0 3v.2',
  add: 'M10 2.5v15M2.5 10h15',
  refresh: 'M17.25 7.25A7.5 7.5 0 1 0 17.4 12M17.25 2.5v4.75H12.5',
  search: 'M15 8.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M13.1 13.1 18 18',
  clear: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M7.25 7.25l5.5 5.5m0-5.5-5.5 5.5',
  down: 'M3 6.5l7 7 7-7',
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
  const stroke = name === 'down' || name === 'chevron' ? 2.4 : name === 'terminal' ? 1.4 : 1.75;
  return <Svg width={size} height={size} viewBox="0 0 20 20" pointerEvents="none" accessible={false} aria-hidden>
    {name === 'more' ? [3.5, 10, 16.5].map(x => <Circle key={x} cx={x} cy={10} r={1.6} fill={color} />) :
      <Path d={paths[name]} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />}
  </Svg>;
}
