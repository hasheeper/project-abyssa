import { DAILY_AIRP_CATALOG_DATA } from "../demo-v30/content";

export const CHAPTER_CATALOG_DATA = structuredClone(DAILY_AIRP_CATALOG_DATA);
CHAPTER_CATALOG_DATA.contentVersion = 31;
CHAPTER_CATALOG_DATA.expeditions!["tide-reef.ordinary"].grantsGrowth = true;
