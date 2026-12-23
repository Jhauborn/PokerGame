import { afterEach, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  ClientToServerEvents,
  RoomJoinData,
  RoomView,
  ServerToClientEvents
} from '@pokergame/shared';
import { createPokerServer, type PokerServerBundle } from '../../index.js';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function emitWithAck<T>(
  socket: ClientSocket,
  event: keyof ClientToServerEvents,
  payload?: unknown
): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    const callback = (res: AckResponse<T>) => resolve(res);
    if (payload === undefined) {
      (socket as unknown as { emit: (e: string, cb: unknown) => void }).emit(
        event,
        callback
      );
    } else {
      (
        socket as unknown as { emit: (e: string, p: unknown, cb: unknown) => void }
      ).emit(event, payload, callback);
    }
  });
}

describe('socket.io real-time room & reconnect integration', () => {
  let serverBundle: PokerServerBundle | null = null;
  const openSockets: ClientSocket[] = [];

  afterEach(async () => {
    for (const s of openSockets) {
      s.disconnect();
    }
    openSockets.length = 0;
    if (serverBundle) {
      await serverBundle.close();
      serverBundle = null;
    }
  });

  async function bootServer(): Promise<string> {
    serverBundle = createPokerServer();
    await new Promise<void>((resolve) => {
      serverBundle!.httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = serverBundle.httpServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral port');
    }
    return `http://127.0.0.1:${addr.port}`;
  }

  function connectClient(url: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const client: ClientSocket = createClient(url, {
        transports: ['websocket'],
        reconnection: false
      });
      openSockets.push(client);
      client.once('connect', () => resolve(client));
      client.once('connect_error', reject);
    });
  }

  it('isolates opponent hole cards, completes a hand, and recovers full snapshot on reconnect', async () => {
    const url = await bootServer();
    const alice = await connectClient(url);
    const bob = await connectClient(url);

    let aliceView: RoomView | null = null;
    let bobView: RoomView | null = null;
    alice.on('room:state', (v) => {
      aliceView = v;
    });
    bob.on('room:state', (v) => {
      bobView = v;
    });

    const createRes = await emitWithAck<RoomJoinData>(alice, 'room:create', {
      nickname: 'Alice',
      sessionToken: 'token-alice-123456'
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const roomCode = createRes.data.roomCode;
    expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);

    const joinRes = await emitWithAck<RoomJoinData>(bob, 'room:join', {
      roomCode,
      nickname: 'Bob',
      sessionToken: 'token-bob-123456'
    });
    expect(joinRes.ok).toBe(true);

    // Start hand
    const startRes = await emitWithAck<null>(alice, 'game:start');
    expect(startRes.ok).toBe(true);

    // Allow room:state broadcasts to arrive
    await new Promise((r) => setTimeout(r, 30));
    expect(aliceView).not.toBeNull();
    expect(bobView).not.toBeNull();

    // Strict information isolation: each player sees ONLY their own 2 hole cards
    expect(aliceView!.myHoleCards).toHaveLength(2);
    expect(bobView!.myHoleCards).toHaveLength(2);
    expect(aliceView!.players.every((p) => p.revealedCards === null)).toBe(true);
    expect(bobView!.players.every((p) => p.revealedCards === null)).toBe(true);
    expect(aliceView!.myHoleCards).not.toEqual(bobView!.myHoleCards);

    const savedAliceCards = aliceView!.myHoleCards;

    // Simulate Alice disconnecting (page refresh / switch to WeChat)
    alice.disconnect();
    await new Promise((r) => setTimeout(r, 30));

    // Bob sees Alice as disconnected, still seated
    const aliceInBobView = bobView!.players.find((p) => p.nickname === 'Alice');
    expect(aliceInBobView?.connected).toBe(false);

    // Alice reconnects on a brand new socket using sessionToken
    const aliceReconnected = await connectClient(url);
    const reconRes = await emitWithAck<RoomJoinData>(
      aliceReconnected,
      'room:reconnect',
      {
        roomCode,
        sessionToken: 'token-alice-123456'
      }
    );
    expect(reconRes.ok).toBe(true);
    if (!reconRes.ok) return;

    // Hole cards and allowed actions restored seamlessly!
    expect(reconRes.data.view.myHoleCards).toEqual(savedAliceCards);
    expect(reconRes.data.view.actingPlayerId).toBe(reconRes.data.playerId);
    expect(reconRes.data.view.myAllowedActions?.canCall).toBe(true);

    // Finish hand by Alice folding -> Bob wins pot
    const foldRes = await emitWithAck<null>(aliceReconnected, 'game:action', {
      type: 'fold'
    });
    expect(foldRes.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 30));

    expect(bobView!.phase).toBe('showdown');
    expect(bobView!.showdown?.byFold).toBe(true);
    expect(bobView!.showdown?.totalWonByPlayer[bobView!.selfId]).toBe(30);
  });

  it('plays multi-hand 3-player flow with showdown, all-in, rebuy, and config update', async () => {
    const url = await bootServer();
    const p1 = await connectClient(url);
    const p2 = await connectClient(url);
    const p3 = await connectClient(url);

    const views = new Map<string, RoomView>();
    p1.on('room:state', (v) => views.set('p1', v));
    p2.on('room:state', (v) => views.set('p2', v));
    p3.on('room:state', (v) => views.set('p3', v));

    const createRes = await emitWithAck<RoomJoinData>(p1, 'room:create', {
      nickname: 'Player1',
      sessionToken: 'token-p1-abcdef12',
      config: { startingChips: 200, smallBlind: 10, bigBlind: 20 }
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const roomCode = createRes.data.roomCode;

    expect(
      (
        await emitWithAck<RoomJoinData>(p2, 'room:join', {
          roomCode,
          nickname: 'Player2',
          sessionToken: 'token-p2-abcdef12'
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await emitWithAck<RoomJoinData>(p3, 'room:join', {
          roomCode,
          nickname: 'Player3',
          sessionToken: 'token-p3-abcdef12'
        })
      ).ok
    ).toBe(true);

    // Host updates config before first hand -> applies immediately
    const cfgRes = await emitWithAck(p1, 'room:update_config', {
      config: { startingChips: 300, smallBlind: 10, bigBlind: 20 }
    });
    expect(cfgRes.ok).toBe(true);

    // Start Hand 1
    expect((await emitWithAck<null>(p1, 'game:start')).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 30));

    // All three players go all-in in acting order
    const socketsById = new Map<string, ClientSocket>();
    const v1 = views.get('p1')!;
    for (const p of v1.players) {
      if (p.nickname === 'Player1') socketsById.set(p.id, p1);
      if (p.nickname === 'Player2') socketsById.set(p.id, p2);
      if (p.nickname === 'Player3') socketsById.set(p.id, p3);
    }

    for (let step = 0; step < 6; step += 1) {
      const current = views.get('p1')!;
      if (current.phase === 'showdown') break;
      const actorId = current.actingPlayerId!;
      const actorSocket = socketsById.get(actorId)!;
      const res = await emitWithAck<null>(actorSocket, 'game:action', {
        type: 'allin'
      });
      expect(res.ok).toBe(true);
      await new Promise((r) => setTimeout(r, 20));
    }

    const afterShowdown = views.get('p1')!;
    expect(afterShowdown.phase).toBe('showdown');
    expect(afterShowdown.communityCards).toHaveLength(5);
    expect(afterShowdown.showdown?.byFold).toBe(false);
    expect(afterShowdown.showdown?.revealedHands).toHaveLength(3);

    // Strict chip conservation: 3 * 300 = 900
    const totalChips = afterShowdown.players.reduce((sum, p) => sum + p.chips, 0);
    expect(totalChips).toBe(900);

    // Any busted player rebuys so Hand 2 can start cleanly
    for (const p of afterShowdown.players) {
      if (p.chips === 0) {
        const sock = socketsById.get(p.id)!;
        const rebuyRes = await emitWithAck<{ chips: number }>(sock, 'game:rebuy', {
          amount: 300
        });
        expect(rebuyRes.ok).toBe(true);
      }
    }

    // Start Hand 2
    const nextRes = await emitWithAck<null>(p2, 'game:next_hand');
    expect(nextRes.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 30));
    expect(views.get('p1')!.handNumber).toBe(2);
    expect(views.get('p1')!.phase).toBe('preflop');
  });

  it('supports voluntary card reveal on fold win, sit-out toggle, and host kick', async () => {
    const url = await bootServer();
    const host = await connectClient(url);
    const guest1 = await connectClient(url);
    const guest2 = await connectClient(url);

    let hostView: RoomView | null = null;
    let guest1View: RoomView | null = null;
    let kickedReason: string | null = null;

    host.on('room:state', (v) => {
      hostView = v;
    });
    guest1.on('room:state', (v) => {
      guest1View = v;
    });
    guest2.on('room:kicked', (p) => {
      kickedReason = p.reason;
    });

    const createRes = await emitWithAck<RoomJoinData>(host, 'room:create', {
      nickname: 'Host',
      sessionToken: 'token-host-999999'
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const roomCode = createRes.data.roomCode;

    const g1Join = await emitWithAck<RoomJoinData>(guest1, 'room:join', {
      roomCode,
      nickname: 'Guest1',
      sessionToken: 'token-guest1-999999'
    });
    const g2Join = await emitWithAck<RoomJoinData>(guest2, 'room:join', {
      roomCode,
      nickname: 'Guest2',
      sessionToken: 'token-guest2-999999'
    });
    expect(g1Join.ok && g2Join.ok).toBe(true);
    if (!g1Join.ok || !g2Join.ok) return;

    // Guest2 toggles sit-out before start -> skipped on Hand 1
    const sitRes = await emitWithAck<{ sittingOut: boolean }>(
      guest2,
      'game:toggle_sit_out',
      { sittingOut: true }
    );
    expect(sitRes.ok).toBe(true);

    expect((await emitWithAck<null>(host, 'game:start')).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 30));

    // Host folds -> Guest1 wins by fold and voluntarily shows 1 card
    expect(
      (await emitWithAck<null>(host, 'game:action', { type: 'fold' })).ok
    ).toBe(true);
    await new Promise((r) => setTimeout(r, 30));
    expect(guest1View!.canRevealCards).toBe(true);

    expect(
      (await emitWithAck<null>(guest1, 'game:reveal_cards', { indices: [0] })).ok
    ).toBe(true);
    await new Promise((r) => setTimeout(r, 30));

    // Host sees Guest1's 1st card revealed and 2nd card still hidden (null)
    const g1Public = hostView!.players.find((p) => p.id === g1Join.data.playerId)!;
    expect(g1Public.revealedCards).not.toBeNull();
    expect(g1Public.revealedCards![0]).not.toBeNull();
    expect(g1Public.revealedCards![1]).toBeNull();

    // Host kicks Guest2
    const kickRes = await emitWithAck<null>(host, 'room:kick_player', {
      playerId: g2Join.data.playerId
    });
    expect(kickRes.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 30));

    expect(kickedReason).toBe('你已被房主移出房间');
    expect(hostView!.players.some((p) => p.id === g2Join.data.playerId)).toBe(false);
  });
});
