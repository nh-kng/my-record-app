import { useTheme } from "@/hooks/use-theme";
import { useMemo } from "react";

export type ThemeTokens = {
  foreground: string;
  background: string;
  surface: string;
  surfaceElement: string;
  border: string;
  muted: string;
  danger: string;
  warning: string;
};

export function useThemeTokens(): ThemeTokens {
  const theme = useTheme();

  return useMemo(
    () => ({
      foreground: theme.text,
      background: theme.background,
      surface: theme.backgroundElement,
      surfaceElement: theme.backgroundSelected,
      border: theme.backgroundSelected,
      muted: theme.textSecondary,
      danger: "#E11D48",
      warning: "#F59E0B",
    }),
    [theme],
  );
}
