#!/bin/sh
set -eu
# PM2 的 JSON 配置不展开环境变量。仅写入实例数，保留只读模板。
node -e '
const { loadConfig } = require("./src/config.js")
const { createLogger } = require("./src/lib/logging/index.js")
let log
try {
  log = loadConfig().log
} catch (error) {
  console.error("启动失败：" + error.message)
  process.exit(1)
}
const config = require("./process.prod.json")
const workers = process.env.WEB_CONCURRENCY ?? String(require("node:os").availableParallelism())
if (!/^[1-9][0-9]{0,2}$/.test(workers) || Number(process.env.APP__SHUTDOWN_TIMEOUT) > 12000) {
  console.error("请检查 WEB_CONCURRENCY 和 APP__SHUTDOWN_TIMEOUT")
  process.exit(1)
}
config.apps[0].instances = Number(workers)
require("node:fs").writeFileSync("/home/node/process.prod.json", JSON.stringify(config))
createLogger(log, process.stdout).info({category:"system",data:{workers:Number(workers)}},"启动 PM2 集群")
'
exec node_modules/.bin/pm2-runtime start /home/node/process.prod.json >&2
