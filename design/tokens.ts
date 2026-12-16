import { TextStyle } from 'react-native';

/** Paper Almanac spacing scale. */
export const spacing = {
  xxs: 4,
  xs: 6,
  sm: 8,
  md: 10,
  base: 12,
  lg: 16,
  xl: 18,
  xxl: 20,
  xxxl: 24,
  huge: 32,
} as const;

/** Paper Almanac radii: small controls -> paper cards -> pills. */
export const radii = {
  xs: 8,
  sm: 10,
  day: 11,
  button: 14,
  card: 20,
  hero: 22,
  pill: 999,
} as const;

/** Bundled font family names (loaded in app/_layout.tsx). */
export const fonts = {
  serif: 'Fraunces_500Medium',
  serifSemi: 'Fraunces_600SemiBold',
  serifItalic: 'Fraunces_500Medium_Italic',
  sans: 'DMSans_400Regular',
  sansMedium: 'DMSans_500Medium',
  sansSemi: 'DMSans_600SemiBold',
} as const;

/** Type scale. Colors are applied by the consumer, not baked into the tokens. */
export const typography: Record<string, TextStyle> = {
  display: {
    fontFamily: fonts.serif,
    fontSize: 52,
    lineHeight: 54,
    fontWeight: '500',
    letterSpacing: -1.4,
  },
  pageTitle: {
    fontFamily: fonts.serif,
    fontSize: 33,
    lineHeight: 37,
    fontWeight: '500',
    letterSpacing: -0.9,
  },
  pageSubtitle: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '400',
  },
  todayTitle: {
    fontFamily: fonts.serif,
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '500',
    letterSpacing: -0.6,
  },
  cardTitle: {
    fontFamily: fonts.serif,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  statValue: {
    fontFamily: fonts.serif,
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '500',
    letterSpacing: -0.4,
  },
  sectionLabel: {
    fontFamily: fonts.sansSemi,
    fontSize: 9.5,
    lineHeight: 13,
    fontWeight: '600',
    letterSpacing: 1.4,
  },
  sectionMeta: {
    fontFamily: fonts.sans,
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '400',
  },
  rowTitle: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    lineHeight: 19,
    fontWeight: '400',
  },
  caption: {
    fontFamily: fonts.sans,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '400',
  },
  micro: {
    fontFamily: fonts.sansSemi,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '600',
    letterSpacing: 1.3,
  },
};

/** Cards are flat paper in light mode; dark mode adds a soft low shadow. */
export const cardShadow = (theme: any) => ({
  elevation: 0,
  shadowColor: theme.colors.shadowColor,
  shadowOffset: { width: 0, height: theme.isDark ? 8 : 0 },
  shadowOpacity: theme.isDark ? 0.22 : 0,
  shadowRadius: theme.isDark ? 16 : 0,
});

export const floatingShadow = (theme: any) => ({
  elevation: 10,
  shadowColor: theme.colors.shadowColor,
  shadowOffset: { width: 0, height: 14 },
  shadowOpacity: theme.isDark ? 0.5 : 0.16,
  shadowRadius: 30,
});
