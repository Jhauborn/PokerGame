# PokerGame 项目规范与架构设计（SPEC）

## 1. 产品定位与边界

- **使用场景**：熟人/好友私密局，不面向公众商业化上架，不涉及真实货币充值或提现。
- **终端形态**：优先 **移动端 PWA 网页版**（iOS / Android 浏览器即开即玩，支持「添加到主屏幕」全屏运行），兼顾桌面浏览器测试；前端保持纯标准 Web 架构，后续如需安卓 `.apk` 或 iOS 包可通过 **Capacitor** 无缝套壳打包。
- **第一版范围（MVP）**：标准无限制德州扑克（No-Limit Texas Hold'em，2~9 人），聚焦：
  1. 创建房间 / 6 位房号与链接邀请
  2. 完整德州扑克流程与严谨结算（含多边池、平分底池）
  3. 手机端断线重连与状态无缝恢复
  4. 熟人局基础体验（自由调盲注/初始筹码、中途入座、补充筹码 Rebuy）
- **暂不纳入第一版**：账号注册/密码系统、公网匹配大厅、真实支付、AI 机器人、重型数据库（MySQL/Redis）。

---

## 2. 技术栈与运行环境

| 层级 | 选型 | 说明 |
| --- | --- | --- |
| 运行时 | Node.js 22 LTS | 前后端统一语言，2核2G 服务器内存占用低 |
| 语言 | TypeScript (`strict: true`) | 编译期约束前后端协议一致 |
| 仓库管理 | npm workspaces Monorepo | `shared` + `server` + `client` 单仓库统一构建部署 |
| 后端服务 | Express + Socket.IO | 同一端口托管静态资源与实时通信，无跨域问题 |
| 测试框架 | Vitest | 重点覆盖德州扑克比牌器、边池结算、状态机 |
| 前端框架 | React + Vite + Tailwind CSS | 移动端响应式牌桌开发效率高、包体轻 |
| PWA 支持 | `vite-plugin-pwa` | 提供 Manifest、图标、全屏启动体验 |
| 生产守护 | PM2 | 单进程常驻、崩溃自动拉起、日志管理 |
| 目标服务器 | 阿里云轻量应用服务器（Ubuntu 24.04, 2C2G） | 华南 1（深圳），已通过 Deploy Key 连接本仓库 |

---

## 3. 目录结构规范

```text
pokergame/
├── docs/
│   ├── SPEC.md
│   └── TASKS.md
├── shared/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts          # 统一导出
│       ├── cards.ts          # 花色、点数、牌面编码类型
│       ├── protocol.ts       # Socket.IO 客户端/服务端事件契约
│       └── texas-holdem.ts   # 房间配置、玩家视图、动作、结算类型
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts          # Express + HTTP + Socket.IO 入口，托管 client/dist
│       ├── config.ts         # 端口、断线超时、默认盲注等配置
│       ├── engine/
│       │   ├── types.ts      # 通用游戏引擎抽象（预留多玩法扩展位）
│       │   └── texas-holdem/
│       │       ├── deck.ts           # crypto.randomInt 加密洗牌
│       │       ├── evaluator.ts      # 7 选 5 最佳牌型评估与比牌
│       │       ├── pots.ts           # 主池与多边池计算与分配
│       │       ├── state-machine.ts  # 牌局状态机（发牌/下注/阶段推进/摊牌）
│       │       └── __tests__/        # 核心规则单元测试
│       ├── rooms/
│       │   ├── room-manager.ts       # 房号生成、建房、进房、清理空房
│       │   └── player-view.ts        # 视角裁剪（严禁下发他人未摊开的底牌）
│       └── socket/
│           └── handlers.ts           # Socket.IO 事件绑定与参数校验
├── client/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── public/               # PWA 图标与静态资源
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── services/
│       │   ├── socket.ts     # Socket.IO 单例与断线自动重连
│       │   └── session.ts    # localStorage 持久化 sessionToken / roomCode / nickname
│       ├── stores/           # 客户端状态管理
│       ├── pages/
│       │   ├── LobbyPage.tsx # 创建房间 / 输入房号加入（支持 URL ?room=XXXXXX）
│       │   └── TablePage.tsx # 德州扑克牌桌主界面
│       └── components/
│           ├── PokerCard.tsx         # 扑克牌正/背面组件
│           ├── PlayerSeat.tsx        # 座位头像、筹码、庄家/盲注标识、状态徽章
│           ├── ActionBar.tsx         # 弃牌/过牌/跟注/加注滑块与快捷倍率
│           ├── ShowdownModal.tsx     # 摊牌与底池分配展示
│           └── RoomSettingsModal.tsx # 房主参数设置与 Rebuy 弹窗
└── package.json
```

---

## 4. 核心架构原则

### 4.1 服务端权威（Server-Authoritative）与信息隔离
1. **所有逻辑在服务端校验**：发牌、是否轮到该玩家、下注额合法性、筹码扣减、胜负结算全部由服务端执行，绝不信任客户端传来的手牌、金额或状态。
2. **视角裁剪（PlayerView）**：服务端向每个 Socket 连接单独生成视图数据：
   - 仅当前玩家能看到自己的 2 张底牌（`holeCards`）。
   - 其他玩家在摊牌（Showdown）前，底牌字段必须置空或替换为牌背数量，**网络包中不得包含他人暗牌**。
3. **加密级随机洗牌**：洗牌必须使用 Node.js 内置 `crypto.randomInt`，禁止使用 `Math.random()`。

### 4.2 游戏引擎与网络层解耦
- `server/src/engine/texas-holdem/` 下的所有文件**禁止导入** `express`、`socket.io` 或任何网络/IO 模块。
- 所有状态变更通过纯方法/确定性输入输出驱动，确保 100% 可单元测试，并方便未来扩展斗地主、炸金花等其他引擎。

### 4.3 全量快照式断线重连
- 玩家首次加入时，客户端在 `localStorage` 中持久化 `{ sessionToken, nickname, lastRoomCode }`。
- 页面刷新、切微信后台或网络波动导致断线时：
  - 服务端保留该玩家座位与当前手牌状态（标记 `connected: false`），不立即踢出房间。
  - 重连后携带 `sessionToken` 和 `roomCode` 触发 `room:reconnect`，服务端验证通过后直接下发**最新完整 `PlayerView` 快照**，客户端无需重放历史事件即可无缝恢复界面。

### 4.4 存储与部署策略
- **第一版存储**：房间与牌局保存在服务端内存中；所有玩家离房超过指定时间（如 30 分钟）自动回收空房，防止内存泄漏。后续如需跨重启保留历史战绩，再引入单文件 SQLite。
- **单进程单端口部署**：生产构建后，`server` 直接通过 `express.static` 托管 `client/dist`，并与 `Socket.IO` 共用同一 HTTP 端口（默认 `3000`，可通过环境变量 `PORT` 配置）。

---

## 5. 德州扑克规则规范（No-Limit Texas Hold'em）

### 5.1 房间与座位
- 支持 **2~9 人**入座，可设置：初始筹码（默认 `1000`）、小盲/大盲（默认 `10 / 20`）、行动倒计时（可选，默认关闭或 `30s` 方便熟人聊天）。
- 第一位建房玩家为房主（`hostId`）；房主离开时自动顺延给下一位在线玩家。
- 牌局进行中新加入的玩家默认为「观战/等待下局」状态，下一手自动入局。
- 筹码归零玩家可在手牌结束后点击「补充筹码（Rebuy）」恢复初始筹码继续参战。

### 5.2 盲注与行动顺序
- **3~9 人常规局**：
  - 庄家位（BTN）每局顺时针移动至下一位有效参战玩家。
  - BTN 左手第 1 位为小盲（SB），第 2 位为大盲（BB）。
  - 翻牌前（Pre-flop）从 BB 左手第 1 位（UTG）开始行动；翻牌后（Flop/Turn/River）从 BTN 左手第 1 位未弃牌玩家开始行动。
- **2 人单挑局（Heads-up 特例，必须正确处理）**：
  - 庄家（BTN）同时兼任小盲（SB），另一位为大盲（BB）。
  - 翻牌前：BTN/SB 先行动。
  - 翻牌后：BB 先行动。

### 5.3 下注与加注规则
- 支持操作：`fold`（弃牌）、`check`（过牌）、`call`（跟注）、`raise`（加注/下注）、`allin`（全下）。
- **最小加注（minRaise）**：
  - 翻牌前首轮最小加注增量至少为 `1 BB`。
  - 后续每次有效加注，最小加注增量为「上一位加注的增量」（例如当前注额 20，A 加注到 60，增量为 40，则 B 至少需加注到 100）。
  - **短筹码全下特例**：若玩家 All-in 总额高于当前最高注，但增量不足一个完整的 `minRaise`，该 All-in 合法生效，但**不重新开启**此前已行动过玩家的加注权（只允许跟注或弃牌）。

### 5.4 牌型比较与边池结算
- **牌型从大到小（10 级）**：
  1. 皇家同花顺（Royal Flush）
  2. 同花顺（Straight Flush，含 `A-2-3-4-5` 最小顺）
  3. 四条（Four of a Kind）
  4. 葫芦（Full House）
  5. 同花（Flush）
  6. 顺子（Straight，含 `A-2-3-4-5`）
  7. 三条（Three of a Kind）
  8. 两对（Two Pair）
  9. 一对（One Pair）
  10. 高牌（High Card）
- **多边池（Side Pots）**：当一名或多名玩家在不同筹码量下 All-in，系统按各玩家本局累计投入层级拆分主池与多个边池；每个底池仅在拥有该池参与资格且未弃牌的玩家之间比牌分配。
- **平分底池（Split Pot）**：若同池多位赢家牌型完全相等，均分该池；除不尽的奇数筹码（odd chips）按庄家左手边顺时针顺序依次发给最靠前的赢家。
- **无人跟注提前结束**：若场上仅剩 1 名未弃牌玩家，直接赢得全部底池且不强制亮出底牌。

---

## 6. Socket.IO 通信协议约定

所有事件名和载荷类型必须在 `shared/src/protocol.ts` 中统一声明。

### 客户端 -> 服务端（均支持 Ack 回调返回 `{ ok, data?, error? }`）
- `room:create`：创建房间（`{ nickname, sessionToken, config? }`）
- `room:join`：加入房间（`{ roomCode, nickname, sessionToken }`）
- `room:reconnect`：断线重连（`{ roomCode, sessionToken }`）
- `room:leave`：主动离开房间
- `room:update_config`：房主修改盲注/初始筹码（仅等待状态或下局生效）
- `game:start`：房主开始牌局
- `game:action`：玩家行动（`{ type: 'fold' | 'check' | 'call' | 'raise' | 'allin', amount?: number }`）
- `game:rebuy`：补充筹码（`{ amount?: number }`）
- `game:next_hand`：进入下一手（或结算展示后自动开下一手）

### 服务端 -> 客户端
- `room:state`：按接收者裁剪后的完整房间与牌局视图（`RoomView`）
- `room:toast`：轻量提示消息（如“某某加入了房间”“某某补充了 1000 筹码”）
- `room:error`：业务错误提示

---

## 7. 开发与代码规范

1. **类型安全**：开启 TypeScript `strict: true`，禁止在 `shared/` 与 `engine/` 中使用 `any`。
2. **命名约定**：
   - 文件名：后端/工具文件用 `kebab-case.ts`，React 组件用 `PascalCase.tsx`。
   - 类型与接口：`PascalCase`；常量：`UPPER_SNAKE_CASE`。
3. **测试门禁**：
   - 修改 `server/src/engine/` 下任何逻辑后，必须运行 `npm test` 并确保全部通过。
   - 推送前必须通过 `npm run build`（前后端 TypeScript 编译 + Vite 生产打包均无报错）。
4. **移动端 UI 规范**：
   - 优先适配 `375px ~ 430px` 手机竖屏单手操作，使用 `100dvh` 避免手机浏览器底部工具栏遮挡操作栏。
   - 关键下注按钮（弃牌 / 过牌 / 跟注 / 加注 / 全下）保持大触控区域与高对比度，防止误点 All-in。
5. **Git 规范**：
   - 提交信息遵循 Conventional Commits：`feat:`、`fix:`、`docs:`、`refactor:`、`test:`、`chore:`。
   - 严禁将 `.env`、私钥、服务器密码提交到仓库。
