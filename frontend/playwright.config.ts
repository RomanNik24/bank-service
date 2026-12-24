import {defineConfig} from '@playwright/test'
export default defineConfig({testDir:'e2e',timeout:15000,use:{baseURL:'http://127.0.0.1:58101'},webServer:[{command:'uv run --project ../backend python ../scripts/fixtures.py',url:'http://127.0.0.1:58100/api/v1/catalog'},{command:'npm run dev -- --host 127.0.0.1 --port 58101 --strictPort',env:{BANK_PROXY:'http://127.0.0.1:58100'},url:'http://127.0.0.1:58101'}]})

