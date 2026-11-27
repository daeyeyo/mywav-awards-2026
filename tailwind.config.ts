import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: "#09090D",
        surface: "#121218",
        "surface-elevated": "#181822",
        "surface-muted": "#1E1E2A",
        gold: {
          300: "#F5DF96",
          400: "#E5C358",
          500: "#D4AF37",
          600: "#AA8A24",
        },
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Text"',
          '"SF Pro Display"',
          "var(--font-sans)",
          "var(--font-display)",
          '"MiSans"',
          '"MiSans Latin"',
          "system-ui",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        display: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Display"',
          '"SF Pro Text"',
          "var(--font-display)",
          "var(--font-sans)",
          '"MiSans"',
          '"MiSans Latin"',
          "system-ui",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        body: [
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Text"',
          '"SF Pro Display"',
          "var(--font-sans)",
          "var(--font-display)",
          '"MiSans"',
          '"MiSans Latin"',
          "system-ui",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          '"SF Mono"',
          "SFMono-Regular",
          "var(--font-mono)",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
