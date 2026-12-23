# 每日知识推送（GitHub Actions + ntfy）

每天北京时间 **08:30** 和 **22:00**，从[天行数据](https://www.tianapi.com/)获取六条内容，合并成一条 ntfy 通知推送：

- 十万个为什么
- 健康小提示
- 生活小窍门
- 经典台词
- 英语格言
- 电竞资讯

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

【经典台词】
夏日的么么茶
你不要对我这么好。
Don't be so nice to me.

【英语格言】
Better be blamed by our kith and kin.
宁可让亲人责备。

【电竞资讯】
《Apex英雄》封禁多个开挂者
反作弊措施已奏效。
来源：新浪电竞 · 2021-03-18 16:35
```

经典台词展示台词、英文和来源；英语格言展示英文和中文；电竞资讯展示标题、描述和来源时间。

每次定时任务只发送 **一条** 通知。十万个为什么的部分可以通过参数控制：`TENWHY_TYPEID` 指定分类，`TENWHY_NUM` 指定每次获取的条数，`TENWHY_PAGE` 指定分页页码。

当 `TENWHY_NUM` 大于 1 时，该节会按编号展示多条，条与条之间空一行：

```text
【十万个为什么】
1. 天空为什么是蓝色的？
瑞利散射让蓝光更容易被散射。

2. 为什么会有四季？
地球公转和地轴倾斜共同造成了四季变化。
```

电竞资讯固定使用 `num=10`、`form=1`、`page=1`，每次返回 10 条，按编号展示；返回数据中的描述可能为空，为空时显示「暂无描述」。

为避开 ntfy 的 4096 字节文本上限，正文会控制在 3800 字节以内。超长时裁剪最长段落的正文（通常是「十万个为什么」或「电竞资讯」这一节），并以 `…` 结尾；多条内容会优先从该节末尾截断，其余小节通常保持完整。如果其他段落的正文更长，也会裁剪最长的那一段。

## 定时规则

定时由免费服务 [cron-job.org](https://cron-job.org/) 按北京时间触发，调用 GitHub 的 `workflow_dispatch` API 启动工作流，可直接在 cron-job.org 中选择 `Asia/Shanghai` 时区，无需换算 UTC：

| 北京时间 | cron-job.org 时区 | `inputs.slot` |
| --- | --- | --- |
| 每天 08:30 | `Asia/Shanghai` | `morning` |
| 每天 22:00 | `Asia/Shanghai` | `evening` |

GitHub Actions 本身不再配置 `schedule` 触发器，以避免高峰期延迟数小时或与外部定时重复推送。也可以在 Actions 页面手动触发并选择 `morning` 或 `evening`。

## 部署步骤

### 1. 申请天行数据接口

1. 在天行数据官网注册并登录，在控制台获取 API Key。
2. 分别打开六个接口页面并点击「申请接口」：
   - [十万个为什么](https://www.tianapi.com/apiview/140)
   - [健康小提示](https://www.tianapi.com/apiview/122)
   - [生活小窍门](https://www.tianapi.com/apiview/126)
   - [经典台词](https://www.tianapi.com/apiview/183)
   - [英语格言](https://www.tianapi.com/apiview/255)
   - [电竞资讯](https://www.tianapi.com/apiview/217)
3. 六个接口共用同一个 API Key，但**每个接口都必须单独申请**，否则调用时会返回业务码 `160`。

这些接口属于会员免费类接口。普通会员每天有 100 次调用额度，本项目每天只调用 12 次（2 次推送 × 6 个接口）。电竞资讯接口文档注明仅限内部数据分析和机器学习使用，不得用于终端展示，请自行确认授权范围。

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

工作流只有在默认分支上才会被外部触发。

### 4. 配置 cron-job.org 定时触发

GitHub Actions 自带的 `schedule` 在高峰期可能延迟数小时，因此本项目改用 cron-job.org 准点触发。cron-job.org 免费、无需绑卡，每天 2 次请求远低于其额度。

#### 4.1 创建 GitHub 触发令牌（fine-grained PAT）

cron-job.org 需要一个令牌来调用 GitHub API。按最小权限原则创建：

1. 打开 [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new)。
2. **Token name**：例如 `knowledge-scheduler`。
3. **Resource owner**：选择 `bcshadow`。
4. **Repository access**：选 **Only select repositories**，只勾选 `knowledge`。
5. **Repository permissions**：只把 **Actions** 设为 **Read and write**（Metadata 只读由 GitHub 自动添加，不用改）。
6. **Expiration**：设置一个有效期，到期前记得轮换。
7. 生成后复制 `github_pat_...` 开头的令牌。**它只填到 cron-job.org 的请求头里，不要提交到仓库、聊天或截图。**

这个令牌只能触发 `knowledge` 仓库的 Actions，不能读取你的代码或 Secrets。

#### 4.2 在 cron-job.org 创建两个任务

注册并登录 [cron-job.org](https://cron-job.org/en/)，创建两个任务。两个任务共用 URL 和请求头，仅时间和请求体不同：

- **URL**（两者相同）：
  ```text
  https://api.github.com/repos/bcshadow/knowledge/actions/workflows/daily-push.yml/dispatches
  ```
- **Schedule / 时区**：选 `Asia/Shanghai`
  - 早报任务：每天 `08:30`
  - 晚报任务：每天 `22:00`
- **Advanced → Request method**：`POST`
- **Advanced → Request body**：
  - 早报：`{"ref":"master","inputs":{"slot":"morning"}}`
  - 晚报：`{"ref":"master","inputs":{"slot":"evening"}}`
- **Advanced → Headers**（两者相同）：

  | Header | 值 |
  | --- | --- |
  | `Authorization` | `Bearer ` 后紧接 4.1 生成的令牌（例如 `Bearer github_pat_xxxx`） |
  | `Accept` | `application/vnd.github+json` |
  | `Content-Type` | `application/json` |
  | `X-GitHub-Api-Version` | `2022-11-28` |

- 建议开启失败通知（Failure notification），并可在 cron-job.org 查看每次执行历史和响应。
- 创建后先确认「Next executions」显示的是北京时间 08:30 和 22:00，而不是每小时执行。

如果仓库默认分支不是 `master`，把请求体中的 `ref` 改为对应的分支名。

#### 4.3 验证

1. 在 cron-job.org 对任务执行 **Test run**，执行历史应返回 **HTTP 204**。
2. 打开仓库 **Actions** 页面，应出现由 `workflow_dispatch` 触发的运行记录。
3. 在已订阅的 ntfy 客户端确认收到通知。

首次验证通过后，cron-job.org 会每天按北京时间 08:30 和 22:00 自动触发；GitHub Actions 页面也可以随时手动触发补发。

> 说明：cron-job.org 不能保证毫秒级准点，高峰期可能有几十秒的偏差，但不会再出现 GitHub `schedule` 那样延迟数小时的情况。GitHub 收到触发后启动 runner 还需十几秒。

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

- 六个接口按「十万个为什么 → 健康小提示 → 生活小窍门 → 经典台词 → 英语格言 → 电竞资讯」顺序依次 GET 请求。所有请求都带 `key`；十万个为什么接口会按配置附加 `typeid`、`num`、`page`，电竞资讯接口固定附加 `num=10`、`form=1`、`page=1`；随后校验 HTTP 状态、`code === 200` 和返回字段。
- 六个接口串行调用，相邻请求间隔 500ms，适配免费用户每秒最多 3 次的频率限制，无需拆分 workflow。第一项不等待，某项失败后仍需等待再请求下一项。
- 十万个为什么只返回一条时显示标题和解答；返回多条（`TENWHY_NUM > 1`）时按编号展示，最多 10 条。
- 电竞资讯每条返回 `url` 时，会把协议相对地址（如 `//dj.sina.com.cn/...`）补全为 `https://dj.sina.com.cn/...`，并将标题渲染为可点击的 Markdown 链接；缺失或非 http/https 的地址不会生成链接。ntfy 请求会附带 `Markdown: yes` 头。
- 网络异常、超时、HTTP 429/5xx 和业务码 `130`（请求频率超限）最多尝试 3 次，间隔 1 秒、2 秒；其他业务错误和返回格式错误不重试。
- 某项接口失败时，对应小节显示「暂时获取失败，请稍后再试。」，其余内容照常推送；推送完成后工作流以失败状态结束，便于收到 GitHub 失败提醒。重跑会再次发送通知。
- 六项全部失败时不发送 ntfy，工作流直接失败。
- ntfy 发布失败（如令牌无效、网络错误）时工作流失败，不会静默成功。
- 日志只输出接口名称、错误信息和推送结果，不输出 API Key、ntfy token 或带 `key` 的完整请求地址。

## 常见问题

**十万个为什么参数没有生效或报错**

- 检查 GitHub Variables 名称是否与 `TENWHY_TYPEID`、`TENWHY_NUM`、`TENWHY_PAGE` 完全一致，值必须是纯数字。
- 三个参数只传给「十万个为什么」接口；`TENWHY_TYPEID=0` 等同于未设置，不会随请求发送。
- 参数不合法时脚本会直接失败并输出对应变量名，例如 `TENWHY_NUM 必须是 1-10 的整数`，修正后重跑即可。

**天行数据返回业务错误**

- `160`：还没有申请对应的接口，请到六个接口页面分别点击「申请接口」。
- `130`：请求频率超过限制，脚本会自动等待 1 秒、2 秒重试；如果仍失败，检查是否有其他任务共用同一个 API Key。
- `150`：接口可用次数不足或额度用完。
- `230` / `240`：API Key 无效或缺失，检查 `TIANAPI_KEY` 是否填写正确。
- `140`：接口或密钥没有权限，检查控制台中的接口状态。

**收不到 ntfy 通知**

- 检查 Actions 日志是否提示缺少环境变量。
- 检查订阅的服务器和 topic 是否与配置一致，公共 topic 区分大小写。
- 返回 HTTP 401/403 时，检查 `NTFY_TOKEN` 是否有对应 topic 的发布权限，并确认服务地址正确。

**cron-job.org 触发失败（不是 204）**

- `401` / `403`：检查 fine-grained PAT 是否有效、是否过期、是否只授权了 `knowledge` 仓库且具备 **Actions: Read and write**；`Authorization` 头必须是 `Bearer ` 加令牌，注意中间有空格。
- `404`：检查 URL 中的仓库名 `bcshadow/knowledge` 和工作流文件名 `daily-push.yml`。
- `422`：检查请求体 JSON 格式，以及 `inputs.slot` 是否为 `morning` 或 `evening`。
- 令牌泄露或需要停用定时：删除 GitHub 上的 fine-grained PAT，或关闭 cron-job.org 的两个任务即可。cron-job.org 连续失败超过 25 次会自动停用任务。

**定时推送时间有偏差**

cron-job.org 在高峰期可能有几十秒偏差，GitHub 启动 runner 还需十几秒，因此不能保证精确到秒。如果某次漏发，可以在 Actions 页面手动触发对应时段补发。

## 项目结构

```text
.github/workflows/daily-push.yml  # workflow_dispatch 触发与早晚推送步骤
src/tianapi.js                    # 六个接口的 GET 请求、参数附加、校验与重试
src/message.js                    # 北京时间标题、多条编号、正文拼装与 3800 字节裁剪
src/ntfy.js                       # ntfy JSON 发布与可选 Bearer 鉴权
src/index.js                      # 读取配置（含 TENWHY_* 参数）、流程编排与 CLI 入口
test/                             # node:test 单元测试
.env.example                      # 本地环境变量示例
```
