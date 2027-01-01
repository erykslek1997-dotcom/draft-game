/** What the frame of a card and the plate under its PRIME are made of (`finish.css`). In sixty boards of Draw Five seven cards in ten stay
 * paper, and one in fifty is gold. On its own, because the first visit's film shows its cards before the player data is here. */
export const finishOf = (prime: number) => (prime >= 95 ? 'gold' : prime >= 90 ? 'holo' : prime >= 85 ? 'silver' : 'paper');
