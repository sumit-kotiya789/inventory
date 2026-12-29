import type { ViewStyle } from 'react-native';

// v4 (2026-12-12): "Namami Stock Design System v1.0.4", a 10-token palette and one light theme.
// Flat surfaces with one soft drop shadow; sunken (darker) fields; blue → cyan gradient only on Save, the FAB and bars.
const light = {
  bg: '#F4EFE9', // canvas
  surface: '#FDFBF7',
  surface2: '#EFE8E0', // sunken: fields, thumbs, segmented tracks
  line: '#ECE4DB', // divider
  text: '#123540', // ink
  muted: '#5C686C',
  accent: '#1D4ED8', // primary
  accent2: '#06B6D4', // gradient end
  deep: '#1E3A8A', // the 4dp lip under Save and the FAB
  onAccent: '#FFFFFF',
  danger: '#E2553B',
  success: '#2E8B57',
  // Roles the screens use, mapped onto the palette.
  accentInk: '#1D4ED8',
  accentSoft: '#EFE8E0',
  low: '#E2553B',
  onLow: '#FFFFFF',
  in: '#1D4ED8',
  out: '#E2553B',
  okBg: '#2E8B57',
  shadow: '#123540',
  scrim: 'rgba(18,53,64,0.45)',
  // Gold of the logo coin, for small details of the customer showcase: on the canvas, and on ink.
  gold: '#8F6212',
  goldOnInk: '#E9C98A',
  // Kraft faces of the 3D mithai box (brand objects only).
  g1: '#F3EADC',
  g2: '#E2D3BC',
  g3: '#C9B597',
};

export type Colors = typeof light;

export const useColors = (): Colors => light;

/** Primary gradient (135°): Save, the FAB, sheet bars, the stock value figure. */
export const GRADIENT = 'linear-gradient(135deg, #1D4ED8, #06B6D4)';

/** The one shadow: cards and chips. */
export const lift: ViewStyle = { boxShadow: '0px 8px 20px -10px rgba(110,80,50,0.25)' };

/** Darker edge under the coral OUT button, like the blue lip under Save. */
export const OUT_LIP = '#A63A26';

export const font = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  display: 'TiroDevanagariHindi_400Regular', // headlines of the customer showcase; has Latin and Devanagari
};

export const radius = { xs: 6, sm: 12, md: 16, lg: 20, xl: 28 };

// Swatches for the usual box colours (chips, bars, dots); unknown names get none.
const SWATCH: Record<string, string> = {
  gold: '#B8860B',
  red: '#B71C1C',
  orange: '#E65100',
  pink: '#D81B60',
  maroon: '#7B1E2B',
  silver: '#A8A9AD',
  green: '#2E7D32',
  yellow: '#F9C80E',
  blue: '#1E63C6',
  white: '#FFFFFF',
  black: '#222222',
  purple: '#6A1B9A',
};
export const swatch = (name: string | null | undefined) => SWATCH[(name ?? '').trim().toLowerCase()];
