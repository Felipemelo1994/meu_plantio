import { createContext, useContext, type ReactNode } from 'react';
import { palette, type ColorScheme, type Palette } from './tokens';

interface ThemeValue {
  scheme: ColorScheme;
  colors: Palette;
}

/** O app usa só o tema escuro. */
const value: ThemeValue = { scheme: 'dark', colors: palette.dark };
const ThemeContext = createContext<ThemeValue>(value);

export function ThemeProvider({ children }: { children: ReactNode }) {
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
