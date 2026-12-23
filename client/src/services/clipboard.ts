import type { RoomView } from '@pokergame/shared';

/**
 * Copies text reliably on both HTTPS (Clipboard API) and plain HTTP IP deployments
 * (e.g. mobile browsers accessing http://120.x.x.x:3000 via textarea fallback).
 */
export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

const RANK_MEDALS = ['🥇', '🥈', '🥉'];

/**
 * Formats a clean WeChat-ready settlement ledger sorted by net P&L descending.
 */
export function formatWeChatSettlementReport(view: RoomView): string {
  const ranked = [...view.players].sort((a, b) => {
    const netA = a.chips - a.totalBuyIn;
    const netB = b.chips - b.totalBuyIn;
    if (netB !== netA) return netB - netA;
    return b.chips - a.chips;
  });

  const totalChips = ranked.reduce((sum, p) => sum + p.chips, 0);
  const totalBuyIn = ranked.reduce((sum, p) => sum + p.totalBuyIn, 0);

  const lines: string[] = [
    `♠️ PokerGame 牌局结算战报`,
    `房间号：${view.roomCode} · 盲注 ${view.config.smallBlind}/${view.config.bigBlind} · 共 ${view.handNumber} 手`,
    `──────────────`
  ];

  ranked.forEach((p, idx) => {
    const net = p.chips - p.totalBuyIn;
    const netStr = net > 0 ? `+${net}` : `${net}`;
    const prefix = RANK_MEDALS[idx] ?? `${idx + 1}.`;
    lines.push(
      `${prefix} ${p.nickname}：${netStr}（当前 ${p.chips} / 带入 ${p.totalBuyIn}）`
    );
  });

  lines.push(`──────────────`);
  lines.push(
    totalChips === totalBuyIn
      ? `总筹码核对：${totalChips} / ${totalBuyIn} ✓`
      : `总筹码：${totalChips} / 总带入：${totalBuyIn}（含局中底池或已离房筹码）`
  );

  return lines.join('\n');
}
