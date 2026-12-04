// EXAMPLE: movement, capture rules, extra per-turn actions and variant state in one place.
//   - Knights may also step one square orthogonally (wrap std.pieceMoves for one kind).
//   - Kings can never be captured; there is no check (royal: null). Instead you win by moving
//     your king onto the far rank.
//   - Each player may pass once per game (an extra action with its own state in `extra`).
// Nothing here is meant to be a good game; it shows how each hook is written.
import { defineVariant, farRow, findKind, opponentOf, playerName, squareName, ORTHOGONALS, type Player } from "../../engine";

type Extra = { passesLeft: Record<Player, number> };

export const grabBag = defineVariant<Extra>({
  id: "grab-bag",
  name: "Grab Bag",
  tagline: "Example variant",
  summary: "Kings are untouchable and race for the far rank; knights can sidestep; one pass each.",
  pieceNames: { king: "Envoy" },
  pieceLetters: { king: "E" },
  hideStandardRules: true,
  rules: [
    { title: "Envoys", text: "The king is an Envoy: it moves like a king, cannot capture and cannot be captured, but it blocks lines." },
    { title: "Winning", text: "Move your Envoy onto the far rank. There is no check or checkmate." },
    { title: "Sidestep", text: "Knights can also step one square up, down, left or right." },
    { title: "Pass", text: "Once per game, each player may pass instead of moving." }
  ],

  royal: null,
  initExtra: () => ({ passesLeft: { white: 1, black: 1 } }),

  pieceMoves(state, piece, from, std, options) {
    const moves = std.pieceMoves(state, piece, from, options);
    if (piece.kind === "king") return moves.filter((move) => move.captures.length === 0 && !move.castle);
    if (piece.kind !== "knight" || options.tacticalOnly) return moves;
    for (const [dr, dc] of ORTHOGONALS) {
      const to = { row: from.row + dr, col: from.col + dc };
      if (to.row < 0 || to.row > 7 || to.col < 0 || to.col > 7 || state.board[to.row][to.col]) continue;
      moves.push({
        id: `side:${squareName(from)}${squareName(to)}`,
        pieceId: piece.id,
        pieceKind: piece.kind,
        player: piece.player,
        from,
        to,
        captures: [],
        tag: "sidestep"
      });
    }
    return moves;
  },

  canCapture(attacker, target) {
    return target.player !== attacker.player && target.kind !== "king";
  },

  extraActions(state) {
    const player = state.currentPlayer;
    return state.extra.passesLeft[player] > 0 ? [{ id: "pass", player, label: "Pass", description: "Skip this turn (once per game)" }] : [];
  },

  applyAction(state, action) {
    const player = action.player;
    return {
      ...state,
      currentPlayer: opponentOf(player),
      enPassant: null,
      halfmoveClock: state.halfmoveClock + 1,
      fullmoveNumber: state.fullmoveNumber + (player === "black" ? 1 : 0),
      extra: { passesLeft: { ...state.extra.passesLeft, [player]: 0 } }
    };
  },

  positionKeyExtra: (state) => `${state.extra.passesLeft.white}${state.extra.passesLeft.black}`,

  outcome(state, context, std) {
    const mover = opponentOf(state.currentPlayer);
    // royal is null, so std.findRoyal returns null: look the king up directly.
    const envoy = findKind(state.board, mover, "king");
    if (envoy && envoy.row === farRow(mover)) {
      return { winner: mover, reason: "envoy-home", message: `${playerName(mover)}'s Envoy crossed the board` };
    }
    return std.outcome(state, context);
  }
});
