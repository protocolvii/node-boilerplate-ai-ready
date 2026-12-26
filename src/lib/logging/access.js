import Fastify from 'fastify';

// 路由解析失败也会进入 incomingRequest，但不会执行 onRequest。
export class AccessController extends Fastify.LogController {
  constructor() {
    super({ disableRequestLogging: true, requestIdLogLabel: 'request_id' });
  }
  incomingRequest(request, reply) {
    const start = performance.now();
    reply.header('X-Request-Id', request.id);
    const response = reply.raw;
    const socket = request.raw.socket;
    const timeout = () => finish(408, '连接超时');
    const complete = () => finish(response.statusCode, '请求完成');
    const abort = () => finish(499, '连接中断');
    function finish(status, message) {
      response.off('finish', complete);
      response.off('close', abort);
      socket.off('timeout', timeout);
      request.log.info(
        {
          category: 'access',
          http: {
            method: request.method,
            route: request.is404 ? '[unmatched]' : request.routeOptions.url,
            status_code: status,
            duration_ms: performance.now() - start,
            client_ip: request.ip
          }
        },
        message
      );
    }
    response.once('finish', complete);
    response.once('close', abort);
    socket.once('timeout', timeout);
  }
}
