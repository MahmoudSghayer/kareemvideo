// The public site's build. The dashboard has its own (tailwind.admin.config.ts), so visitors
// never download its styles.
import type { Config } from "tailwindcss";
import { theme } from "./tailwind.theme";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./providers/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
    "!./app/admin/**",
    "!./components/admin/**",
    "!./lib/admin/**",
  ],
  theme,
  plugins: [],
};

export default config;
