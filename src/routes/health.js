export function registerHealthRoutes(app) {
  app.get('/health/live', async () => ({ status: 'ok' }));
}
