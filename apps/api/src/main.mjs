import './observability.mjs';
const {createApp} = await import('./app.mjs');
const app = await createApp();
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT || 3002),'127.0.0.1');
