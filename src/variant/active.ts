// THE ONE PLACE THAT PICKS THE GAME. The app, the bot (including its Web Worker) and the tests
// in tests/active.test.ts all play whatever variant is exported here.
//
// In a variant repo: import your variant and set `export const VARIANT = myVariant;`, then
// delete the EXAMPLES lookup (see VARIANT_GUIDE.md, step 3).
//
// In this starter, the examples can be previewed without editing code:
//   VITE_VARIANT=decoy-moves npm run dev      (PowerShell: $env:VITE_VARIANT="decoy-moves"; npm run dev)
import type { Variant } from "../engine";
import { decoyMoves } from "./examples/decoy-moves";
import { grabBag } from "./examples/grab-bag";
import { kingOfTheHill } from "./examples/king-of-the-hill";
import { standardChess } from "./standard";

export const EXAMPLES: Record<string, Variant> = {
  [standardChess.id]: standardChess,
  [kingOfTheHill.id]: kingOfTheHill,
  [grabBag.id]: grabBag,
  [decoyMoves.id]: decoyMoves
};

const requested = typeof import.meta !== "undefined" ? (import.meta.env?.VITE_VARIANT as string | undefined) : undefined;

export const VARIANT: Variant = (requested && EXAMPLES[requested]) || standardChess;
