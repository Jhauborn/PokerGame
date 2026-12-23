import type { EvaluatedHand, PotAward, SidePotView } from '@pokergame/shared';

export interface PotContributor {
  id: string;
  totalContribution: number;
  folded: boolean;
}

/**
 * Builds main pot and side pots from players' total hand contributions.
 * Conserves 100% of contributed chips and merges adjacent slices that share
 * the exact same set of eligible non-folded players.
 */
export function calculateSidePots(contributors: readonly PotContributor[]): SidePotView[] {
  const positive = contributors.filter((p) => p.totalContribution > 0);
  if (positive.length === 0) {
    return [];
  }

  const levels = Array.from(new Set(positive.map((p) => p.totalContribution))).sort(
    (a, b) => a - b
  );

  const pots: SidePotView[] = [];
  let prevLevel = 0;

  for (const level of levels) {
    const sliceHeight = level - prevLevel;
    const sliceContributors = positive.filter((p) => p.totalContribution >= level);
    const sliceAmount = sliceHeight * sliceContributors.length;
    const eligiblePlayerIds = sliceContributors
      .filter((p) => !p.folded)
      .map((p) => p.id)
      .sort();

    if (sliceAmount > 0) {
      if (eligiblePlayerIds.length === 0) {
        // Fallback if highest contributor folded/left: keep chips conserved in previous pot
        if (pots.length > 0) {
          pots[pots.length - 1].amount += sliceAmount;
        } else {
          const remaining = contributors
            .filter((p) => !p.folded)
            .map((p) => p.id)
            .sort();
          pots.push({ amount: sliceAmount, eligiblePlayerIds: remaining });
        }
      } else {
        const lastPot = pots[pots.length - 1];
        const sameEligible =
          lastPot !== undefined &&
          lastPot.eligiblePlayerIds.length === eligiblePlayerIds.length &&
          lastPot.eligiblePlayerIds.every((id, idx) => id === eligiblePlayerIds[idx]);

        if (sameEligible) {
          lastPot.amount += sliceAmount;
        } else {
          pots.push({ amount: sliceAmount, eligiblePlayerIds });
        }
      }
    }

    prevLevel = level;
  }

  return pots;
}

/**
 * Distributes each main/side pot to the highest-ranked eligible player(s).
 * Odd chips from split pots are distributed +1 at a time in clockwise order
 * starting from the seat immediately left of the dealer button.
 */
export function distributePots(
  pots: readonly SidePotView[],
  evaluations: ReadonlyMap<string, EvaluatedHand>,
  clockwiseOrderFromLeftOfDealer: readonly string[]
): { awards: PotAward[]; totalWonByPlayer: Record<string, number> } {
  const orderIndex = new Map<string, number>();
  clockwiseOrderFromLeftOfDealer.forEach((id, idx) => {
    orderIndex.set(id, idx);
  });

  const awards: PotAward[] = [];
  const totalWonByPlayer: Record<string, number> = {};

  pots.forEach((pot, potIndex) => {
    if (pot.amount <= 0 || pot.eligiblePlayerIds.length === 0) {
      return;
    }

    let winners: string[];
    if (pot.eligiblePlayerIds.length === 1) {
      winners = [pot.eligiblePlayerIds[0]];
    } else {
      let bestScore = -1;
      winners = [];
      for (const id of pot.eligiblePlayerIds) {
        const evalHand = evaluations.get(id);
        if (!evalHand) {
          throw new Error(`Missing evaluated hand for eligible player ${id}`);
        }
        if (evalHand.score > bestScore) {
          bestScore = evalHand.score;
          winners = [id];
        } else if (evalHand.score === bestScore) {
          winners.push(id);
        }
      }
    }

    // Sort winners clockwise starting from immediately left of dealer for odd-chip assignment
    const orderedWinners = [...winners].sort((a, b) => {
      const ia = orderIndex.get(a) ?? Number.MAX_SAFE_INTEGER;
      const ib = orderIndex.get(b) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });

    const baseShare = Math.floor(pot.amount / orderedWinners.length);
    const remainder = pot.amount % orderedWinners.length;
    const payouts: Record<string, number> = {};

    orderedWinners.forEach((winnerId, idx) => {
      const won = baseShare + (idx < remainder ? 1 : 0);
      payouts[winnerId] = won;
      totalWonByPlayer[winnerId] = (totalWonByPlayer[winnerId] ?? 0) + won;
    });

    awards.push({
      potIndex,
      amount: pot.amount,
      winnerIds: orderedWinners,
      payouts
    });
  });

  return { awards, totalWonByPlayer };
}
