import { Anton, Archivo, JetBrains_Mono } from "next/font/google";
import Head from "next/head";
import { ErrorScreen } from "@/components/ErrorScreen";

// Served when a server render fails with no earlier copy to fall back on. The app's layout and
// stylesheet do not reach this page, so it brings its own fonts and base rules.
const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton", display: "swap" });
const archivo = Archivo({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-archivo", display: "swap" });
const mono = JetBrains_Mono({ weight: ["400"], subsets: ["latin"], variable: "--font-mono", display: "swap" });

const BASE_CSS =
  "*{box-sizing:border-box}html{color-scheme:dark}body{margin:0;background:#08090C;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}" +
  "button:focus-visible{outline:2px solid #FF6A2C;outline-offset:3px}";

export default function ServerError() {
  return (
    <div
      className={`${anton.variable} ${archivo.variable} ${mono.variable}`}
      style={{ fontFamily: "var(--font-archivo), system-ui, sans-serif", color: "#F2EFE8" }}
    >
      <Head>
        <title>Dropped frame — Kareem Anis</title>
        <meta name="robots" content="noindex" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#08090C" />
        <style dangerouslySetInnerHTML={{ __html: BASE_CSS }} />
      </Head>
      <ErrorScreen onRetry={() => window.location.reload()} />
    </div>
  );
}
