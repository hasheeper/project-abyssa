import { z } from "@koma/protocol";
import {
  applyBetAction, chooseLimitedRerollMask, chooseOpponentBet, choosePrivateLocks,
  choosePublicLocks, compareHands, compareLumenPriority, createInitialGame, createNextHand,
  createSide, getBetOptions, getFinalRerollLimit, normalizeOpponentAction, otherSide,
  rankHand, startBetting, type BetAction, type GameState, type Side,
} from "./game";

const side = z.enum(["player", "opponent"]);
const bet = z.enum(["check", "call", "fold", "raise-small", "raise-big"]);
const money = z.int().min(0).max(1000);
const balances = z.strictObject({player: money, opponent: money});
const mask = z.array(z.boolean()).length(5);
const hand = z.strictObject({dice: z.array(z.int().min(1).max(6)).length(5), publicLocked: mask, privateLocked: mask});
export const tableSchema = z.strictObject({
  handNumber: z.int().positive(), dealer: side, turn: side, busy: z.boolean(),
  phase: z.enum(["betting-one", "public-lock", "private-lock", "betting-two", "settled"]),
  player: hand, opponent: hand, bankroll: balances, contribution: balances, pot: money,
  betting: z.strictObject({
    street: z.union([z.literal(1), z.literal(2)]), actor: side, currentBet: money,
    streetContribution: balances, checks: z.int().nonnegative(), raiseUsed: z.boolean(),
    lastAction: z.strictObject({side, action: bet, amount: money}).nullable(),
  }).nullable(),
  folded: side.nullable(), winner: z.enum(["player", "opponent", "tie"]).nullable(),
  lumenPriorityWinner: side.nullable(), settledPot: money, showdownRevealed: z.boolean(),
}).refine(t => t.bankroll.player + t.bankroll.opponent + t.pot === 1000 &&
  t.showdownRevealed === (t.phase === "settled") && !!t.betting === t.phase.startsWith("betting-"));
type Table = z.infer<typeof tableSchema>;
const command = z.discriminatedUnion("type", [
  z.strictObject({type: z.literal("deal")}),
  z.strictObject({type: z.literal("bet"), action: bet}),
  z.strictObject({type: z.literal("toggle"), index: z.int().min(0).max(4)}),
  z.strictObject({type: z.literal("public")}),
  z.strictObject({type: z.literal("private"), reroll: z.boolean()}),
]);

export function tableView(table: Table): GameState {
  const opponent = table.opponent;
  const visible = opponent.dice.map((die, index) => table.showdownRevealed || opponent.publicLocked[index] ? die : 1);
  return {
    ...table, player: {...createSide(table.player.dice), ...table.player},
    opponent: {...createSide(visible), publicLocked: opponent.publicLocked,
      privateLocked: table.showdownRevealed ? opponent.privateLocked : Array(5).fill(false)},
  };
}
function settle(game: GameState) {
  const comparison = compareHands(game.player.dice, game.opponent.dice);
  const priority = comparison === 0 && !game.folded ? compareLumenPriority(game.player, game.opponent) : 0;
  game.lumenPriorityWinner = priority === 0 ? null : priority > 0 ? "player" : "opponent";
  const winner = game.folded ? otherSide(game.folded) : comparison === 0
    ? game.lumenPriorityWinner ?? "tie" : comparison > 0 ? "player" : "opponent";
  if (winner === "tie") {
    const half = Math.floor(game.pot / 2);
    game.bankroll.player += half;
    game.bankroll.opponent += game.pot - half;
  } else game.bankroll[winner] += game.pot;
  game.settledPot = game.pot;
  game.winner = winner;
  game.phase = "settled";
  game.showdownRevealed = true;
  game.betting = null;
  game.pot = 0;
  game.busy = false;
}

function placeBet(game: GameState, actor: Side, action: BetAction) {
  const street = game.betting?.street;
  const result = applyBetAction(game, actor, action);
  if (result.folded || result.streetComplete && street === 2) settle(game);
  else if (result.streetComplete) {
    game.phase = "public-lock";
    game.turn = "player";
    game.betting = null;
  } else if (game.betting?.actor === actor) throw Error("下注不合法");
}

export function playDice(previous: Table | null, payload: unknown, random: () => number): Table {
  const input = command.parse(payload);
  if (!previous && input.type !== "deal") throw Error("尚未开局");
  let game = previous ? structuredClone({...tableView(previous),
    opponent: {...createSide(previous.opponent.dice), ...previous.opponent}}) : createInitialGame();
  function roll(actor: Side, selected = [true, true, true, true, true]) {
    const state = game[actor];
    state.dice = state.dice.map((die, i) => selected[i] ? Math.floor(random() * 6) + 1 : die);
  }
  const {player, opponent} = game;
  if (input.type === "deal" && (!previous || game.phase === "settled")) {
    if (previous) game = createNextHand(game);
    roll("player");
    roll("opponent");
    startBetting(game, 1);
  } else if (input.type === "bet" && game.betting?.actor === "player") {
    placeBet(game, "player", input.action);
  } else if (input.type === "toggle" && game.phase === "public-lock") {
    player.publicLocked[input.index] = !player.publicLocked[input.index];
  } else if (input.type === "toggle" && game.phase === "private-lock" && !player.publicLocked[input.index]) {
    player.privateLocked[input.index] = !player.privateLocked[input.index];
  } else if (input.type === "public" && game.phase === "public-lock") {
    opponent.publicLocked = choosePublicLocks(opponent.dice, random);
    roll("player", player.publicLocked.map(locked => !locked));
    roll("opponent", opponent.publicLocked.map(locked => !locked));
    game.phase = "private-lock";
  } else if (input.type === "private" && game.phase === "private-lock") {
    const selected = player.publicLocked.map((locked, i) => !locked && !player.privateLocked[i]);
    const count = selected.filter(Boolean).length;
    if (input.reroll && (!count || count > getFinalRerollLimit(player))) throw Error("重掷数量不合法");
    if (input.reroll) roll("player", selected);
    opponent.privateLocked = choosePrivateLocks(opponent.dice, opponent.publicLocked)
      .map((locked, i) => locked && !opponent.publicLocked[i]);
    const hold = ["largeStraight", "fullHouse", "fourKind", "yacht"].includes(rankHand(opponent.dice).category);
    const eligible = opponent.publicLocked.map((locked, i) => !hold && !locked && !opponent.privateLocked[i]);
    roll("opponent", chooseLimitedRerollMask(opponent.dice, eligible, getFinalRerollLimit(opponent)));
    startBetting(game, 2);
  } else throw Error("当前阶段无法执行该操作");
  if (game.betting?.actor === "opponent") {
    const options = getBetOptions(game, "opponent");
    const action = chooseOpponentBet({
      ...options, ownDice: game.opponent.dice, playerPublicDice: game.player.dice.filter((_, i) => game.player.publicLocked[i]),
      street: game.betting.street, pot: game.pot, bankroll: game.bankroll.opponent, random,
    });
    placeBet(game, "opponent", normalizeOpponentAction(action, options));
  }
  const save = ({dice, publicLocked, privateLocked}: GameState["player"]) => ({dice, publicLocked, privateLocked});
  return tableSchema.parse({...game, player: save(game.player), opponent: save(game.opponent)});
}
