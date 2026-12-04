// EXAMPLE: hidden information and a two-step turn. Each turn you play a real move, then pick a
// decoy. Your opponent sees both as ghosts and does not know which one happened until their
// next turn, when your previous pair is revealed. A move that gives check is never hidden.
//
// Hooks used: legalMoves (the decoy step offers moves from the position before the real move),
// applyMove (keep the same player to move for the decoy step), view (what each player sees),
// hiddenInformation (pass-and-play hand-over screen), botState (the bot guesses, it never
// peeks), botChoice (the bot picks its decoy at random), turnPrompt, positionKeyExtra.
// This is the template for "fake move" variants (see VARIANT_GUIDE.md).
import {
  defineVariant,
  opponentOf,
  playerName,
  type Board,
  type CastlingRights,
  type GameState,
  type Ghost,
  type Move,
  type PieceKind,
  type Player,
  type PlayerView,
  type Square,
  type StdRules
} from "../../engine";

type MoveSketch = { from: Square; to: Square; pieceKind: PieceKind; player: Player; promotion?: PieceKind };
// The position before the real move, enough to offer decoys and to rebuild what the opponent saw.
type Before = { board: Board; castling: CastlingRights; enPassant: Square | null };

type Extra = {
  phase: "move" | "decoy";
  // During the decoy step: the real move just played and the position before it.
  pending: { real: MoveSketch; before: Before } | null;
  // The most recent hidden pair, still unknown to the other player.
  hidden: { by: Player; real: MoveSketch; decoy: MoveSketch; before: Before } | null;
};

const DECOY = "decoy:";
const sketch = (move: Move): MoveSketch => ({ from: move.from, to: move.to, pieceKind: move.pieceKind, player: move.player, promotion: move.promotion });

function beforeState(state: GameState<Extra>, before: Before, player: Player): GameState<Extra> {
  return { ...state, board: before.board, castling: before.castling, enPassant: before.enPassant, currentPlayer: player };
}

function decoyOptions(state: GameState<Extra>, std: StdRules): Move[] {
  const pending = state.extra.pending;
  if (!pending) return [];
  const realId = `${pending.real.from.row}${pending.real.from.col}${pending.real.to.row}${pending.real.to.col}${pending.real.promotion ?? ""}`;
  const start = beforeState(state, pending.before, state.currentPlayer);
  return std
    .legalMoves(start)
    .filter((move) => `${move.from.row}${move.from.col}${move.to.row}${move.to.col}${move.promotion ?? ""}` !== realId)
    // A decoy may not give check: checks are always announced, so a checking decoy would be a lie.
    .filter((move) => !std.isInCheck(std.applyBoardMove(start, move), opponentOf(move.player)))
    .map((move) => ({ ...move, id: DECOY + move.id, tag: "decoy" }));
}

export const decoyMoves = defineVariant<Extra>({
  id: "decoy-moves",
  name: "Decoy Chess",
  tagline: "Example variant",
  summary: "Every move comes with a decoy. Your opponent sees both and has to guess which one is real.",
  hiddenInformation: true,
  rules: [
    { title: "Real and decoy", text: "Play your real move, then pick a decoy: any other legal move from the same position that does not give check." },
    { title: "Memory", text: "Your opponent sees both moves as ghosts. At the start of your next turn the older pair is revealed." },
    { title: "Checks are never hidden", text: "A real move that gives check is shown at once, with no decoy." }
  ],

  initExtra: () => ({ phase: "move", pending: null, hidden: null }),

  legalMoves(state, std, options) {
    if (state.extra.phase === "decoy") return options.tacticalOnly ? [] : decoyOptions(state, std);
    return std.legalMoves(state, state.currentPlayer, options);
  },

  applyMove(state, move, std) {
    const mover = move.player;
    if (state.extra.phase === "decoy") {
      // The decoy never touches the board. Hand the turn over.
      const pending = state.extra.pending!;
      return {
        ...state,
        currentPlayer: opponentOf(mover),
        extra: {
          phase: "move",
          pending: null,
          hidden: { by: mover, real: pending.real, decoy: sketch(move), before: pending.before }
        }
      };
    }
    const next = std.applyBoardMove(state, move);
    const before: Before = { board: state.board, castling: state.castling, enPassant: state.enPassant };
    // Checks are announced: no decoy, nothing hidden.
    if (std.isInCheck(next, opponentOf(mover))) return { ...next, extra: { phase: "move", pending: null, hidden: null } };
    const decoyStep: GameState<Extra> = { ...next, currentPlayer: mover, extra: { phase: "decoy", pending: { real: sketch(move), before }, hidden: null } };
    // No decoy possible (only one legal move): the move is simply revealed.
    if (decoyOptions(decoyStep, std).length === 0) return { ...next, extra: { phase: "move", pending: null, hidden: null } };
    return decoyStep;
  },

  turnPrompt(state) {
    if (state.extra.phase === "decoy") return `${playerName(state.currentPlayer)}: pick a decoy move`;
    return null;
  },

  positionKeyExtra: (state) => state.extra.phase,

  view(state, viewer, std) {
    const full = std.view(state, viewer);
    const extra = state.extra;
    if (viewer === null) return full;

    // The mover choosing a decoy sees the position before the real move, with the real move as a ghost.
    if (extra.phase === "decoy" && extra.pending && viewer === state.currentPlayer) {
      const real = extra.pending.real;
      return {
        ...full,
        board: extra.pending.before.board,
        lastMove: null,
        checkSquare: null,
        ghosts: [{ piece: { player: real.player, kind: real.pieceKind }, from: real.from, to: real.to, label: "Real" }],
        notice: "Your real move is the ghost. Pick a different move as the decoy."
      };
    }

    // The other player while the mover is still choosing: nothing to see yet.
    const hiddenFromViewer = extra.hidden && extra.hidden.by !== viewer ? extra.hidden : null;
    const pendingFromViewer = extra.phase === "decoy" && extra.pending && viewer !== state.currentPlayer ? extra.pending : null;
    const moveLog = full.moveLog.filter((entry) => entry.tag !== "decoy");
    if (pendingFromViewer) {
      return { ...full, board: pendingFromViewer.before.board, lastMove: null, moveLog: moveLog.slice(0, -1), notice: "Your opponent is choosing a decoy." };
    }
    if (!hiddenFromViewer) return { ...full, moveLog };

    const { real, decoy, before } = hiddenFromViewer;
    // Label the two ghosts in board order, so the labels say nothing about which one is real.
    const order = (m: MoveSketch) => m.from.row * 1000 + m.from.col * 100 + m.to.row * 10 + m.to.col;
    const [first, second] = order(real) <= order(decoy) ? [real, decoy] : [decoy, real];
    const asGhost = (m: MoveSketch, label: string): Ghost => ({ piece: { player: m.player, kind: m.pieceKind }, from: m.from, to: m.to, label });
    const ghosts = [asGhost(first, "A"), asGhost(second, "B")];
    const masked = moveLog.map((entry, index) => (index === moveLog.length - 1 ? { ...entry, notation: "?", captured: [] } : entry));
    const view: PlayerView = {
      board: before.board,
      lastMove: null,
      checkSquare: null,
      ghosts,
      moveLog: masked,
      notice: `${playerName(hiddenFromViewer.by)}'s last move is A or B.`,
      // Offer the moves that would be legal in the remembered position; the engine rejects any
      // that are not legal in the real one.
      moves: std.legalMoves({ ...state, board: before.board, castling: before.castling, enPassant: null, currentPlayer: viewer })
    };
    return view;
  },

  // The bot guesses which ghost was real (a coin flip) and searches that world.
  botState(state, me, random, std) {
    const hidden = state.extra.hidden;
    if (!hidden || hidden.by === me) return state;
    if (random() < 0.5) return state;
    const start = beforeState(state, hidden.before, hidden.by);
    const decoyMove = std
      .legalMoves(start)
      .find((m) => m.from.row === hidden.decoy.from.row && m.from.col === hidden.decoy.from.col && m.to.row === hidden.decoy.to.row && m.to.col === hidden.decoy.to.col && m.promotion === hidden.decoy.promotion);
    if (!decoyMove) return state;
    const guessed = std.applyBoardMove(start, decoyMove);
    return { ...guessed, extra: state.extra };
  },

  botChoice(state, _me, random, std) {
    if (state.extra.phase !== "decoy") return null;
    const options = decoyOptions(state, std);
    return options.length ? options[Math.floor(random() * options.length)].id : null;
  }
});
