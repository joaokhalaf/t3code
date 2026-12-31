import type { EnvironmentTheme } from "@t3tools/contracts/server";
import type { ThemeAppearance } from "@t3tools/shared/themePalettes";

import astaBackground from "./assets/themes/ascii-asta.webp";
import astaLightBackground from "./assets/themes/ascii-asta-light.webp";
import crownBackground from "./assets/themes/ascii-crown.webp";
import galaxyBackground from "./assets/themes/ascii-galaxy.webp";
import ribbonsBackground from "./assets/themes/ascii-ribbons.webp";
import whiskeyBackground from "./assets/themes/ascii-whiskey.webp";

const INK = {
  sidebar: "#070809",
  chrome: "#070809",
  surface: "#121316",
  surfaceRaised: "#1b1c1f",
  surfaceOverlay: "#17181b",
  text: "#eceef2",
  textMuted: "#a3a7b0",
  placeholder: "#8b8f98",
  accentForeground: "#0a0b0d",
  messageAction: "#d5d9e2",
  messageActionForeground: "#0a0b0d",
  messageActionHover: "#eceef2",
} as const;

// The picture fills an empty chat and dims once there are messages to read over it. The composer is
// solid, and the header and headline carry a shade of their own, so letters never run into text.
// The row under the composer has no page colour to blend into, so it is a tray tucked behind the card.
const backdropCss = (
  root: string,
  base: string,
  card: string,
  tray: string,
  line: string,
  dim: string,
) => `
${root} [data-workspace-area="conversation"], ${root} [data-chat-column], ${root} [data-empty-home] { background: linear-gradient(${base}, transparent 7rem), ${base} var(--theme-background-image) center / cover no-repeat !important; }
${root} [data-chat-column] [data-workspace-area="conversation"], ${root} [data-chat-column] [data-chat-header] { background: transparent !important; }
${root} [data-chat-column]:has([data-timeline-row-kind]) { background: linear-gradient(${dim}, ${dim}), ${base} var(--theme-background-image) center / cover no-repeat !important; }
${root} [data-chat-composer-stack] :is(h1, h1 ~ p), ${root} [data-empty-home] [data-slot="empty-header"] { text-shadow: 0 0 0.25rem ${base}, 0 0 0.75rem ${base}, 0 0 1.5rem ${base}, 0 0 2.5rem ${base}; }
${root} [data-chat-composer-stack] { --glass-opacity: 100%; }
${root} [data-slot="composer-context-strip"] { margin-top: -1rem; padding-block: 1.25rem 0.25rem; border-radius: 0 0 1rem 1rem; background: ${tray}; box-shadow: inset 0 0 0 1px ${line}; }
${root} [data-thread-details-card] { background: ${card} !important; border-color: ${line} !important; backdrop-filter: blur(18px); }
`;
const DARK_BACKDROP_CSS = backdropCss(
  ":root.dark",
  "rgb(7 8 10)",
  "rgb(23 24 27 / 82%)",
  "rgb(18 19 22)",
  "rgb(255 255 255 / 10%)",
  "rgb(7 8 10 / 72%)",
);
const LIGHT_BACKDROP_CSS = backdropCss(
  ":root:not(.dark)",
  "rgb(250 251 253)",
  "rgb(255 255 255 / 82%)",
  "rgb(244 245 247)",
  "rgb(0 0 0 / 10%)",
  "rgb(250 251 253 / 80%)",
);

const DARK_ASCII = {
  appearance: "dark",
  canvas: "#0a0b0d",
  accent: "#d5d9e2",
  colors: INK,
  css: DARK_BACKDROP_CSS,
} as const satisfies Omit<EnvironmentTheme, "id" | "name">;

export const ASCII_CROWN = {
  ...DARK_ASCII,
  id: "ascii-crown",
  name: "ASCII Crown",
} as const satisfies EnvironmentTheme;

export const ASCII_RIBBONS = {
  ...DARK_ASCII,
  id: "ascii-ribbons",
  name: "ASCII Ribbons",
} as const satisfies EnvironmentTheme;

export const ASCII_GALAXY = {
  ...DARK_ASCII,
  id: "ascii-galaxy",
  name: "ASCII Galaxy",
} as const satisfies EnvironmentTheme;

export const ASCII_WHISKEY = {
  ...DARK_ASCII,
  id: "ascii-whiskey",
  name: "ASCII Whiskey",
} as const satisfies EnvironmentTheme;

export const ASCII_ASTA = {
  ...DARK_ASCII,
  id: "ascii-asta",
  name: "ASCII Asta",
  variants: {
    light: {
      canvas: "#f4f5f7",
      toolbar: "#f4f5f7",
      chrome: "#eceef1",
      sidebar: "#eceef1",
      surface: "#ffffff",
      surfaceRaised: "#ffffff",
      surfaceOverlay: "#ffffff",
      toolbarControl: "#ffffff",
      messageSurface: "#ffffff",
      sidebarControlSurface: "#ffffff",
      terminalBackground: "#ffffff",
      text: "#17191e",
      toolbarForeground: "#17191e",
      toolbarControlForeground: "#17191e",
      secondaryForeground: "#17191e",
      messageForeground: "#17191e",
      messageActionForeground: "#ffffff",
      codeForeground: "#17191e",
      sidebarForeground: "#17191e",
      terminalForeground: "#17191e",
      terminalCursor: "#17191e",
      accentSurfaceForeground: "#17191e",
      searchMatchForeground: "#17191e",
      searchMatchActiveForeground: "#17191e",
      textMuted: "#555a64",
      mutedForeground: "#555a64",
      secondaryLabel: "#555a64",
      iconMuted: "#555a64",
      sidebarMutedForeground: "#555a64",
      placeholder: "#666b75",
      border: "#d3d6dc",
      toolbarBorder: "#d3d6dc",
      sidebarBorder: "#d3d6dc",
      input: "#d3d6dc",
      terminalSelection: "#d3d6dc",
      toolbarControlHover: "#e2e4e9",
      messageActionHover: "#3c414d",
      sidebarRowHover: "#e2e4e9",
      secondary: "#e2e4e9",
      accentSurface: "#e2e4e9",
      muted: "#eceef1",
      messageAction: "#2b2f38",
      codeBackground: "#eceef1",
      sidebarRowActive: "#d9dce2",
      sidebarRowSelected: "#d9dce2",
      accent: "#2b2f38",
      accentForeground: "#ffffff",
      focus: "#6b717d",
      searchMatchBackground: "#f3e3a1",
      searchMatchActiveBackground: "#e9c84a",
      terminalScrollbar: "#b9bdc6",
      terminalScrollbarHover: "#9a9fa9",
    },
  },
  css: DARK_BACKDROP_CSS + LIGHT_BACKDROP_CSS,
} as const satisfies EnvironmentTheme;

/** `ThemeDotBackground` draws these on a canvas, so there is no picture file. */
const DOTS = {
  ...DARK_ASCII,
  css: `:root.dark { --theme-background-image: none; }${DARK_BACKDROP_CSS}`,
} as const;
export const DOT_THEMES = [
  { ...DOTS, id: "dots-waves", name: "Dots Waves" },
  { ...DOTS, id: "dots-aurora", name: "Dots Aurora" },
  { ...DOTS, id: "dots-spiral", name: "Dots Spiral" },
  { ...DOTS, id: "dots-jackfruit", name: "Dots Jackfruit" },
  { ...DOTS, id: "dots-dog", name: "Dots Dog" },
] as const satisfies ReadonlyArray<EnvironmentTheme>;

const BACKGROUNDS: Readonly<Record<string, Readonly<Record<ThemeAppearance, string>>>> = {
  [ASCII_CROWN.id]: { dark: crownBackground, light: crownBackground },
  [ASCII_ASTA.id]: { dark: astaBackground, light: astaLightBackground },
  [ASCII_RIBBONS.id]: { dark: ribbonsBackground, light: ribbonsBackground },
  [ASCII_GALAXY.id]: { dark: galaxyBackground, light: galaxyBackground },
  [ASCII_WHISKEY.id]: { dark: whiskeyBackground, light: whiskeyBackground },
};

/** The picture that ships with a built-in theme. */
export function builtInThemeBackground(
  themeId: string | undefined,
  appearance: ThemeAppearance,
): string | null {
  return themeId === undefined ? null : (BACKGROUNDS[themeId]?.[appearance] ?? null);
}
