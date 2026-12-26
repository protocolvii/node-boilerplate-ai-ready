export async function registerRoutes(app) {
  app.get('/health/live', async () => ({ status: 'ok' }));
}
