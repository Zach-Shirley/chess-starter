// EXAMPLE: a new win condition. King of the Hill: normal chess, and a king that reaches one of
// the four centre squares wins on the spot. Shows `outcome`, `turnPrompt` and wrapping
// `evaluate` so the bot understands the new goal.
import { defineVariant, opponentOf, playerName, type Square } from "../../engine";

const HILL: Square[] = [
  { row: 3, col: 3 },
  { row: 3, col: 4 },
  { row: 4, col: 3 },
  { row: 4, col: 4 }
];
const onHill = (square: Square | null) => Boolean(square && HILL.some((hill) => hill.row === square.row && hill.col === square.col));

export const kingOfTheHill = defineVariant({
  id: "king-of-the-hill",
  name: "King of the Hill",
  tagline: "Example variant",
  summary: "Chess, plus a second way to win: march your king onto one of the four centre squares.",
  rules: [{ title: "The hill", text: "A king that reaches d4, e4, d5 or e5 wins immediately. Checkmate still wins too." }],

  outcome(state, context, std) {
    // Only the player who just moved can have arrived on the hill.
    const mover = opponentOf(state.currentPlayer);
    if (onHill(std.findRoyal(state, mover))) {
      return { winner: mover, reason: "hill", message: `${playerName(mover)}'s king took the hill` };
    }
    return std.outcome(state, context);
  },

  turnPrompt(state, std) {
    return std.isInCheck(state, state.currentPlayer) ? null : `${playerName(state.currentPlayer)} to move. Race for the centre.`;
  },

  evaluate(state, me, std) {
    // Standard evaluation plus a pull toward the centre for each king.
    const distance = (player: typeof me) => {
      const king = std.findRoyal(state, player);
      if (!king) return 8;
      return Math.min(...HILL.map((hill) => Math.max(Math.abs(hill.row - king.row), Math.abs(hill.col - king.col))));
    };
    return std.evaluate(state, me) + (distance(opponentOf(me)) - distance(me)) * 40;
  }
});
