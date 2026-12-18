import type { ColorSchemeName } from 'react-native';

const light = {
  canvas: '#FFFFFF', surface: '#FFFFFF', paper: '#F3F3F3', tint: '#ECECEC',
  ink: '#121212', secondary: '#686868', line: '#DFDFDF', accent: '#191919',
  action: '#101010', actionInk: '#FFFFFF', disabled: '#D5D5D5',
  camera: '#151515', danger: '#B3252B', attention: '#FFF5E7', warning: '#994900', addition: '#14723B', shadow: '#000000',
};

export type Theme = typeof light;

const dark: Theme = {
  canvas: '#121212', surface: '#202020', paper: '#272727', tint: '#363636',
  ink: '#F5F5F5', secondary: '#B0B0B0', line: '#424242', accent: '#F5F5F5',
  action: '#F5F5F5', actionInk: '#121212', disabled: '#535353',
  camera: '#080808', danger: '#FF9292', attention: '#30251B', warning: '#FFBB64', addition: '#63D99A', shadow: '#000000',
};

export function theme(scheme: ColorSchemeName | null): Theme {
  return scheme === 'dark' ? dark : light;
}
