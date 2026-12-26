import { request } from 'node:http';
import { once } from 'node:events';

// 收到 100 Continue 后保留最后一个字节，确保停机时存在真实在途请求。
export async function inflight(url, body = '{}') {
  const req = request(url + '/authorizations', {
    method: 'POST',
    headers: {
      connection: 'close',
      Expect: '100-continue',
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(body)
    }
  });
  const response = once(req, 'response').then(
    ([res]) => {
      res.resume();
      return res.statusCode;
    },
    () => null
  );
  req.flushHeaders();
  await once(req, 'continue');
  req.write(body.slice(0, -1));
  return { req, response };
}
