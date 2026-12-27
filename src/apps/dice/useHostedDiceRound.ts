import { useEffect, useRef, useState } from "react";
import type { Json } from "@koma/protocol";
import { surface } from "../../koma-app/runtime";
import { createInitialGame, DIALOGUE, nextRotation, type BetAction, type Side } from "./game";
import { buildDiceBattleRecord } from "./dice-battle-record";
import type { UseDiceRoundOptions } from "./useDiceRound";

export function useDiceRound({say, showBanner, transferCoins, clearCoinTransfer, resetReport}: UseDiceRoundOptions) {
  const [game, setGame] = useState(() => surface.view.dice ?? createInitialGame());
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(true);
  async function send(payload: Json) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await surface.command("dice", payload);
      const table = surface.view.dice;
      if (!table || !mounted.current) return;
      const next = structuredClone(table);
      const deal = game.phase === "initial-roll" || next.handNumber !== game.handNumber;
      if (deal) {
        resetReport();
        clearCoinTransfer();
        showBanner("起蛊 · 第 " + next.handNumber + " 局", "ANTE · PRIVATE ROLL");
        say(DIALOGUE.ante, "amused");
      }
      for (const actor of ["player", "opponent"] as const) {
        const paid = next.contribution[actor] - game.contribution[actor];
        if (!deal && paid > 0) transferCoins(actor, paid);
        const side = next[actor];
        side.rolling = side.dice.map((die, i) => deal || die !== game[actor].dice[i]);
        side.rotations = side.dice.map((die, i) => side.rolling[i]
          ? nextRotation(game[actor].rotations[i], die) : game[actor].rotations[i]);
      }
      setGame(next);
      if (next.phase !== game.phase) {
        if (next.phase === "public-lock") say(DIALOGUE.publicLock, "curious");
        if (next.phase === "private-lock") say(DIALOGUE.privateLock, "thinking");
        if (next.phase === "betting-two") say(DIALOGUE.secondBet, "serious");
        if (next.winner) say(next.winner === "player" ? DIALOGUE.playerWin :
          next.winner === "opponent" ? DIALOGUE.opponentWin : DIALOGUE.draw, "amused");
      }
      if (next.player.rolling.some(Boolean) || next.opponent.rolling.some(Boolean)) {
        await new Promise(resolve => setTimeout(resolve, 950));
        if (mounted.current) setGame(table);
      }
    } catch {
      if (mounted.current) {
        say("骰局未能更新，请重试。");
        setGame(surface.view.dice ?? game);
      }
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    if (!surface.view.dice) void send({type: "deal"});
    return () => { mounted.current = false; };
  }, []);
  return {
    game: {...game, busy: busy || game.busy}, resultOpen: game.phase === "settled" && !busy,
    togglePlayerDie: (index: number) => send({type: "toggle", index}),
    confirmPublicLocks: () => send({type: "public"}),
    finishPrivateLocks: (reroll: boolean) => send({type: "private", reroll}),
    processBetAction: (_side: Side, action: BetAction) => send({type: "bet", action}),
    dealNextHand: () => send({type: "deal"}),
    getBattleRecord: () => buildDiceBattleRecord(game, []),
  };
}
