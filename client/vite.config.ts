import { defineConfig, type UserConfig } from "vite";
import react from "@vitejs/plugin-react";

export const config = {
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
} satisfies UserConfig;

export default defineConfig(config);
