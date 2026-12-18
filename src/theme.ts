import type { ColorSchemeName } from 'react-native';

const light = {
  canvas: '#FFFFFF', surface: '#FFFFFF', paper: '#F3F3F3', tint: '#ECECEC',
  bubble: '#FFF3ED', bubbleInk: '#90401A', activityIcon: '#909090',
  composer: '#FFFFFF', composerInk: '#1D1D1F', composerFocus: '#1A6FD8', send: '#2B6CD9', sendDisabled: '#9A9AA0',
  prompt: '#DCE8FC', promptInk: '#0F2747', disclosure: '#1D559F', activity: '#757575', shell: '#F8F8F8',
  ink: '#121212', secondary: '#686868', line: '#DFDFDF', accent: '#191919',
  action: '#101010', actionInk: '#FFFFFF', disabled: '#D5D5D5',
  camera: '#151515', danger: '#B3252B', menuDanger: '#EF333A', fullAccess: '#CC5100', attention: '#FFF5E7', warning: '#994900', addition: '#14723B', shadow: '#000000',
};

export type Theme = typeof light;

const dark: Theme = {
  canvas: '#121212', surface: '#202020', paper: '#272727', tint: '#363636',
  bubble: '#42291E', bubbleInk: '#FFD7BC', activityIcon: '#A0A0A0',
  composer: '#343434', composerInk: '#ECECEC', composerFocus: '#5AA9FF', send: '#2C67C5', sendDisabled: '#5F5F5F',
  prompt: '#193E76', promptInk: '#F2F6FD', disclosure: '#BCD9FF', activity: '#ACACAC', shell: '#1D1D1D',
  ink: '#F5F5F5', secondary: '#B0B0B0', line: '#424242', accent: '#F5F5F5',
  action: '#F5F5F5', actionInk: '#121212', disabled: '#535353',
  camera: '#080808', danger: '#FF9292', menuDanger: '#FF6961', fullAccess: '#FF994D', attention: '#30251B', warning: '#FFBB64', addition: '#63D99A', shadow: '#000000',
};

export function theme(scheme: ColorSchemeName | null): Theme {
  return scheme === 'dark' ? dark : light;
}
