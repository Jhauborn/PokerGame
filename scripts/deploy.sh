#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-3000}"

echo "==> [1/5] 检查 Node.js 22 LTS 环境..."
NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
  if [ "$NODE_MAJOR" -ge 22 ]; then
    NEED_NODE=0
    echo "    已安装 Node.js $(node -v)"
  fi
fi

if [ "$NEED_NODE" -eq 1 ]; then
  echo "    正在安装 Node.js 22 LTS (国内镜像)..."
  ARCH="$(uname -m)"
  case "$ARCH" in
    x86_64) NODE_ARCH="x64" ;;
    aarch64|arm64) NODE_ARCH="arm64" ;;
    *) echo "不支持的架构: $ARCH"; exit 1 ;;
  esac
  NODE_MIRROR="https://npmmirror.com/mirrors/node/latest-v22.x"
  NODE_TAR="$(curl -fsSL "$NODE_MIRROR/SHASUMS256.txt" | awk "/linux-${NODE_ARCH}\.tar\.xz$/ {print \$2; exit}")"
  TMP_DIR="$(mktemp -d)"
  curl -fSL "$NODE_MIRROR/$NODE_TAR" -o "$TMP_DIR/$NODE_TAR"
  sudo mkdir -p /usr/local/lib/nodejs
  sudo tar -xJf "$TMP_DIR/$NODE_TAR" -C /usr/local/lib/nodejs
  NODE_FOLDER="${NODE_TAR%.tar.xz}"
  sudo ln -sfn "/usr/local/lib/nodejs/$NODE_FOLDER/bin/node" /usr/local/bin/node
  sudo ln -sfn "/usr/local/lib/nodejs/$NODE_FOLDER/bin/npm" /usr/local/bin/npm
  sudo ln -sfn "/usr/local/lib/nodejs/$NODE_FOLDER/bin/npx" /usr/local/bin/npx
  rm -rf "$TMP_DIR"
  echo "    安装完成：Node.js $(node -v) / npm $(npm -v)"
fi

echo "==> [2/5] 配置 npm 国内镜像并检查 PM2..."
npm config set registry https://registry.npmmirror.com
if ! command -v pm2 >/dev/null 2>&1; then
  sudo npm install -g pm2 --registry=https://registry.npmmirror.com
  NPM_BIN_DIR="$(npm prefix -g)/bin"
  if [ -x "$NPM_BIN_DIR/pm2" ]; then
    sudo ln -sfn "$NPM_BIN_DIR/pm2" /usr/local/bin/pm2
  fi
fi
echo "    PM2 版本：$(pm2 -v)"

echo "==> [3/5] 拉取最新代码并安装依赖..."
cd "$APP_DIR"
git pull --ff-only origin main
npm ci

echo "==> [4/5] 构建 shared / server / client..."
npm run build

echo "==> [5/5] 使用 PM2 启动/热重载服务 (PORT=${PORT})..."
PORT="$PORT" pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

sleep 1
echo "==> 健康检查 http://127.0.0.1:${PORT}/health"
curl -fsS "http://127.0.0.1:${PORT}/health"
echo ""
echo "部署成功！手机浏览器访问：http://120.79.138.234:${PORT}"
