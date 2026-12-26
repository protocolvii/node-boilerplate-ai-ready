# 请求校验与错误

域内 `src/api/<域>/schemas.js` 分开导出请求 Schema、序列化声明和仅供测试的响应 Schema。[示例域](../test/fixtures/sample/schemas.js)只在测试注册。通用片段放在 `src/lib/validation/schemas.js`。运行时不读契约。路由禁止注册 `schema.response`。

## 声明与转换

- 在 `schema.params`、`schema.querystring`、`schema.headers` 的 `properties` 直接声明类型，头名用小写。启动时编译转换计划，未声明的请求头原样保留。
- 整数须为安全整数的十进制写法，不接受前导零、小数、正号或空串。布尔值只接受 `true` 和 `false`。字符串保留空白。拒绝重复标量。
- 数组默认用 `ids=1&ids=2`。仅当 `config.serialization.querystring.ids.explode` 为 `false` 时用 `ids=1,2`，不可混用。对象只用一层 `filter[name]=a`，子项限标量。拒绝危险属性名、点号、索引、空括号和混合结构。
- 原始查询串最多 8192 字节、100 对键值、单数组 50 项，超限返回 400005。非法结构返回 400010，类型转换失败返回 400002。
- 声明 `schema.body` 即要求 JSON 请求体。缺失和 JSON 的 `null` 分开处理。必填非空字符串同时声明父级 `required` 和字段 `minLength: 1` 或更大的下限。必填空串返回 400001，非空但不足下限返回 400005。
- 严格校验不转型、不补默认值、不删除字段。禁止额外字段时显式设置 `additionalProperties: false` 或 `unevaluatedProperties: false`。格式仅支持 uuid、date、date-time、email。原生支持 deprecated 和 examples，额外注解仅登记 example 和 x-note。

## 公开错误

字段 `title` 写可公开的中文名称，缺省用「参数」。组合分支原因一致时取具体错误，原因冲突时返回结构错误。已知失败用 `AppError` 和安全文案，内部异常统一返回 500 和 400008。业务对象不存在使用项目码，400007 只用于框架未命中。

[系统码清单](system-error-codes.json)摘录自 handbook/ERROR-CODES.yaml。无契约阶段用 `npm run error-codes:check` 离线核对 15 条定义的名称、号码和 HTTP 状态。鉴权和缓存不可用使用对应系统码。项目级定义见[项目错误码](error-codes.md)。系统码 400000–400999、100403、100404 不可分配给业务。

## 回归矩阵

对照[转换测试](../test/unit/deserialize.test.js)和[HTTP 边界](../test/http/validation.test.js)，为实际字段补正反例。

| 边界                                        | 重点断言                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 缺失、空串、纯空白、null                    | 分别检查必填、长度、业务空白策略和可空声明                                                  |
| 布尔值                                      | query 的 false 可转换，JSON 字符串 "false" 不能充当布尔值                                   |
| 重复 query、非法路径编码、未知字段          | 标量拒绝重复，错误不暴露内部字段路径                                                        |
| 畸形 JSON、超限、媒体类型不支持、未命中路由 | 分别检查 400、413、415、404 与[系统码](system-error-codes.json)，响应不含栈、SQL 或文件路径 |
