import * as service from './service.js';
import { authenticateSession, context } from '../../lib/auth/index.js';
import { refreshScope } from '../../lib/auth/tokens.js';

export function login(request) {
  return service.login(context(request), request.body);
}
export async function refresh(request) {
  const identity = await authenticateSession(request, refreshScope);
  return service.refresh(context(request), identity);
}
export async function logout(request, reply) {
  const identity = await authenticateSession(request);
  await service.logout(context(request), identity);
  return reply.code(204).send();
}
