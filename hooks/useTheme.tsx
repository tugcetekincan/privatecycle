import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface ThemeColors {
  background: string;
  surface: string;
  surfaceTint: string;
  cardDeep: string;
  raised: string;
  primary: string;
  onPrimary: string;
  primaryText: string;
  successText: string;
  warningText: string;
  tealText: string;
  secondary: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  border: string;
  borderStrong: string;
  shadowColor: string;
  accent: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  error: string;
  errorSoft: string;
  danger: string;
  dangerSoft: string;
  teal: string;
  tealSoft: string;
  primarySoft: string;
  primaryWeak: string;
  white: string;
  black: string;
  today: string;
  todaySoft: string;
  scrim: string;
}

interface Theme {
  isDark: boolean;
  colors: ThemeColors;
}

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  isDark: boolean;
}

const lightColors: ThemeColors = {
  background: '#F5EFE4',
  surface: '#FCF8F0',
  surfaceTint: '#F3EBDD',
  cardDeep: '#F1E9DC',
  raised: '#FCF8F0',
  primary: '#B15A4B',
  onPrimary: '#FCF8F0',
  primaryText: '#8F4437',
  successText: '#5E6F4F',
  warningText: '#8D6735',
  tealText: '#456660',
  secondary: '#F1E9DC',
  text: '#2B2622',
  textSecondary: '#6C6359',
  textTertiary: '#9C9184',
  border: '#E4D9C8',
  borderStrong: '#D3C5B0',
  shadowColor: '#2B2622',
  accent: '#5C827B',
  success: '#7F906D',
  successSoft: '#E6EADB',
  warning: '#BD8C4D',
  warningSoft: '#F4E6CE',
  error: '#9E463B',
  errorSoft: '#F1DFD9',
  danger: '#9E463B',
  dangerSoft: '#F1DFD9',
  teal: '#5C827B',
  tealSoft: '#DFEAE5',
  primarySoft: '#F1DDD5',
  primaryWeak: '#D9A99A',
  white: '#FCF8F0',
  black: '#1D1511',
  today: '#2B2622',
  todaySoft: '#F1E9DC',
  scrim: 'rgba(28, 22, 18, 0.46)',
};

const darkColors: ThemeColors = {
  background: '#181410',
  surface: '#221D18',
  surfaceTint: '#2A241E',
  cardDeep: '#2A241E',
  raised: '#2A241E',
  primary: '#CC8672',
  onPrimary: '#1D1511',
  primaryText: '#E9AB99',
  successText: '#C3D1B0',
  warningText: '#EDCB9C',
  tealText: '#ADCFC7',
  secondary: '#2A241E',
  text: '#F2E9DC',
  textSecondary: '#C6B9A8',
  textTertiary: '#A09385',
  border: '#362D25',
  borderStrong: '#4A3F34',
  shadowColor: '#000000',
  accent: '#84ACA2',
  success: '#A0B18C',
  successSoft: '#283023',
  warning: '#D8A86B',
  warningSoft: '#372B1C',
  error: '#E69684',
  errorSoft: '#3B2621',
  danger: '#E69684',
  dangerSoft: '#3B2621',
  teal: '#84ACA2',
  tealSoft: '#20322E',
  primarySoft: '#3C2822',
  primaryWeak: '#6E443B',
  white: '#F2E9DC',
  black: '#1D1511',
  today: '#F2E9DC',
  todaySoft: '#2A241E',
  scrim: 'rgba(7, 5, 4, 0.64)',
};

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = 'theme_preference';

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    loadThemePreference();
  }, []);

  const loadThemePreference = async () => {
    try {
      const savedTheme = await AsyncStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme !== null) {
        setIsDark(savedTheme === 'dark');
      }
    } catch (error) {
      console.log('Error loading theme preference:', error);
    }
  };

  const toggleTheme = async () => {
    const newTheme = !isDark;
    setIsDark(newTheme);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, newTheme ? 'dark' : 'light');
    } catch (error) {
      console.log('Error saving theme preference:', error);
    }
  };

  const theme: Theme = {
    isDark,
    colors: isDark ? darkColors : lightColors,
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, isDark }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
