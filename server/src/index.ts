import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import {
  SHARED_VERSION,
  type ClientToServerEvents,
  type ServerToClientEvents
} from '@pokergame/shared';
import { SERVER_CONFIG } from './config.js';
import { RoomManager } from './rooms/room-manager.js';
import {
  bindSocketHandlers,
  broadcastRoomState,
  broadcastToast
} from './socket/handlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface PokerServerBundle {
  app: express.Express;
  httpServer: http.Server;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  roomManager: RoomManager;
  close: () => Promise<void>;
}

export function createPokerServer(): PokerServerBundle {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    pingInterval: 10000,
    pingTimeout: 20000
  });

  const roomManager = new RoomManager({
    onRoomUpdated: (room, toastText) => {
      broadcastRoomState(io, room);
      if (toastText) {
        broadcastToast(io, room, toastText, 'warning');
      }
    }
  });

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      version: SHARED_VERSION,
      uptimeSec: Math.floor(process.uptime())
    });
  });

  // Serve client/dist in single-port production mode when built artifacts exist
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  const clientIndexHtml = path.join(clientDistDir, 'index.html');
  if (fs.existsSync(clientIndexHtml)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/socket.io') || req.path === '/health') {
        next();
        return;
      }
      res.sendFile(clientIndexHtml);
    });
  }

  bindSocketHandlers(io, roomManager);

  const cleanupInterval = setInterval(() => {
    roomManager.cleanupExpiredRooms();
  }, 60 * 1000);
  cleanupInterval.unref();

  const close = async () => {
    clearInterval(cleanupInterval);
    roomManager.dispose();
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
  };

  return { app, httpServer, io, roomManager, close };
}

const isMainEntry =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainEntry) {
  const { httpServer } = createPokerServer();
  httpServer.listen(SERVER_CONFIG.port, () => {
    console.log(
      `PokerGame server listening on http://localhost:${SERVER_CONFIG.port}`
    );
  });
}
