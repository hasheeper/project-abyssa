import { CHAPTER_CATALOG, DAILY_AIRP_CATALOG } from "../game-runtime/estate-context";
import { contentVersion } from "./version";

export const catalog = contentVersion === 31 ? CHAPTER_CATALOG : DAILY_AIRP_CATALOG;
