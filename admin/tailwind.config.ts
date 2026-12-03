import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ocean: {
          primary: "#0F3D56",
          "primary-dark": "#0A2B3D",
          secondary: "#0D9488",
          accent: "#F4A261",
          bg: "#F5F8FA",
          surface: "#FFFFFF",
          text: "#17212A",
          ai: "#7C3AED",
          border: "#E2E8F0",
        },
      },
    },
  },
  plugins: [],
};

export default config;
