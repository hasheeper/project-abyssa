import { AIRP_DIRECTOR_CATALOG } from "./airp-director-context";
import { AIRP_GAME_CATALOG } from "./airp-game-context";
import { SHOP_AIRP_CATALOG } from "./shop-wave-context";
import { FACILITIES_AIRP_CATALOG } from "./facilities-context";
import { ESTATE_AIRP_CATALOG, V2_AIRP_CATALOG, DAILY_AIRP_CATALOG, CHAPTER_CATALOG } from "./estate-context";

const catalogs = [AIRP_DIRECTOR_CATALOG, AIRP_GAME_CATALOG, SHOP_AIRP_CATALOG, FACILITIES_AIRP_CATALOG,
  ESTATE_AIRP_CATALOG, V2_AIRP_CATALOG, DAILY_AIRP_CATALOG, CHAPTER_CATALOG];

export function airpCatalog(version: number) {
  const catalog = catalogs.find(c => c.ref.contentVersion === version);
  if (!catalog) throw Error("未安装对应版本的洋馆内容");
  return catalog;
}
