# 每日知识推送（GitHub Actions + ntfy）

每天北京时间 **08:30** 和 **22:00**，从[天行数据](https://www.tianapi.com/)获取三条内容，合并成一条 ntfy 通知推送：

- 十万个为什么
- 健康小提示
- 生活小窍门

项目使用 Node.js 20+、ESM 和内置 `fetch`，没有第三方依赖，不需要构建，也不需要自己的服务器。

## 推送效果

通知标题为 `每日早报 · 12月22日` 或 `每日晚报 · 12月22日`，正文固定按以下顺序排列：

```text
【十万个为什么】
天空为什么是蓝色的？
瑞利散射让蓝光更容易被散射。

【健康小提示】
久坐后起来活动一下。

【生活小窍门】
煮蛋时在水里加一点盐。
```

每次定时任务只发送 **一条** 通知。十万个为什么的部分可以通过参数控制：`TENWHY_TYPEID` 指定分类，`TENWHY_NUM` 指定每次获取的条数，`TENWHY_PAGE` 指定分页页码。

当 `TENWHY_NUM` 大于 1 时，该节会按编号展示多条，条与条之间空一行：

```text
【十万个为什么】
1. 天空为什么是蓝色的？
瑞利散射让蓝光更容易被散射。

2. 为什么会有四季？
地球公转和地轴倾斜共同造成了四季变化。
```

为避开 ntfy 的 4096 字节文本上限，正文会控制在 3800 字节以内。超长时裁剪最长段落的正文（通常是「十万个为什么」这一节），并以 `…` 结尾；多条内容会优先从该节末尾截断，另外两项通常保持完整。如果其他段落的正文更长，也会裁剪最长的那一段。

## 定时规则

GitHub Actions 的 cron 使用 UTC，本项目已按北京时间（UTC+8）换算：

| 北京时间 | cron（UTC） | 执行参数 |
| --- | --- | --- |
| 每天 08:30 | `30 0 * * *` | `morning` |
| 每天 22:00 | `0 14 * * *` | `evening` |

也可以在 Actions 页面手动触发并选择 `morning` 或 `evening`。

## 部署步骤

### 1. 申请天行数据接口

1. 在天行数据官网注册并登录，在控制台获取 API Key。
2. 分别打开三个接口页面并点击「申请接口」：
   - [十万个为什么](https://www.tianapi.com/apiview/140)
   - [健康小提示](https://www.tianapi.com/apiview/122)
   - [生活小窍门](https://www.tianapi.com/apiview/126)
3. 三个接口共用同一个 API Key，但**每个接口都必须单独申请**，否则调用时会返回业务码 `160`。

这三个接口属于会员免费类接口。普通会员每天有 100 次调用额度，本项目每天只调用 6 次（2 次推送 × 3 个接口）。

### 2. 准备 ntfy

1. 在手机或电脑上安装 ntfy 客户端，服务器使用 `https://ntfy.sh`（或你自己的 ntfy 服务）。
2. 选择一个 topic 并订阅。topic 只能包含字母、数字、下划线和连字符，最长 64 个字符。

> 公共 ntfy 服务器上的 topic 相当于密码：任何知道 topic 的人都可以订阅和发布。请使用足够随机的名称，例如 `knowledge-8f3a9c2e1b7d`，不要使用 `daily` 这类容易猜到的名字。

如果使用受保护的 topic 或自建服务，需要在 GitHub 中额外配置 `NTFY_TOKEN`，订阅端也要用对应的账号或令牌认证。

### 3. 配置 GitHub 仓库

将本项目推送到 GitHub 仓库的默认分支，然后进入仓库的 **Settings → Secrets and variables → Actions**，在 **Secrets** 中添加：

| Secret | 必填 | 内容 |
| --- | --- | --- |
| `TIANAPI_KEY` | 是 | 天行数据 API Key |
| `NTFY_TOPIC` | 是 | 订阅用的 ntfy topic |
| `NTFY_TOKEN` | 否 | 受保护 topic 的访问令牌；公共 topic 留空即可 |

在 **Variables** 中添加（均可选）：

| Variable | 必填 | 内容 |
| --- | --- | --- |
| `NTFY_SERVER` | 否 | ntfy 服务地址，不填时默认为 `https://ntfy.sh`；只填服务地址，不要带 topic，也不要在 URL 中写用户名或密码 |
| `TENWHY_TYPEID` | 否 | 十万个为什么分类：`1`-`11`；留空或填 `0` 表示随机 |
| `TENWHY_NUM` | 否 | 每次返回条数：`1`-`10`；留空使用接口默认值 `1`；大于 `1` 时通知按编号展示多条 |
| `TENWHY_PAGE` | 否 | 分页页码：大于等于 `1` 的整数；留空使用接口默认值 `1` |

十万个为什么的三个参数都是可选的：全部留空时，请求只带 `key`，由接口随机返回一条；只有填写后才会随请求发送。GitHub Variables 中留空或删除该变量都视为不传该参数。参数值不合法（例如 `TENWHY_NUM=11` 或 `TENWHY_TYPEID=12`）时，脚本会在启动时直接报错并停止执行，不会静默忽略。

定时工作流只有在默认分支上才会生效。

### 4. 触发验证

1. 打开仓库的 **Actions** 页面，选择「每日知识推送」。
2. 点击 **Run workflow**，选择 `morning` 或 `evening` 后运行。
3. 运行成功后在已订阅的 ntfy 客户端中确认收到通知。

手动验证通过后，两条 cron 会每天自动执行。

## 本地运行

需要 Node.js 20 或更高版本，推荐使用 Node.js 22。如果本机有多个 Node 版本且默认版本较旧（例如 Node 12），请先切换到 22（如 `nvm use 22`）再执行下面命令；`--env-file` 参数需要 Node.js 20.6+。

复制 `.env.example` 为 `.env`：

```bash
cp .env.example .env
```

编辑 `.env`，至少填写 `TIANAPI_KEY` 和 `NTFY_TOPIC`；需要控制十万个为什么的内容时再填写 `TENWHY_TYPEID`、`TENWHY_NUM`、`TENWHY_PAGE`。然后运行：

```bash
node --env-file=.env src/index.js morning
node --env-file=.env src/index.js evening
```

本地运行会真实调用接口并发送通知，建议先订阅一个测试 topic。运行测试不需要安装依赖：

```bash
npm test
```

## 配置项

| 名称 | 位置 | 必填 | 说明 |
| --- | --- | --- | --- |
| `TIANAPI_KEY` | GitHub Secret / 环境变量 | 是 | 天行数据 API Key |
| `NTFY_TOPIC` | GitHub Secret / 环境变量 | 是 | ntfy topic |
| `NTFY_TOKEN` | GitHub Secret / 环境变量 | 否 | 访问令牌；配置后请求会携带 `Authorization: Bearer ...` |
| `NTFY_SERVER` | GitHub Variable / 环境变量 | 否 | ntfy 服务地址，默认 `https://ntfy.sh` |
| `TENWHY_TYPEID` | GitHub Variable / 环境变量 | 否 | 十万个为什么分类 `1`-`11`；留空或填 `0` 表示随机 |
| `TENWHY_NUM` | GitHub Variable / 环境变量 | 否 | 返回条数 `1`-`10`；留空由接口默认返回 1 条 |
| `TENWHY_PAGE` | GitHub Variable / 环境变量 | 否 | 分页页码，正整数；留空由接口默认第 1 页 |

`TENWHY_TYPEID` 分类编号：

| 值 | 分类 | 值 | 分类 |
| --- | --- | --- | --- |
| `1` | 人体奥秘 | `7` | 历史的长河 |
| `2` | 天文地理 | `8` | 文化与艺术 |
| `3` | 军事与交通 | `9` | 国家与体育 |
| `4` | 生物王国 | `10` | 营养与健康 |
| `5` | 数理化之谜 | `11` | 青少儿 |
| `6` | 信息与科技 |  |  |

`.env` 已加入 `.gitignore`，不要把真实密钥提交到仓库。

## 运行行为

- 三个接口按「十万个为什么 → 健康小提示 → 生活小窍门」顺序依次 GET 请求。所有请求都带 `key`，只有十万个为什么接口会按配置附加 `typeid`、`num`、`page`；随后校验 HTTP 状态、`code === 200` 和返回字段。
- 十万个为什么只返回一条时显示标题和解答；返回多条（`TENWHY_NUM > 1`）时按编号展示，最多 10 条。
- 网络异常、超时、HTTP 429/5xx 最多尝试 3 次，间隔 1 秒、2 秒；天行数据的业务错误和返回格式错误不重试。
- 某项接口失败时，对应小节显示「暂时获取失败，请稍后再试。」，其余内容照常推送；推送完成后工作流以失败状态结束，便于收到 GitHub 失败提醒。重跑会再次发送通知。
- 三项全部失败时不发送 ntfy，工作流直接失败。
- ntfy 发布失败（如令牌无效、网络错误）时工作流失败，不会静默成功。
- 日志只输出接口名称、错误信息和推送结果，不输出 API Key、ntfy token 或带 `key` 的完整请求地址。

## 常见问题

**十万个为什么参数没有生效或报错**

- 检查 GitHub Variables 名称是否与 `TENWHY_TYPEID`、`TENWHY_NUM`、`TENWHY_PAGE` 完全一致，值必须是纯数字。
- 三个参数只传给「十万个为什么」接口；`TENWHY_TYPEID=0` 等同于未设置，不会随请求发送。
- 参数不合法时脚本会直接失败并输出对应变量名，例如 `TENWHY_NUM 必须是 1-10 的整数`，修正后重跑即可。

**天行数据返回业务错误**

- `160`：还没有申请对应的接口，请到三个接口页面分别点击「申请接口」。
- `150`：接口可用次数不足或额度用完。
- `230` / `240`：API Key 无效或缺失，检查 `TIANAPI_KEY` 是否填写正确。
- `140`：接口或密钥没有权限，检查控制台中的接口状态。

**收不到 ntfy 通知**

- 检查 Actions 日志是否提示缺少环境变量。
- 检查订阅的服务器和 topic 是否与配置一致，公共 topic 区分大小写。
- 返回 HTTP 401/403 时，检查 `NTFY_TOKEN` 是否有对应 topic 的发布权限，并确认服务地址正确。

**定时推送时间有偏差**

GitHub Actions 的 `schedule` 在高峰期可能延迟数分钟，不能保证精确到分钟。如果以后需要严格准点，需要改用外部调度器调用本项目的脚本或工作流。公共仓库连续 60 天没有仓库活动时，GitHub 可能自动停用定时工作流，重新启用即可。

## 项目结构

```text
.github/workflows/daily-push.yml  # 两条定时 cron、手动触发与推送步骤
src/tianapi.js                    # 三个接口的 GET 请求、参数附加、校验与重试
src/message.js                    # 北京时间标题、多条编号、正文拼装与 3800 字节裁剪
src/ntfy.js                       # ntfy JSON 发布与可选 Bearer 鉴权
src/index.js                      # 读取配置（含 TENWHY_* 参数）、流程编排与 CLI 入口
test/                             # node:test 单元测试
.env.example                      # 本地环境变量示例
```
