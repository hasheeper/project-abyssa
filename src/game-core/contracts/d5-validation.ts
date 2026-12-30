import { validateFacilityContent } from "./facilities";
import * as v from "./validation";
import { validateLootContent } from "./loot";
import { validateStartReward } from "./start-reward";
import { sha256 } from "./sha256";
import { validateManorCatalog, validateOrdinarySharedCatalog } from "./demo-validation";
import { validateOrdinaryExpeditions } from "./ordinary-expeditions";
import type { D5Catalog, D5CatalogRef, ValidatedD5Catalog } from "./d5";
import { isDirectorVersion } from "./d5";
import { validateTutorialDefinitions } from "./tutorial-validation";
import { validateAirpContent, validateAirpScript } from "./airp-live-validation";
import { validateAirpPoolContent } from "./airp-pool-validation";
import { validateDirectorContent } from "./airp-director-content";
import { validateShopContent } from "./shop-validation";

// Runtime registries repeatedly register the same immutable content. Only reuse
// the deep-frozen copies produced below, never caller-owned or imported data.
const validated = new WeakMap<object, ValidatedD5Catalog>();

export function validateD5Catalog(raw: unknown, expected?: D5CatalogRef): ValidatedD5Catalog {
  const known = raw && typeof raw === "object" ? validated.get(raw) : undefined;
  if (known && (!expected || v.canonicalJson(expected) === v.canonicalJson(known.ref))) return known;
  v.assertJson(raw);
  const c = v.record(raw, "catalog"), { progression, combat, economy, prologue, opening, tutorial, airp, airpOnline, airpDirect, airpDirector, loot, tutorialSkipReward, shopIntroduction, shop, expeditions, facilities, ...common } = c;
  v.choice(c.rulesVersion, [4], "rulesVersion");
  const version = v.choice(c.contentVersion, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31], "contentVersion"), clockwork = version >= 3;
  if (version < 20 && expeditions !== undefined) v.invalid("expeditions", "Ordinary routes require content 20", "content-unavailable");
  if (isDirectorVersion(version)) validateDirectorContent(c as unknown as D5Catalog);
  else if (airpDirector !== undefined) v.invalid("airpDirector", "Director requires content 19", "content-unavailable");
  if (version === 18) {
    const direct = v.record(airpDirect, "airpDirect", ["version", "definitionId", "demoStart", "followup"]);
    v.choice(direct.version, [1], "airpDirect.version");
    v.choice(direct.definitionId, ["ripple.elora.old-medicine-case"], "airpDirect.definitionId");
    const start = v.record(direct.demoStart, "airpDirect.demoStart", ["id", "routeId"]);
    v.choice(start.id, ["start.airp.patrol"], "airpDirect.demoStart.id");
    v.choice(start.routeId, [(c as unknown as D5Catalog).manor!.maintenanceRouteId], "airpDirect.demoStart.routeId");
    const followup = validateAirpScript(direct.followup, ["elora"]);
    if (followup.nodes.some(n => n.kind !== "beat")) v.invalid("airpDirect.followup", "Followup has no gameplay decisions");
  } else if (airpDirect !== undefined) v.invalid("airpDirect", "Direct generation requires content 18", "content-unavailable");
  if (version >= 16) {
    const intro = v.record(shopIntroduction, "shopIntroduction", ["id", "shopId", "lastStep"]);
    v.choice(intro.id, ["story.shop.first-visit"], "shopIntroduction.id");
    v.choice(intro.shopId, ["shop.mansion"], "shopIntroduction.shopId");
    v.choice(intro.lastStep, [3], "shopIntroduction.lastStep");
  } else if (shopIntroduction !== undefined) v.invalid("shopIntroduction", "Earlier content has no shop introduction");
  if (version >= 13) {
    const content = validateLootContent(loot, common.routes as D5Catalog["routes"], version >= 17, version >= 21);
    const spec = (c as unknown as D5Catalog).tutorial;
    if (!spec || (version < 17 && (content.grants.length !== 1 || Object.keys(content.definitions).length !== 1)) || !content.grants.some(g => g.routeId === spec.routeId && g.roomId === "room.tide-cave.4")) v.invalid("loot.grants", "The first appraisal requires a guaranteed final tutorial reward");
    if (content.grants.some(g => (c as unknown as D5Catalog).journey!.rooms[g.roomId].kind === "exit")) v.invalid("loot.grants", "Loot requires a completed battle or event room, before layer banking");
    if (content.dropTables?.rooms.some(r => r.routeId === spec.routeId || r.routeId === "memory.marietta" || (c as unknown as D5Catalog).journey!.rooms[r.roomId].kind !== "battle")) v.invalid("loot.dropTables", "Random loot requires ordinary battle rooms");
  } else if (loot !== undefined) v.invalid("loot", "Earlier content has no loot contract");
  if (version >= 15) validateStartReward(tutorialSkipReward, c as unknown as D5Catalog);
  else if (tutorialSkipReward !== undefined) v.invalid("tutorialSkipReward", "Earlier content has no starting reward");
  if (version >= 7) validateTutorialDefinitions(c as unknown as D5Catalog);
  else if (tutorial !== undefined) v.invalid("tutorial", "Earlier content has no tutorial");
  if (version >= 9) validateAirpPoolContent(c as unknown as D5Catalog);
  else if (version === 8) validateAirpContent(c as unknown as D5Catalog);
  else if (airp !== undefined) v.invalid("airp", "Earlier content has no AIRP contract");
  if (version === 10) {
    const online = v.record(airpOnline, "airpOnline", ["version", "definitionId", "followup"]);
    v.choice(online.version, [1], "airpOnline.version");
    v.choice(online.definitionId, ["ripple.elora.old-medicine-case"], "airpOnline.definitionId");
    const followup = validateAirpScript(online.followup, ["elora"]);
    if (followup.nodes.some(n => n.kind !== "beat")) v.invalid("airpOnline.followup", "Followup has no gameplay decisions");
  } else if (airpOnline !== undefined) v.invalid("airpOnline", "Earlier content has no online protocol");
  if (version >= 4) {
    const opening = v.record(prologue, "prologue", ["id", "shotIds"]);
    v.choice(opening.id, ["prologue.first-morning"], "prologue.id");
    const shots = v.ids(opening.shotIds, "prologue.shotIds", 32);
    if (shots.length !== 17 || shots[0] !== "A1-01" || shots.at(-1) !== "title-card") v.invalid("prologue.shotIds", "A complete ordered prologue is required");
  } else if (prologue !== undefined) v.invalid("prologue", "Published earlier catalogs have no prologue");
  if (version >= 5) {
    const intro = v.record(opening, "opening", version === 5 ? ["id", "lastStep", "choiceSteps"] : ["id", "lastStep", "choiceSteps", "choiceOptions"]);
    v.choice(intro.id, ["opening.first-morning"], "opening.id");
    v.choice(intro.lastStep, [version === 5 ? 66 : 119], "opening.lastStep");
    if (v.canonicalJson(intro.choiceSteps) !== (version === 5 ? "[6,24,42,58]" : "[6,24,42,58,96]")) v.invalid("opening.choiceSteps", "Authored decision cursors differ");
    if (version >= 6 && v.canonicalJson(intro.choiceOptions) !== v.canonicalJson({"6":["A","B","C"],"24":["A","B","C"],"42":["A","B","C"],"58":["A","B","C"],"96":["A","B"]})) v.invalid("opening.choiceOptions", "Authored decision options differ");
  } else if (opening !== undefined) v.invalid("opening", "Earlier catalogs have no first-morning scene");
  v.choice(c.catalogId, ["abyssa.demo"], "catalogId");
  // Reuse the frozen reader only for the common definition schema. The persisted ref stays v4.
  const routes = { ...v.record(common.routes, "routes") }, journey = v.record(common.journey, "journey"), rooms = { ...v.record(journey.rooms, "rooms") };
  const memoryRoute = routes["memory.marietta"], memoryRoom = rooms["room.memory.marietta"];
  delete routes["memory.marietta"]; delete rooms["room.memory.marietta"];
  if (version >= 7) {
    delete routes["intro.tide-cave.first"];
    for (let i = 1; i <= 4; i++) delete rooms[`room.tide-cave.${i}`];
    if (version >= 11) delete rooms["room.tide-cave.event.intro"];
  }
  const shared = (version >= 20 ? validateOrdinarySharedCatalog : validateManorCatalog)({ ...common, rulesVersion: 3, routes, journey: { ...journey, rooms } });
  const rules = v.record(combat, "combat", ["mariettaCovenant", "memory"]);
  if (v.canonicalJson(rules.mariettaCovenant) !== v.canonicalJson({ id: "covenant.marietta", pattern: "broad-full-house", budgets: [1, 2] })) v.invalid("combat.covenant", "Wrong covenant definition");
  const encounterId = clockwork ? "encounter.memory.clockwork" : "encounter.memory.marietta";
  const bossId = clockwork ? "enemy.memory.clockwork-beast" : "enemy.memory.marietta";
  if (v.canonicalJson(rules.memory) !== v.canonicalJson({ routeId: "memory.marietta", roomId: "room.memory.marietta", encounterId, bossId, puppetId: "enemy.memory.ceremonial-puppet", reorderBudget: 2, judgmentPower: 3 })) v.invalid("combat.memory", "Wrong memory rules");
  const p = v.record(progression, "progression", ["chapter", "growthEvents", "gift", "returnLastStep", "memoryLastSteps"]);
  if (v.canonicalJson(p.memoryLastSteps) !== v.canonicalJson({"present-intro":7,"history-opening":8,teaching:5,"history-complete":8})) v.invalid("memoryLastSteps", "Historical script cursors differ");
  const ch = v.record(p.chapter, "chapter", ["id", "templateId", "encounterId", "bossId", "puppetId", "storyId", "rewardId", "unlockId", "partyIds", "progress", "bossHp", "puppetHp", "puppetCount", "supplies"]);
  const identity = {
    id: "chapter.marietta.memory", templateId: clockwork ? "profile.memory.clockwork.v1" : "profile.memory.marietta.v1", encounterId,
    bossId, puppetId: "enemy.memory.ceremonial-puppet", storyId: "story.marietta.return",
    rewardId: "reward.marietta.memory", unlockId: "unlock.marietta.sortie",
  };
  for (const [key, value] of Object.entries(identity)) v.choice(ch[key], [value], `chapter.${key}`);
  const party = ["kael", "eustice", "elora", "kororo", "norma"];
  if (v.canonicalJson(ch.partyIds) !== v.canonicalJson(party)) v.invalid("chapter.partyIds", "Historical party is fixed");
  if (v.canonicalJson(shared.data.initialParty) !== v.canonicalJson(party)) v.invalid("initialParty", "D5 begins with all five heroes");
  party.forEach(id => v.reference(shared.data.characters, id, "chapter.partyIds"));
  const historical = { appliedGrowthIds: party.slice(1).map(id => `growth.${id}.lv2`), equipment: [] };
  if (v.canonicalJson(ch.progress) !== v.canonicalJson(historical)) v.invalid("chapter.progress", "Historical configuration differs");
  v.number(ch.bossHp, "bossHp", 1, 100);
  v.choice(ch.puppetHp, [3], "puppetHp"); v.choice(ch.puppetCount, [clockwork ? 0 : 3], "puppetCount");
  const boss = shared.data.enemies[bossId], puppet = shared.data.enemies["enemy.memory.ceremonial-puppet"];
  if (!boss || boss.hp !== ch.bossHp || boss.attack !== 3 || boss.bounty !== 0 || boss.behavior !== (clockwork ? "charge" : "idle") || !puppet || puppet.hp !== 3 || puppet.attack !== 1 || puppet.bounty !== 0 || puppet.behavior !== "attack") v.invalid("memory.enemies", "Historical definitions differ");
  if (v.canonicalJson(shared.data.encounters[encounterId]?.enemyIds) !== v.canonicalJson([boss.id, ...Array<string>(clockwork ? 0 : 3).fill(puppet.id)]) || v.canonicalJson(memoryRoute) !== v.canonicalJson({id: "memory.marietta", layers: [["room.memory.marietta"]]})) v.invalid("memory.route", "Historical encounter differs");
  if (v.canonicalJson(memoryRoom) !== v.canonicalJson({id: "room.memory.marietta", kind: "battle", encounterId, sceneId: clockwork ? "scene.memory.clockwork" : "scene.memory.marietta"}) || shared.data.characters.marietta.release) v.invalid("memory", "Missing executable character or room");
  if (v.canonicalJson(ch.supplies) !== v.canonicalJson([{ definitionId: "item.potion", charges: 2 }, { definitionId: "item.ward", charges: 2 }])) v.invalid("chapter.supplies", "Historical supply package differs");
  for (const id of ["item.potion", "item.ward"]) v.reference(shared.data.journey!.items, id, "chapter.supplies");
  const events = v.record(p.growthEvents, "growthEvents");
  const growthIds = ["eustice", "elora", "kororo", "norma", "marietta"].flatMap(id => [2, 3].map(level => `growth.${id}.lv${level}`));
  if (v.canonicalJson(Object.keys(shared.data.growth).sort()) !== v.canonicalJson([...growthIds].sort())) v.invalid("growth", "Exactly five characters at levels 2 and 3 required");
  const expectedIds = growthIds.map(id => `event.${id}`);
  if (v.canonicalJson(Object.keys(events).sort()) !== v.canonicalJson(expectedIds.sort())) v.invalid("growthEvents", "Exactly ten growth events required");
  for (const [id, rawEvent] of Object.entries(events)) {
    const event = v.record(rawEvent, id, ["id", "growthId", "lastStep"]);
    if (event.id !== id || `event.${event.growthId}` !== id) v.invalid(id, "Event/grant identity differs");
    v.reference(shared.data.growth, event.growthId, id); v.choice(event.lastStep, [5], id);
  }
  const gift = v.record(p.gift, "gift", ["eventId", "rewardId", "definitionIds", "lastStep"]);
  v.choice(gift.eventId, ["event.demo.preparation-gift"], "gift.eventId");
  v.choice(gift.rewardId, ["reward.demo.preparation-gift"], "gift.rewardId");
  v.choice(gift.lastStep, [5], "gift.lastStep"); v.choice(p.returnLastStep, [7], "returnLastStep");
  const equipment = ["equipment.spare-blade", "equipment.emergency-pouch"];
  if (v.canonicalJson(gift.definitionIds) !== v.canonicalJson(equipment)) v.invalid("gift", "Exactly the two agreed items required");
  for (const id of equipment) v.reference(shared.data.equipment, id, "gift.definitionIds");
  const profile = v.reference(shared.data.profiles, shared.data.journey!.defaultProfileId, "profile");
  if (Object.keys(shared.data.profiles).length !== 1 || profile.progress.appliedGrowthIds.length || profile.progress.equipment.length || v.canonicalJson(profile.availableCharacterIds) !== v.canonicalJson(party)) v.invalid("profile", "D5 starts with the unchanged five heroes and no grants");
  if (clockwork) {
    const e = v.record(economy, "economy", ["shopId", "quoteVersion", "freeItemIds", "prices", ...(version >= 17 ? ["unit"] : [])]);
    v.choice(e.shopId, ["shop.mansion"], "shopId"); v.choice(e.quoteVersion, [version >= 17 ? 2 : 1], "quoteVersion");
    if (version >= 17) v.choice(e.unit, ["copper-lira"], "economy.unit");
    if (v.canonicalJson(e.freeItemIds) !== v.canonicalJson(version >= 25 && version < 29 ? [] : ["item.food", "item.potion"])) v.invalid("freeItemIds", "Basic food and healing remain free");
    const prices = v.record(e.prices, "prices");
    const paid = Object.keys(shared.data.journey!.items).filter(id => !(e.freeItemIds as string[]).includes(id) && !(version >= 25 && version < 29 && id === "item.food")).sort();
    if (v.canonicalJson(Object.keys(prices).sort()) !== v.canonicalJson(paid)) v.invalid("prices", "Sold tactical supplies differ from catalog items");
    Object.values(prices).forEach(p => v.number(p, "price", 1, version >= 17 ? 50_000 : 100));
    const route = shared.data.routes[shared.data.manor!.maintenanceRouteId], room = shared.data.journey!.rooms[route.layers[4][0]];
    if (room.kind !== "battle" || v.canonicalJson(shared.data.encounters[room.encounterId].enemyIds) !== v.canonicalJson(["enemy.old-manor.clockwork-beast"])) v.invalid("maintenance", "Clockwork beast must close maintenance");
  } else if (economy !== undefined) v.invalid("economy", "Published content v2 has no shop");
  const ref: D5CatalogRef = { catalogId: shared.ref.catalogId, contentVersion: version, rulesVersion: 4, digest: sha256(v.canonicalJson(raw)) };
  if (version >= 20) validateOrdinaryExpeditions(c as unknown as D5Catalog);
  if (version >= 23) validateShopContent(shop, c as unknown as D5Catalog);
  else if (shop !== undefined) v.invalid("shop", "Scheduled products require new content", "content-unavailable");
  if (version >= 25 && version < 29) {
    validateFacilityContent(facilities, c as unknown as D5Catalog);
    if (!!(facilities as import("./facilities").FacilityContent).construction !== (version >= 27)) v.invalid("construction", "Construction must match the published content version");
  } else if (facilities !== undefined) v.invalid("facilities", version >= 29 ? "v2 content uses passive estate perks without manual facilities" : "Facilities require a new content version");
  if (expected && v.canonicalJson(expected) !== v.canonicalJson(ref)) v.invalid("contentRef", "D5 content identity differs", "content-mismatch");
  const result = v.freezeData({ data: structuredClone(raw) as D5Catalog, ref, shared });
  validated.set(result.data, result);
  return result;
}
