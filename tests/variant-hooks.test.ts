// Every variant plug point, exercised through the example variants and small inline ones. If you
// change the engine, these tests tell you whether variants still work.
import { describe, expect, it } from "vitest";
import { chooseBotMove } from "../src/bot";
import { createEngine, defineVariant, parseSquare, type GameState, type Variant } from "../src/engine";
import { decoyMoves } from "../src/variant/examples/decoy-moves";
import { grabBag } from "../src/variant/examples/grab-bag";
import { kingOfTheHill } from "../src/variant/examples/king-of-the-hill";

function seeded(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

// Plays a whole game bot against bot and returns the final state, checking every bot choice is legal.
function botGame(variant: Variant, maxPlies: number, seed = 7) {
  const engine = createEngine(variant);
  const random = seeded(seed);
  let state: GameState = engine.createInitialState();
  for (let ply = 0; ply < maxPlies && state.status.phase === "playing"; ply += 1) {
    const id = chooseBotMove(engine, state, ply % 2 ? "easy" : "medium", { random, timeLimitMs: 30 });
    expect(id).not.toBeNull();
    const legal = [...engine.legalMoves(state), ...engine.actions(state)].map((entry) => entry.id);
    expect(legal).toContain(id);
    state = engine.apply(state, id!);
    // State must stay plain JSON (worker messages, saving, a future server).
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  }
  return { engine, state };
}

describe("setup hooks", () => {
  it("startFen and setup decide the opening position", () => {
    const engine = createEngine(
      defineVariant({
        id: "t",
        name: "T",
        startFen: "4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1",
        // Give White an extra queen on d1.
        setup: (state) => {
          const board = state.board.map((row) => row.slice());
          board[7][3] = { id: "white-queen-extra", player: "white", kind: "queen" };
          return { ...state, board };
        }
      })
    );
    const state = engine.createInitialState();
    expect(state.board[7][3]?.kind).toBe("queen");
    expect(state.board.flat().filter(Boolean)).toHaveLength(19);
    // fromFen skips `setup` (it is for new games only).
    expect(engine.fromFen("4k3/8/8/8/8/8/8/4K3 w - - 0 1").board.flat().filter(Boolean)).toHaveLength(2);
  });

  it("initExtra gives every game its variant state", () => {
    const engine = createEngine(grabBag);
    expect(engine.createInitialState().extra).toEqual({ passesLeft: { white: 1, black: 1 } });
    expect(engine.fromFen("4k3/8/8/8/8/8/8/4K3 w - - 0 1").extra).toEqual({ passesLeft: { white: 1, black: 1 } });
  });
});

describe("movement and capture hooks", () => {
  const engine = createEngine(grabBag);

  it("pieceMoves can add moves to one piece kind", () => {
    const state = engine.fromFen("4k3/8/8/8/3N4/8/8/4K3 w - - 0 1");
    const knight = engine.legalMoves(state).filter((move) => move.pieceKind === "knight");
    expect(knight).toHaveLength(8 + 4);
    expect(knight.filter((move) => move.tag === "sidestep").map((move) => move.id).sort()).toEqual(
      ["side:d4c4", "side:d4d3", "side:d4d5", "side:d4e4"].sort()
    );
    const after = engine.apply(state, "side:d4d5");
    expect(after.board[3][3]?.kind).toBe("knight");
    expect(after.moveLog[0].notation).toBe("Nd5");
  });

  it("canCapture makes a piece uncapturable but it still blocks", () => {
    // White rook a2, black envoy (king) d2. The rook cannot take it or pass it.
    const state = engine.fromFen("8/8/8/8/7K/8/R2k4/8 w - - 0 1");
    const rook = engine.legalMoves(state).filter((move) => move.pieceKind === "rook").map((move) => move.id);
    expect(rook).toContain("a2c2");
    expect(rook).not.toContain("a2d2");
    expect(rook).not.toContain("a2e2");
  });

  it("royal: null removes check, so a king may stand next to an attacker", () => {
    const state = engine.fromFen("4k3/8/8/8/8/8/3r4/4K3 w - - 0 1");
    expect(state.status).toMatchObject({ phase: "playing", check: false });
    // The envoy cannot capture, and moving next to the rook is fine.
    const king = engine.legalMoves(state).filter((move) => move.pieceKind === "king").map((move) => move.id);
    expect(king).not.toContain("e1d2");
    expect(king).toContain("e1e2");
  });

  it("pieceNames and pieceLetters rename a piece in notation and UI", () => {
    const state = engine.fromFen("4k3/8/8/8/8/8/8/4K3 w - - 0 1");
    expect(engine.apply(state, "e1e2").moveLog[0].notation).toBe("Ee2");
    expect(engine.pieceName("king")).toBe("Envoy");
  });

  it("isSquareAttacked can be swapped for the exact move-based test", () => {
    // Knights that cannot capture anything: with check rules on, they must not give check.
    const harmlessKnights = createEngine(
      defineVariant({
        id: "t",
        name: "T",
        canCapture: (attacker, target) => attacker.kind !== "knight" && attacker.player !== target.player,
        isSquareAttacked: (state, square, by, std) => std.isSquareAttackedByMoves(state, square, by)
      })
    );
    const state = harmlessKnights.fromFen("4k3/7p/3N4/8/8/8/7P/4K3 b - - 0 1");
    expect(state.status).toMatchObject({ phase: "playing", check: false });
  });
});

describe("legality hooks", () => {
  it("isLegal filters moves (here: pawns may not move two squares)", () => {
    const engine = createEngine(defineVariant({ id: "t", name: "T", isLegal: (state, move, std) => Math.abs(move.from.row - move.to.row) !== 2 || move.pieceKind !== "pawn" ? std.isLegal(state, move) : false }));
    expect(engine.legalMoves(engine.createInitialState())).toHaveLength(12);
  });

  it("legalMoves replaces the whole list (here: captures are compulsory)", () => {
    const engine = createEngine(
      defineVariant({
        id: "t",
        name: "T",
        legalMoves: (state, std, options) => {
          const moves = std.legalMoves(state, state.currentPlayer, options);
          const captures = moves.filter((move) => move.captures.length > 0);
          return captures.length ? captures : moves;
        }
      })
    );
    const state = engine.playSan(engine.createInitialState(), ["e4", "d5"]);
    expect(engine.legalMoves(state).map((move) => move.id)).toEqual(["e4d5"]);
  });
});

describe("extra actions", () => {
  const engine = createEngine(grabBag);

  it("offers, applies and logs an action, and tracks its state", () => {
    const state = engine.createInitialState();
    expect(engine.actions(state).map((action) => action.id)).toEqual(["pass"]);
    const passed = engine.apply(state, "pass");
    expect(passed.currentPlayer).toBe("black");
    expect(passed.extra.passesLeft.white).toBe(0);
    expect(passed.moveLog[0]).toMatchObject({ notation: "Pass", tag: "action", player: "white" });
    // Black still has a pass; White has used theirs.
    expect(engine.actions(passed).map((action) => action.id)).toEqual(["pass"]);
    const both = engine.apply(passed, "pass");
    expect(engine.actions(both)).toEqual([]);
  });

  it("the bot can choose an action when it is best", () => {
    // White's only piece is a king in a corner, every king move walks into nothing useful;
    // the bot should still return something legal, possibly the pass.
    const state = engine.fromFen("4k3/8/8/8/8/8/8/K7 w - - 0 1");
    const id = chooseBotMove(engine, state, "hard", { timeLimitMs: 100, random: seeded(1) });
    expect([...engine.legalMoves(state), ...engine.actions(state)].map((entry) => entry.id)).toContain(id);
  });
});

describe("win and draw hooks", () => {
  it("outcome adds a win condition", () => {
    const engine = createEngine(kingOfTheHill);
    const state = engine.fromFen("4k3/7p/8/8/8/4K3/7P/8 w - - 0 1");
    const won = engine.apply(state, "e3e4");
    expect(won.status).toMatchObject({ phase: "won", winner: "white", reason: "hill" });
  });

  it("the bot sees the new win condition", () => {
    const engine = createEngine(kingOfTheHill);
    const state = engine.fromFen("r3k3/8/8/8/8/4K3/8/7R w - - 0 1");
    expect(["e3d4", "e3e4"]).toContain(chooseBotMove(engine, state, "hard", { random: seeded(3), timeLimitMs: 200 }));
  });

  it("outcome can end the game on a goal square (envoy home)", () => {
    const engine = createEngine(grabBag);
    const state = engine.fromFen("8/4K3/8/8/4k3/8/8/8 w - - 0 1");
    expect(engine.apply(state, "e7e8").status).toMatchObject({ phase: "won", winner: "white", reason: "envoy-home" });
  });

  it("turnPrompt replaces the status line", () => {
    const engine = createEngine(kingOfTheHill);
    expect(engine.createInitialState().status).toMatchObject({ message: "White to move. Race for the centre." });
  });

  it("positionKeyExtra keeps variant state in the repetition key", () => {
    const engine = createEngine(grabBag);
    const state = engine.createInitialState();
    expect(engine.std.positionKey(engine.apply(state, "pass"))).not.toBe(engine.std.positionKey({ ...state, currentPlayer: "black" }));
  });
});

describe("multi-step turns and hidden information (decoy example)", () => {
  const engine = createEngine(decoyMoves);

  it("a real move keeps the same player to move for the decoy step", () => {
    const state = engine.apply(engine.createInitialState(), "e2e4");
    expect(state.currentPlayer).toBe("white");
    expect(state.extra.phase).toBe("decoy");
    const decoys = engine.legalMoves(state);
    expect(decoys.every((move) => move.tag === "decoy" && move.id.startsWith("decoy:"))).toBe(true);
    expect(decoys.map((move) => move.id)).not.toContain("decoy:e2e4");
    expect(decoys).toHaveLength(19);
  });

  it("the decoy never touches the board and hands the turn over", () => {
    const real = engine.apply(engine.createInitialState(), "e2e4");
    const done = engine.apply(real, "decoy:d2d4");
    expect(done.currentPlayer).toBe("black");
    expect(done.board).toEqual(real.board);
    expect(done.board[4][4]?.kind).toBe("pawn");
    expect(done.board[4][3]).toBeNull();
  });

  it("the opponent sees the old board and two ghosts; the mover and observers see the truth", () => {
    const done = engine.apply(engine.apply(engine.createInitialState(), "e2e4"), "decoy:d2d4");
    const black = engine.view(done, "black");
    expect(black.board[6][4]?.kind).toBe("pawn"); // e2 still occupied as far as Black knows
    expect(black.ghosts.map((ghost) => ghost.label)).toEqual(["A", "B"]);
    expect(black.ghosts.map((ghost) => ghost.to).sort((a, b) => a.col - b.col)).toEqual([parseSquare("d4"), parseSquare("e4")]);
    expect(black.moveLog.map((entry) => entry.notation)).toEqual(["?"]);
    expect(black.moves?.length).toBe(20);
    const white = engine.view(done, "white");
    expect(white.ghosts).toEqual([]);
    expect(white.board[4][4]?.kind).toBe("pawn");
    expect(engine.view(done, null).moveLog).toHaveLength(2);
  });

  it("a check is never hidden", () => {
    const state = engine.fromFen("4k3/8/8/8/8/8/8/R3K3 w - - 0 1");
    const checked = engine.apply(state, "a1a8");
    expect(checked.currentPlayer).toBe("black");
    expect(checked.status).toMatchObject({ phase: "playing", check: true });
    expect(engine.view(checked, "black").ghosts).toEqual([]);
  });

  it("the bot plays both steps and never needs to see the truth", () => {
    const { state } = botGame(decoyMoves, 40);
    expect(state.ply).toBeGreaterThan(10);
  });
});

describe("bots play every example to the end or a move cap", () => {
  it.each([kingOfTheHill, grabBag])("%s", (variant) => {
    const { state } = botGame(variant, 60);
    expect(state.ply).toBeGreaterThan(0);
  });
});
