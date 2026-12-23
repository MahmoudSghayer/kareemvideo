// Utilities for the dashboard only, pulled in by app/admin/admin.css (@config). Preflight stays
// in the global sheet. A file outside these folders that the dashboard renders must be listed here
// or be covered by the public build.
import type { Config } from "tailwindcss";
import { theme } from "./tailwind.theme";

const config: Config = {
  content: ["./app/admin/**/*.{ts,tsx}", "./components/admin/**/*.{ts,tsx}", "./lib/admin/**/*.{ts,tsx}"],
  theme,
  plugins: [],
};

export default config;
