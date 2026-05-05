/**
 * cliclook — Theme tokens
 * Dark-first jewel/luxury palette with earthy African accents.
 */
export const COLORS = {
  bg: "#0B0C10",
  surface: "#161922",
  surfaceElevated: "#202430",
  glass: "rgba(22,25,34,0.78)",

  primary: "#E6A841",
  primaryMuted: "rgba(230,168,65,0.18)",
  secondary: "#D9603B",
  secondaryMuted: "rgba(217,96,59,0.18)",

  textPrimary: "#FFFFFF",
  textSecondary: "#9CA3AF",
  textTertiary: "#6B7280",
  textInverse: "#0B0C10",

  border: "rgba(255,255,255,0.10)",
  borderStrong: "rgba(255,255,255,0.18)",

  success: "#22C55E",
  warning: "#F59E0B",
  error: "#EF4444",
  locked: "#6B7280",

  bronze: "#CD7F32",
  silver: "#C0C0C0",
  gold: "#FFD700",
  platinum: "#E5E4E2",
};

export const SPACING = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };
export const RADIUS = { sm: 8, md: 12, lg: 16, xl: 24, pill: 9999 };
export const FONT = {
  display: "Outfit_900Black",
  bold: "Outfit_700Bold",
  semibold: "Outfit_600SemiBold",
  medium: "Manrope_500Medium",
  body: "Manrope_400Regular",
  data: "Manrope_700Bold",
};

export const TIER_COLORS: Record<string, string> = {
  bronze: COLORS.bronze,
  silver: COLORS.silver,
  gold: COLORS.gold,
  platinum: COLORS.platinum,
};

export const TIER_LABELS: Record<string, string> = {
  bronze: "Bronze",
  silver: "Argent",
  gold: "Or",
  platinum: "Platine",
};
