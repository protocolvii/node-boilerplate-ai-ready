import { AppError, codes } from './index.js';

const framework = new Map([
  ['FST_ERR_BAD_URL', codes.PARAM_STRUCTURE_INVALID],
  ['FST_ERR_MAX_PARAM_LENGTH', codes.PARAM_LENGTH_INVALID],
  ['FST_ERR_CTP_INVALID_JSON_BODY', codes.INVALID_JSON],
  ['FST_ERR_CTP_EMPTY_JSON_BODY', codes.PARAM_REQUIRED],
  ['FST_ERR_CTP_BODY_TOO_LARGE', codes.PAYLOAD_TOO_LARGE],
  ['FST_ERR_CTP_INVALID_MEDIA_TYPE', codes.UNSUPPORTED_MEDIA_TYPE]
]);

export function handleError(error, request, reply) {
  const original = error;
  if (!(error instanceof AppError)) {
    const definition = framework.get(error?.code) ?? codes.INTERNAL_ERROR;
    let title = '';
    if (definition === codes.PARAM_REQUIRED)
      title = request.routeOptions.schema?.body?.title ?? '请求体';
    if ([codes.PARAM_STRUCTURE_INVALID, codes.PARAM_LENGTH_INVALID].includes(definition))
      title = '参数';
    error = new AppError(definition, title);
  }
  if (error.statusCode >= 500)
    request.log.error({ err: original, errcode: error.errcode }, '请求处理失败');
  return reply.code(error.statusCode).send({ errcode: error.errcode, errmsg: error.message });
}

export function installErrors(app) {
  app.setErrorHandler(handleError);
  app.setNotFoundHandler(async () => {
    throw new AppError(codes.NOT_FOUND);
  });
}
