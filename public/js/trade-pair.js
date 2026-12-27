export function pairAfterCoinTap(currentPair, tapped, openCount) {
  if (Number(openCount) > 0) return currentPair;
  return tapped || currentPair;
}
