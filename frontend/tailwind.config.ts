import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        white: "rgb(var(--argus-heading) / <alpha-value>)",
        workstation: {
          bg: "rgb(var(--argus-bg) / <alpha-value>)",
          panel: "rgb(var(--argus-panel) / <alpha-value>)",
          panel2: "rgb(var(--argus-panel2) / <alpha-value>)",
          line: "rgb(var(--argus-line) / <alpha-value>)",
          muted: "rgb(var(--argus-muted) / <alpha-value>)",
          text: "rgb(var(--argus-text) / <alpha-value>)",
          accent: "rgb(var(--argus-accent) / <alpha-value>)",
          amber: "rgb(var(--argus-amber) / <alpha-value>)",
          green: "rgb(var(--argus-green) / <alpha-value>)",
          red: "rgb(var(--argus-red) / <alpha-value>)",
        },
      },
      fontFamily: {
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "Liberation Mono",
          "monospace",
        ],
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
} satisfies Config;
