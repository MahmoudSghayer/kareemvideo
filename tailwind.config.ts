import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./providers/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        base: "#08090C",
        panel: "#0A0B0F",
        card: "#0B0D11",
        input: "#0E1015",
        "input-hover": "#0F1218",
        ink: "#F2EFE8",
        body: "#B6BAC2",
        muted: "#9AA0AA",
        mono: "#8A8F98",
        faint: "#6B7079",
        orange: "#FF6A2C",
        "orange-light": "#FFB07A",
        teal: "#33CFD6",
        "teal-light": "#8FE8EC",
        success: "#4ADE80",
        paper: "#EFEAE0",
        danger: "#FF6B6B",
      },
      fontFamily: {
        anton: ["var(--font-anton)", "sans-serif"],
        archivo: ["var(--font-archivo)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      transitionTimingFunction: {
        cine: "cubic-bezier(.16,1,.3,1)",
      },
      borderRadius: {
        pill: "100px",
      },
      backgroundImage: {
        brand: "linear-gradient(100deg,#FF6A2C,#FFB07A 42%,#33CFD6)",
        cta: "linear-gradient(180deg,#FF8240,#F2601F)",
      },
      boxShadow: {
        panel: "0 30px 60px -40px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.04)",
        cta: "0 12px 32px -10px rgba(255,106,44,.6), inset 0 1px 0 rgba(255,255,255,.35)",
        focus: "0 0 0 4px rgba(255,106,44,.16)",
      },
      keyframes: {
        "ka-rec": { "50%": { opacity: ".25" } },
        "ka-spin": { to: { transform: "rotate(360deg)" } },
        "ka-fade": { from: { opacity: "0" } },
        "ka-rise": { from: { opacity: "0", transform: "translateY(10px)" } },
        "ka-slide-left": { from: { transform: "translateX(-104%)" } },
        "ka-slide-right": { from: { transform: "translateX(104%)" } },
        "ka-shake": {
          "20%,60%": { transform: "translateX(-7px)" },
          "40%,80%": { transform: "translateX(7px)" },
        },
        "ka-shimmer": { to: { backgroundPosition: "-200% 0" } },
      },
      animation: {
        "ka-rec": "ka-rec 1.6s ease-in-out infinite",
        "ka-spin": "ka-spin .8s linear infinite",
        "ka-fade": "ka-fade .2s ease both",
        "ka-rise": "ka-rise .25s cubic-bezier(.16,1,.3,1) both",
        "ka-slide-left": "ka-slide-left .25s cubic-bezier(.16,1,.3,1) both",
        "ka-slide-right": "ka-slide-right .25s cubic-bezier(.16,1,.3,1) both",
        "ka-shake": "ka-shake .4s ease",
        "ka-shimmer": "ka-shimmer 1.6s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
