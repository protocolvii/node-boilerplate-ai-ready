export const codes = {
  UNAUTHORIZED: { errcode: 100403, http: 401, message: '未登录或凭证无效' },
  FORBIDDEN: { errcode: 100404, http: 403, message: '无访问权限' },
  PARAM_REQUIRED: { errcode: 400001, http: 400, message: '不能为空' },
  PARAM_INVALID: { errcode: 400002, http: 400, message: '类型不正确' },
  PARAM_OUT_OF_RANGE: { errcode: 400003, http: 400, message: '取值不合法' },
  PARAM_FORMAT_INVALID: { errcode: 400004, http: 400, message: '格式不正确' },
  PARAM_LENGTH_INVALID: { errcode: 400005, http: 400, message: '长度或数量不符合要求' },
  INVALID_JSON: { errcode: 400006, http: 400, message: '请求体不是有效 JSON' },
  NOT_FOUND: { errcode: 400007, http: 404, message: '请求目标不存在' },
  INTERNAL_ERROR: { errcode: 400008, http: 500, message: '服务端内部错误' },
  PARAM_UNKNOWN: { errcode: 400009, http: 400, message: '包含未定义字段' },
  PARAM_STRUCTURE_INVALID: { errcode: 400010, http: 400, message: '结构不正确' },
  PAYLOAD_TOO_LARGE: { errcode: 400011, http: 413, message: '请求体过大' },
  UNSUPPORTED_MEDIA_TYPE: { errcode: 400012, http: 415, message: '不支持的媒体类型' },
  SERVICE_UNAVAILABLE: { errcode: 400013, http: 503, message: '服务暂不可用' }
};
