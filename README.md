# Chess Starter

Standard chess with a cinematic dark board, a bot at three strengths and pass-and-play, built as the base that every Foundry chess variant is copied from.

**Live:** https://chess-starter.vercel.app

**Status:** Finished as a starter (v1.0, 2026-12-03). Complete standard chess; the variant plug points are in use by the first variant builds.

![Home screen](docs/screenshots/home.webp)

![A game against the bot](docs/screenshots/game.webp)

## What it is

- **Full standard chess:** castling, en passant, promotion (with underpromotion), check, checkmate, stalemate, threefold repetition, the fifty-move rule and insufficient material.
- **Play modes:** vs bot (Easy, Medium, Hard) as either colour, and local pass-and-play. Undo, resign, a move list in algebraic notation, material counts.
- **Installable and offline:** a web app manifest and a service worker that precaches the whole game. Works at a domain root and under any sub-path, so the [Foundry Arcade](https://foundry-arcade.vercel.app) can host it at `/play/<slug>/`.
- **Saves the game in progress,** so a reload or an offline restart continues it.
- **A variant API.** Every rule (piece movement, legality, extra per-turn actions, win and draw conditions, hidden information, setup) is a hook on one object, and the bot searches whatever those hooks allow. See [VARIANT_GUIDE.md](VARIANT_GUIDE.md).

## How to play

Pick **Play a Bot** (choose a difficulty and a side) or **Pass & Play**. Tap a piece to see its moves, tap a highlighted square to move. A pawn reaching the last rank asks which piece it becomes. **How to play** on the home screen has the rules.

## Run it locally

```powershell
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # rules, perft, bot and variant-hook tests
npm run build      # type-check and build to dist/ (with the offline service worker)
```

Build for a sub-path (what the Foundry Arcade does): `npx vite build --base=/play/chess-starter/`.

Preview an example variant: `$env:VITE_VARIANT="decoy-moves"; npm run dev` (also `king-of-the-hill`, `grab-bag`).

## How it works

```
src/engine/       rules engine: types, FEN, standard move generation, check rules, draws, notation, evaluation
src/engine/variant.ts   the Variant API: every hook, documented
src/variant/active.ts   the one line that picks which variant the app plays
src/variant/standard.ts standard chess (no overrides)
src/variant/examples/   three example variants that exercise every hook
src/bot.ts        negamax + alpha-beta + quiescence over the engine (runs in a Web Worker)
src/components/   home screen and the game page
src/ui/           board, pieces, dialogs, move list
src/theme/        design tokens and styles (tokens.css holds every colour)
art/              the three.js studio that renders the pieces, board and hero images
```

`createEngine(variant)` binds standard chess to a variant. Each hook the variant leaves out falls back to standard chess, and each hook it writes receives `std`, the standard implementation, so an override can wrap the normal rule. The UI asks `engine.view(state, viewer)` for what to draw, which is how hidden-information variants hide moves.

## Verification

- **Automated (`npm test`, 127 tests):**
  - Perft node counts for six standard positions (start position to depth 4, Kiwipete, and Chess Programming Wiki positions 3 to 6) match the published values.
  - Rules: check and pins, mates, stalemate, every castling condition, en passant (including the rank-pin case), promotion and underpromotion, threefold repetition, the fifty-move rule, insufficient material, resignation, SAN with disambiguation, FEN round trips.
  - Bot: finds mates in one and two, takes hanging pieces, avoids losing its queen, prefers a win to a repetition draw, Hard beats Easy and Medium beats Easy in seeded games, Hard answers within its time budget.
  - Variant hooks: every plug point through the example variants, including bot-vs-bot games in each example and a check that state stays plain JSON.
- **Browser:**
  - `npm run e2e -- <url>` (headless Playwright) plays a full game through the UI against the Hard bot until the game-over dialog, with no console errors. Passed locally and on the live site.
  - `npm run check:offline -- <url>` waits for the service worker, goes offline, reloads, and starts a bot game that still gets replies. Passed on the live site and on a `/play/chess-starter/` sub-path build served like the Foundry Arcade (worker scope, manifest and routes all under the sub-path).
  - An AI browser tester (Claude Sonnet) played a full game on the live site against the Easy bot and won by checkmate in 37 moves, checking castling, undo, the check highlight, the move list, the game-over dialog, the rules dialog and pass-and-play turn order. No console errors were reported. It found one minor quirk: the first click on Home right after closing the rules dialog was ignored once.
  - The hidden-information flow (hand-over screen, ghosts, masked move list, flipped board) was checked in the browser with the decoy example.
- **Not tested:** real phones and tablets, sound on real speakers, installing the app on iOS, long-term offline use.

## Known limitations

- No online multiplayer yet. The engine is ready for a server (plain-JSON state, per-player views); see the guide's last section.
- No clocks, no draw offers, no PGN import or export.
- The bot is a compact JavaScript search: strong for casual play, nowhere near an engine like Stockfish.
- The Hard bot uses about one second per move; on slow devices it searches less deeply.

## Story

Zach is building a family of chess variants for the Foundry Arcade, one repo per variant. Rather than start each one from scratch, this starter pulls the best parts of his three earlier chess repos into one clean base with a single place to change the rules. It was built in one session on 2026-12-03.

What came from where:
- **Remorse Chess:** the two-layer move generator (pseudo-legal moves plus check rules), FEN, SAN, draw rules, the perft and rules test suites, the bot (iterative deepening, alpha-beta, quiescence, piece-square tables), the Web Worker, the synthesized sounds, the board and game UI.
- **Cooldown Chess:** the neutral-lit piece renders, board texture and home-screen images.
- **Knight Checkers:** the original three.js art pipeline and the dark crimson visual language the UI uses.
- New here: the Variant API and engine refactor, the hidden-information view layer and hand-over screen, extra actions and multi-step turns in the UI and bot, saved games, the offline service worker with configurable base path, the example variants, and the guide.

## AI assistance and Zach's role

Built by Claude (Anthropic) coding agents working in Zach's Foundry workflow. Zach set the goal (one reusable starter so variants are cheap), the requirements (full rules, three bot levels, variant plug points, offline install, hub hosting, his visual taste) and the publication standard. The agent wrote the code, tests and docs, and an AI browser tester played the live build.

## Attribution

- Piece, board and home-screen art are original renders from this repo's three.js studio (`art/`).
- Fonts: Inter and Unbounded (SIL Open Font License), bundled via Fontsource.
- Icons: Lucide (ISC License).
- Bot evaluation tables: Tomasz Michniewski's "Simplified Evaluation Function" (Chess Programming Wiki).
- Perft reference counts: Chess Programming Wiki, "Perft Results".

## License

None. All rights reserved; source is public to read.
