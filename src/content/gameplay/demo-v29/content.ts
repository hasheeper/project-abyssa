import type { D5Catalog, ShopProduct, ShopUnlockCondition } from "../../../game-core/contracts";
import { ESTATE_AIRP_CATALOG_DATA } from "../demo-v28/content";

/**
 * v2 mechanics subtraction catalog (contentVersion: 29).
 * - CUT-01 & CUT-05 (§2.1): removes public funds, Monday allowance, maid discount tree,
 *   manual farming/crafting/storage caps/overflow/construction timers; food & potion are
 *   auto-provisioned free on every departure (passive kitchen & workshop perks).
 * - CUT-04 (§2.3/§2.4): replaces isolated 200 G relic gamble with a free flavor reading.
 * - CUT-06 (§2.4): removes maintenance-kit, divination-slip, and exhaust temporary rust.
 * - CUT-07 (§2.4): disables earth suit-vote formation bonus (keeps character bond formations).
 * - CUT-08 (§2.4): removes 1,000 G loose-gold deduction from Elora's golden heal.
 * - §2.5: removes D2-D7 random shop rotation; all equipment unlocks permanently by progress.
 */
const data = structuredClone(ESTATE_AIRP_CATALOG_DATA);
delete data.facilities;

delete data.journey!.items["item.maintenance-kit"];
delete data.journey!.items["item.divination-slip"];

data.economy = {
  ...data.economy!,
  freeItemIds: ["item.food", "item.potion"],
  prices: {
    "item.ward": 400,
    "item.holy-water": 300,
    "item.lucky-charm": 800,
  },
};

data.journey!.events["event.old-manor.relic"] = {
  id: "event.old-manor.relic",
  kind: "register",
  name: "旧宅遗物册",
  text: "松脱的红线旁压着半本旧宅器物清单。你可以停步翻阅，也可以直接绕行。",
  cost: 0,
  reward: 0,
};

const equipmentUnlock: Record<string, ShopUnlockCondition> = {
  "equipment.spare-blade": "always",
  "equipment.iron-bracer": "always",
  "equipment.leather-bracer": "always",
  "equipment.emergency-pouch": "tide-reef-cleared",
  "equipment.watch-bell": "tide-reef-cleared",
  "equipment.needle-case": "tide-reef-cleared",
  "equipment.whetstone": "manor-cleared",
  "equipment.mercenary-strap": "manor-cleared",
  "equipment.sleeve-blade": "manor-cleared",
};

const supplies: ShopProduct[] = Object.entries(data.economy.prices).map(([definitionId, price]) => ({
  id: `product.${definitionId}`,
  name: data.journey!.items[definitionId].name,
  definitionId,
  delivery: "supply",
  price,
  availableFromDay: 1,
  mode: "fixed",
  purchaseLimit: null,
}));

const equipment: ShopProduct[] = Object.values(data.shop!.products)
  .filter(p => p.delivery === "equipment")
  .map(p => ({
    ...p,
    availableFromDay: 1,
    mode: "fixed" as const,
    purchaseLimit: 1,
    unlock: equipmentUnlock[p.definitionId] ?? "always",
  }));

data.shop = {
  version: 1,
  quoteVersion: 1,
  products: Object.fromEntries([...supplies, ...equipment].map(p => [p.id, p])),
  rotationSlots: [{ fromDay: 1, count: 0 }],
};

// Free passive food & potion refill automatically on departure; give 1 tactical ward charm on skip.
data.tutorialSkipReward = {
  ...data.tutorialSkipReward!,
  supplies: [{ definitionId: "item.ward", charges: 1 }],
};

export const V2_AIRP_CATALOG_DATA: D5Catalog = {
  ...data,
  contentVersion: 29,
};
