import type { Config } from "tailwindcss";

/**
 * Tailwind config kept intentionally minimal.
 * We rely on the default Tailwind v4 theme + utility classes.
 */
const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
};

export default config;
