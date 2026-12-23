# PokerGame 项目开发任务清单（TASKS）

> 按阶段顺序推进；每完成一个阶段，先验证通过再提交代码到 GitHub（`main` 分支）。

---

## Phase 0：本地开发环境与 Monorepo 初始化

- [x] **0.1 安装本地 Node.js 22 LTS**（本机尚未安装 Node.js；国内网络建议使用 `npmmirror` 镜像下载官方签名包并验证 `node -v` / `npm -v`）
- [x] **0.2 初始化 Monorepo 根配置**
  - 创建根 `package.json`（配置 `workspaces: ["shared", "server", "client"]` 及统一脚本 `dev`、`build`、`test`、`start`）
  - 创建根 `tsconfig.base.json`（启用 `strict: true`）
- [x] **0.3 初始化三个子包骨架**
  - `shared/`（TypeScript 公共协议包）
  - `server/`（Express + Socket.IO + tsx + Vitest）
  - `client/`（React + TypeScript + Vite + Tailwind CSS + `vite-plugin-pwa`）
- [x] **验收标准**：本地 `npm install`、`npm run build` 均可正常跑通。

---

## Phase 1：共享协议层（`shared/`）

- [x] **1.1 定义基础扑克牌模型**（`cards.ts`：花色 `Suit`、点数 `Rank`、牌面 `Card`、牌型等级 `HandCategory`）
- [x] **1.2 定义德州扑克领域模型**（`texas-holdem.ts`：房间配置 `RoomConfig`、玩家公开信息 `PublicPlayer`、私密视角 `RoomView`、牌局阶段 `GamePhase`、玩家行动 `PlayerAction`、合法操作提示 `AllowedActions`、摊牌结算 `ShowdownResult`）
- [x] **1.3 定义 Socket.IO 事件契约**（`protocol.ts`：客户端/服务端强类型事件映射与通用 `AckResponse<T>`）
- [x] **验收标准**：`shared` 编译无错误，`server` 和 `client` 均能直接引用类型。

---

## Phase 2：德州扑克核心规则引擎（`server/src/engine/texas-holdem/`）

- [x] **2.1 加密随机牌堆**（`deck.ts`：52 张标准牌生成 + `crypto.randomInt` 洗牌）
- [x] **2.2 牌型评估器**（`evaluator.ts`：从 5~7 张牌中选出最佳 5 张牌，输出可精确比较的分数、牌型中文名称与高亮最佳 5 张牌）
- [x] **2.3 底池与多边池计算器**（`pots.ts`：按筹码层级拆分主池/边池、多人平分底池、奇数筹码顺时针分配）
- [x] **2.4 德州扑克状态机**（`state-machine.ts`）：
  - 2~9 人开局与庄家/盲注轮转（含 2 人 Heads-up 特例）
  - 翻牌前 -> 翻牌 -> 转牌 -> 河牌 -> 摊牌阶段流转
  - 合法操作与最小加注额计算（含短筹码 All-in 边界情况）
  - 全员 All-in 自动连续发完剩余公共牌并结算
  - 其余玩家全弃牌直接获胜结算
- [x] **2.5 编写完备单元测试（Vitest）**：
  - 覆盖全部 10 种牌型及 `A-2-3-4-5` 顺子、踢脚牌比较
  - 覆盖 3 人/4 人不同筹码 All-in 多边池与平分底池
  - 覆盖 2 人单挑盲注顺序、短筹码 All-in 加注权、连续多局庄家轮转
- [x] **验收标准**：`npm test` 全部绿灯通过。

---

## Phase 3：房间管理与 Socket.IO 实时服务（`server/`）

- [x] **3.1 房间管理器**（`room-manager.ts`）：
  - 生成易读 6 位大写字母/数字房号（避开易混淆字符 `O/0/I/1`）
  - 建房、入房、房主转移、修改盲注/筹码、Rebuy 补码、空房定时回收
- [x] **3.2 玩家视角裁剪器**（`player-view.ts`）：
  - 确保摊牌前他人暗牌绝不泄露到客户端
  - 实时计算当前玩家自己的最佳牌型提示（如“两对”“同花听牌/同花”）
- [x] **3.3 Socket.IO 事件处理与断线重连**（`handlers.ts`）：
  - 绑定所有协议事件与完整输入校验
  - 基于 `sessionToken` 实现刷新/切后台断线重连并推送全量快照
- [x] **3.4 单端口生产静态托管**（`index.ts`）：
  - 生产模式下自动托管 `client/dist`，配好 SPA 路由回退与 `/health` 健康检查接口
- [x] **验收标准**：服务端启动无报错，可用测试脚本或双浏览器窗口模拟完整对局与断线重连。

---

## Phase 4：移动端 PWA 前端界面（`client/`）

- [x] **4.1 连接与本地会话层**（`services/socket.ts`、`services/session.ts`）：
  - 自动重连、重连状态提示条、读取 URL `?room=XXXXXX` 自动填入房号
- [x] **4.2 大厅页**（`LobbyPage.tsx`）：
  - 输入昵称、创建房间（可展开调整初始筹码/大小盲注）、输入房号加入
  - 检测到上次未结束房间时提示「一键回到牌桌」
- [x] **4.3 德州扑克牌桌页**（`TablePage.tsx`）：
  - 适配手机竖屏（`100dvh`）的绿色/深色精致椭圆牌桌布局，动态排布 2~9 个座位
  - 清晰展示公共牌、底池总额（及边池明细）、当前轮次高亮、庄家 `D` / `SB` / `BB` 标记、玩家断线状态
  - 自己底牌大尺寸清晰呈现 + 当前已成牌型实时提示
  - 底部单手操作栏：弃牌、过牌/跟注（显示需补金额）、加注滑块 + 快捷倍率（`1/2池`、`2/3池`、`满池`、`All-in`），All-in 防误触二次确认或明确高亮
- [x] **4.4 熟人局配套弹窗与分享**：
  - 顶栏显示房号 + **一键复制邀请链接**（带 `?room=房号`，微信发给朋友点开输入昵称即进房）
  - 摊牌结算横幅/弹窗（高亮获胜牌型与底池去向，支持准备/开始下一手）
  - 输光筹码后快捷 Rebuy 补码按钮、房主设置面板
- [x] **4.5 PWA 配置**：
  - 配置 `manifest.json`（应用名称、主题色、全屏 `standalone` 模式）、应用图标、iOS `apple-mobile-web-app-capable` 元信息
- [x] **验收标准**：手机竖屏（375px）与桌面端均无遮挡错位，完整跑通 2~4 人多局对战。

---

## Phase 5：本地联调、构建验收与推送 GitHub

- [x] **5.1 全量测试与生产构建**：执行 `npm test` 与 `npm run build` 全部通过
- [x] **5.2 本地真机/多标签页端到端验收**：
  - 建房 -> 复制链接加入 -> 完整打完多手牌（含弃牌、摊牌、All-in 边池、Rebuy）
  - 模拟玩家刷新页面/断网重连，确认手牌与行动状态完整恢复
- [x] **5.3 提交并推送至 GitHub**：整理干净提交记录并 `git push origin main`

---

## Phase 6：阿里云服务器部署与好友实测

- [ ] **6.1 阿里云服务器环境准备**（在 `Ubuntu-uoti` 执行）：
  - 安装 Node.js 22 LTS 与 PM2
  - 在 `/home/admin/pokergame` 执行 `git pull`、`npm ci`、`npm run build`
- [ ] **6.2 启动服务与防火墙放行**：
  - 使用 PM2 启动服务并配置开机自启（`pm2 startup` / `pm2 save`）
  - 在阿里云轻量应用服务器控制台「防火墙」放行对应端口（如 `3000` 或 `80`）
- [ ] **6.3 真机公网联调**：
  - 手机通过 `http://120.79.138.234:<端口>` 访问，测试 iOS Safari 与安卓浏览器「添加到主屏幕」及多人联机开打

---

## Backlog（第一版稳定后再按需迭代）

- [ ] **SQLite 战绩持久化**：记录每晚牌局流水、总带入与盈亏排行，服务重启不丢失
- [ ] **局内互动体验**：发牌/筹码/轮到自己提示音效、快捷表情与文字气泡
- [ ] **HTTPS 与自定义域名**：购买域名 + ICP 备案 + Nginx 反向代理 + 免费 SSL 证书
- [ ] **安卓 APK 打包**：引入 Capacitor 封装 `client/dist` 输出安卓安装包
- [ ] **更多扑克玩法**：基于独立引擎接口新增斗地主、炸金花等玩法
