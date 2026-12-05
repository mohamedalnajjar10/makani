import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests/browser',use:{launchOptions:{executablePath:process.env.CHROME_PATH}}, webServer:['web','admin'].map((name,index)=>({command:'pnpm --filter @makani/'+name+' exec next start -p '+(3100+index),url:'http://127.0.0.1:'+(3100+index)+'/ar',reuseExistingServer:false}))});
