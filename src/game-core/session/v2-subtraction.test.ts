import { describe, expect, it } from "vitest";
import { V2_AIRP_CATALOG } from "../../game-runtime/estate-context";
import { resolveDemoParty } from "../battle";
import { earnedLoot } from "../contracts/loot";
import { damageMember, performDemoAction } from "../battle/rules/v2/combat";
import { createD5ExpeditionEngine, initialD5Projection, projectD5Progress } from "./index";
import { offeredProducts, productQuote } from "./shop-schedule";
import { D5_RUN_READERS } from "./d5-run-readers";

describe("v2 mechanics subtraction (contentVersion: 29)", () => {
  const catalog = V2_AIRP_CATALOG;
  const entry = (revision: number, event: any) => ({ id: `fact:${revision}`, revision, origin: "present" as const, event });

  it("CUT-01 & CUT-05: removes public funds, Monday allowance, manual facilities, and keeps passive free food/potion + unlimited paid supply bag", () => {
    expect(catalog.ref.contentVersion).toBe(29);
    expect(catalog.data.facilities).toBeUndefined();
    expect(catalog.data.economy?.freeItemIds).toEqual(["item.food", "item.potion"]);
    expect(Object.keys(catalog.data.economy!.prices).sort()).toEqual([
      "item.holy-water",
      "item.lucky-charm",
      "item.ward",
    ]);

    // Start at hub and advance 8 full days (crossing Monday): public funds stay 0, facilities stay undefined.
    const entries: any[] = [
      entry(1, { type: "game-start-selected", startAt: "hub", openingFlowVersion: 1 }),
    ];
    for (let i = 0; i < 32; i++) {
      entries.push(entry(i + 2, { type: "phase-advanced" }));
    }
    const afterWeek = projectD5Progress(catalog, entries, D5_RUN_READERS);
    expect(afterWeek.clock.day).toBe(9);
    expect(afterWeek.funds.public).toBe(0);
    expect(afterWeek.facilities).toBeUndefined();

    // Unlimited bag storage for paid supplies: buy 6 ward charms (capacity per run is 2), depart carrying 2, 4+1=5 left in bag!
    const buyEntries: any[] = [
      entry(1, { type: "game-start-selected", startAt: "hub", openingFlowVersion: 1 }),
      entry(2, {
        type: "product-purchased",
        shopId: "shop.mansion",
        productId: "product.item.ward",
        quantity: 6,
        day: 1,
        quoteVersion: 1,
        scheduleVersion: 1,
      }),
    ];
    const bought = projectD5Progress(catalog, buyEntries, D5_RUN_READERS);
    // Hub skip gave 1 ward + bought 6 = 7 wards stored in bag with zero cap complaints.
    expect(bought.supplies.find(s => s.definitionId === "item.ward")?.charges).toBe(7);
    expect(bought.funds.party).toBe(4400 - 6 * 400);

    // Depart with passive free food & potion + tactical ward: food=4, potion=2, ward=2 (5 wards remain in bag!)
    const engine = createD5ExpeditionEngine(catalog);
    const departure = {
      runId: "v2-run-1",
      routeId: "tide-reef.ordinary",
      partyIds: [...catalog.data.initialParty],
      itemIds: ["item.food", "item.potion", "item.ward"],
      seed: 12345,
    };
    const startedRun = engine.create(bought, departure);
    expect(startedRun.run.supplies.map(s => [s.definitionId, s.source, s.charges])).toEqual([
      ["item.food", "supply.demo.allowance", 4],
      ["item.potion", "supply.demo.allowance", 2],
      ["item.ward", "supply.demo.shop", 2],
    ]);

    const afterStart = projectD5Progress(
      catalog,
      [
        ...buyEntries,
        {
          id: "fact:3",
          revision: 3,
          origin: "adventure" as const,
          event: {
            type: "expedition-started",
            runId: departure.runId,
            routeId: departure.routeId,
            partyIds: departure.partyIds,
            itemIds: departure.itemIds,
            progress: bought.progress,
          },
        },
      ],
      D5_RUN_READERS,
    );
    expect(afterStart.supplies.find(s => s.definitionId === "item.ward")?.charges).toBe(5);
    expect(afterStart.supplies.find(s => s.definitionId === "item.food")).toBeUndefined();
    expect(afterStart.supplies.find(s => s.definitionId === "item.potion")).toBeUndefined();
  });

  it("CUT-06 & CUT-04: removes maintenance-kit, divination-slip, relic gamble, and exhaust temporary rust", () => {
    expect(Object.keys(catalog.data.journey!.items).sort()).toEqual([
      "item.food",
      "item.holy-water",
      "item.lucky-charm",
      "item.potion",
      "item.ward",
    ]);
    // Old manor relic room is now a pure 0-cost flavor reading (register), not a 200 G gamble.
    const relicEvent = catalog.data.journey!.events["event.old-manor.relic"];
    expect(relicEvent.kind).toBe("register");
    expect(relicEvent.cost).toBe(0);
    expect(relicEvent.reward).toBe(0);

    // Downed member takes 0 temporary rust in content 29.
    const base = projectD5Progress(
      catalog,
      [entry(1, { type: "game-start-selected", startAt: "hub", openingFlowVersion: 1 })],
      D5_RUN_READERS,
    );
    const exp = createD5ExpeditionEngine(catalog).create(base, {
      runId: "rust-test",
      routeId: "tide-reef.ordinary",
      partyIds: [...catalog.data.initialParty],
      itemIds: ["item.food", "item.potion"],
      seed: 42,
    });
    if (exp.node !== "battle") throw Error("Expected battle node");
    const ctx = { state: { run: exp.run, encounter: exp.encounter, undo: exp.undo }, events: [] as any[] };
    damageMember(catalog.data, ctx, "elora", 99, "enemy-1");
    const elora = ctx.state.run.party.find(m => m.id === "elora")!;
    expect(elora.hp).toBe(0);
    expect(elora.temporaryRust).toEqual([]);
  });

  it("CUT-07 & CUT-08: disables earth suit-vote resonance and removes 1,000 G cost from Elora's expensive-heal", () => {
    const base = initialD5Projection(catalog);
    const party = resolveDemoParty(catalog.data, base.progress, [...catalog.data.initialParty]);
    expect(party.votes.earth).toBeGreaterThanOrEqual(4);
    expect(party.resonance.earth).toBe(false);
    expect(party.resonance.rainy).toBe(true);

    // Layer settlement uses earthPercent = 100 even with >= 4 earth-suit characters.
    const started = projectD5Progress(
      catalog,
      [entry(1, { type: "game-start-selected", startAt: "hub", openingFlowVersion: 1 })],
      D5_RUN_READERS,
    );
    const exp = createD5ExpeditionEngine(catalog).create(started, {
      runId: "earth-heal-test",
      routeId: "tide-reef.ordinary",
      partyIds: [...catalog.data.initialParty],
      itemIds: ["item.food", "item.potion"],
      seed: 99,
    });
    if (exp.node !== "battle") throw Error("Expected battle");

    // Test Elora's expensive-heal costs 0 looseGold in content 29.
    exp.run.looseGold = 1500;
    exp.run.party.find(m => m.id === "kael")!.hp = 1;
    exp.encounter.phase = "act";
    const eloraDie = exp.encounter.dice.find(d => d.ownerId === "elora")!;
    const elora = exp.run.party.find(m => m.id === "elora")!;
    const healIndex = elora.config.faces.findIndex(f => catalog.data.actions[f.actionId].kind === "expensive-heal");
    expect(healIndex).toBeGreaterThanOrEqual(0);
    eloraDie.faceIndex = healIndex;
    eloraDie.loaded = true;
    eloraDie.spent = false;
    eloraDie.sealed = false;
    const ctx = { state: { run: exp.run, encounter: exp.encounter, undo: exp.undo }, events: [] as any[] };
    performDemoAction(catalog.data, ctx, "elora", "heal", "kael");
    expect(ctx.state.run.looseGold).toBe(1500);
    expect(ctx.events.some(e => e.type === "healing-cost")).toBe(false);

    // Verify layer banking writes earthPercent = 100.
    const expEngine = createD5ExpeditionEngine(catalog);
    const completedRoomIds = [exp.run.roomIds[0][0], exp.run.roomIds[0][1]];
    const roomDone: any = {
      run: {
        ...exp.run,
        room: 1,
        completedRoomIds,
        carriedLoot: earnedLoot(catalog.data.loot!, catalog.data.routes, exp.run.id, exp.run.routeId, completedRoomIds, exp.run.rng.loot.seed),
        looseGold: 1000,
        handBonus: 0,
      },
      node: "room-complete",
      encounter: null,
      undo: [],
      result: null,
    };
    const banked = expEngine.dispatch(roomDone, { type: "resume" });
    expect(banked.state.run.layerResults[0].earthPercent).toBe(100);
    expect(banked.state.run.layerResults[0].gold).toBe(1000);
  });

  it("§2.5: shop uses progress-unlocked permanent equipment with zero D2-D7 day rotation", () => {
    const day1 = projectD5Progress(
      catalog,
      [entry(1, { type: "game-start-selected", startAt: "hub", openingFlowVersion: 1 })],
      D5_RUN_READERS,
    );
    const offeredDay1 = offeredProducts(catalog.data.shop!, day1.shop!, day1).map(p => p.id).sort();
    expect(day1.shop!.offers).toEqual([]);
    expect(offeredDay1).toEqual([
      "product.equipment.iron-bracer",
      "product.equipment.leather-bracer",
      "product.equipment.spare-blade",
      "product.item.holy-water",
      "product.item.lucky-charm",
      "product.item.ward",
    ]);

    // Advancing to Day 7 without clearing dungeons adds ZERO random rotation offers.
    const weekEntries: any[] = [
      entry(1, { type: "game-start-selected", startAt: "hub", openingFlowVersion: 1 }),
    ];
    for (let i = 0; i < 28; i++) weekEntries.push(entry(i + 2, { type: "phase-advanced" }));
    const day8 = projectD5Progress(catalog, weekEntries, D5_RUN_READERS);
    expect(day8.shop!.offers).toEqual([]);
    expect(offeredProducts(catalog.data.shop!, day8.shop!, day8).map(p => p.id).sort()).toEqual(offeredDay1);

    // Locked Tier 2 equipment cannot be purchased before clearing tide-reef.
    expect(() =>
      productQuote(catalog, day1, {
        shopId: "shop.mansion",
        productId: "product.equipment.watch-bell",
        quantity: 1,
        day: 1,
        quoteVersion: 1,
        scheduleVersion: 1,
      }),
    ).toThrow(/not offered/i);

    // Clearing tide-reef permanently unlocks Tier 2 (3 more equipment); clearing manor unlocks Tier 3 (all 9).
    const withReefClear = {
      ...structuredClone(day1),
      settlements: [{ routeId: "tide-reef.ordinary", outcome: "cleared" } as any],
    };
    const offeredTier2 = offeredProducts(catalog.data.shop!, withReefClear.shop!, withReefClear).filter(p => p.delivery === "equipment");
    expect(offeredTier2.map(p => p.id).sort()).toEqual([
      "product.equipment.emergency-pouch",
      "product.equipment.iron-bracer",
      "product.equipment.leather-bracer",
      "product.equipment.needle-case",
      "product.equipment.spare-blade",
      "product.equipment.watch-bell",
    ]);

    const withManorClear = {
      ...structuredClone(day1),
      manor: {
        ...structuredClone(day1.manor),
        takeover: { id: "progress.old-manor.takeover" as const, terminalId: "t1", runId: "r1", rewardId: "rw1", gold: 2000 },
      },
    };
    const offeredTier3 = offeredProducts(catalog.data.shop!, withManorClear.shop!, withManorClear).filter(p => p.delivery === "equipment");
    expect(offeredTier3).toHaveLength(9);
  });
});
