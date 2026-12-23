# PokerGame

面向熟人局的实时联机扑克 Web App（PWA），第一版专注实现 **无限制德州扑克（No-Limit Texas Hold'em，2~9 人）**，支持手机浏览器即开即玩、添加到主屏幕全屏体验、断线重连，并预留多扑克玩法引擎与 Capacitor 原生打包扩展能力。

## 技术栈

- **代码组织**：TypeScript Monorepo（`npm workspaces`：`shared` + `server` + `client`）
- **后端**：Node.js 22 LTS + Express + Socket.IO + Vitest
- **前端**：React + TypeScript + Vite + Tailwind CSS + PWA（`vite-plugin-pwa`）
- **部署**：阿里云轻量应用服务器（Ubuntu 24.04，2 vCPU / 2 GiB），PM2 单进程同时托管静态前端与 Socket.IO 实时服务

## 核心文档

- 项目规范与架构设计：[docs/SPEC.md](./docs/SPEC.md)
- 分阶段开发任务清单：[docs/TASKS.md](./docs/TASKS.md)

## 规划目录结构

```text
pokergame/
├── docs/
│   ├── SPEC.md          # 项目规范、架构设计与德州扑克规则约定
│   └── TASKS.md         # 分阶段开发与部署任务清单
├── shared/              # 前后端共享类型与 Socket.IO 事件协议
├── server/              # 后端服务与独立纯逻辑游戏引擎
│   └── src/
│       ├── engine/      # 游戏核心规则引擎（与网络层彻底解耦）
│       ├── rooms/       # 房间管理、座位调度、断线重连
│       └── socket/      # Socket.IO 事件路由与权限校验
├── client/              # React + Vite + Tailwind + PWA 移动端前端
└── package.json         # Monorepo 根配置与统一脚本
```
