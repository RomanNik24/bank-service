import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 15000,
  use: { baseURL: "http://127.0.0.1:58101" },
  webServer: [
    {
      command:
        "npm run build && npx vite preview --host 127.0.0.1 --port 58101 --strictPort",
      env: { BANK_PROXY: "http://127.0.0.1:58100" },
      url: "http://127.0.0.1:58101",
    },
  ],
});
