import * as service from './service.js';
import { authenticate, authenticateSession, context } from '../../lib/auth/index.js';

export async function current(request) {
  const { id } = await authenticate(request);
  return service.current(context(request), id);
}
export async function changePassword(request, reply) {
  const identity = await authenticateSession(request);
  await service.changePassword(context(request), identity, request.body);
  return reply.code(204).send();
}
