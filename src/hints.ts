// Hint wallet. Hints are the planned in-app purchase, so everything that grants or spends one goes
// through here; a store integration later only needs to replace `requestMoreHints`.

export const HINTS_AT_START = 5;
/** A free hint for every this many puzzles solved for the first time. */
export const FREE_HINT_EVERY = 5;
/** How many the prototype's "Get more hints" button adds (stands in for a purchase). */
export const PROTOTYPE_REFILL = 5;

export interface HintWallet {
  balance: number;
  /** Hints spent, all time. */
  used: number;
  /** Free hints earned from solving. */
  earned: number;
}

export const freshWallet = (): HintWallet => ({ balance: HINTS_AT_START, used: 0, earned: 0 });

/** Called after a first-time solve; returns true if it earned a free hint. */
export function earnForSolve(w: HintWallet, solvedCount: number): boolean {
  const due = Math.floor(solvedCount / FREE_HINT_EVERY);
  if (due > w.earned) { w.balance += due - w.earned; w.earned = due; return true; }
  return false;
}

/**
 * Where a purchase flow will go. In the prototype it simply tops the wallet up.
 * Resolve with the number of hints added (0 if the player backed out).
 */
export async function requestMoreHints(w: HintWallet): Promise<number> {
  w.balance += PROTOTYPE_REFILL;
  return PROTOTYPE_REFILL;
}

/** A rewarded ad earns one hint. */
export const HINTS_PER_AD = 1;
export function earnFromAd(w: HintWallet): number {
  w.balance += HINTS_PER_AD;
  return HINTS_PER_AD;
}
