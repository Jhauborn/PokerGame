import { useEffect } from 'react';
import { LobbyPage } from './pages/LobbyPage';
import { TablePage } from './pages/TablePage';
import { unlockAudio } from './services/sound';
import { useGameStore } from './stores/useGameStore';

export default function App() {
  const {
    session,
    connectionStatus,
    roomView,
    toasts,
    busy,
    pushToast,
    createRoom,
    joinRoom,
    reconnectRoom,
    leaveRoom,
    updateConfig,
    startGame,
    nextHand,
    sendAction,
    rebuy,
    revealCards,
    toggleSitOut,
    kickPlayer
  } = useGameStore();

  // Unlock Web Audio API on first user tap/click (required on iOS Safari)
  useEffect(() => {
    const unlock = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  return (
    <>
      {roomView ? (
        <TablePage
          view={roomView}
          connectionStatus={connectionStatus}
          onStartGame={startGame}
          onNextHand={nextHand}
          onAction={sendAction}
          onRebuy={rebuy}
          onRevealCards={revealCards}
          onToggleSitOut={toggleSitOut}
          onKickPlayer={kickPlayer}
          onUpdateConfig={updateConfig}
          onLeaveRoom={leaveRoom}
          onToast={pushToast}
        />
      ) : (
        <LobbyPage
          initialNickname={session.nickname}
          lastRoomCode={session.lastRoomCode}
          connectionStatus={connectionStatus}
          busy={busy}
          onCreateRoom={createRoom}
          onJoinRoom={joinRoom}
          onReconnectLastRoom={(code) => reconnectRoom(code, false)}
        />
      )}

      {/* Floating Toasts */}
      <div className="pointer-events-none fixed left-1/2 top-14 z-50 flex w-full max-w-xs -translate-x-1/2 flex-col items-center gap-1.5 px-3">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-full border px-3.5 py-1.5 text-center text-xs font-semibold shadow-lg backdrop-blur-md ${
              t.tone === 'success'
                ? 'border-emerald-400/50 bg-emerald-950/90 text-emerald-200'
                : t.tone === 'warning'
                  ? 'border-amber-400/50 bg-amber-950/90 text-amber-200'
                  : 'border-white/20 bg-slate-950/90 text-slate-100'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}
