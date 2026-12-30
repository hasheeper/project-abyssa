import { V2_AIRP_CATALOG_DATA } from "../demo-v29/content";
import { additionalMeetingRooms } from "../airp-director/meeting-rooms";

export const DAILY_AIRP_CATALOG_DATA = structuredClone(V2_AIRP_CATALOG_DATA);
DAILY_AIRP_CATALOG_DATA.contentVersion = 30;
DAILY_AIRP_CATALOG_DATA.airpDirector!.capabilities.locationIds.push(...Object.keys(additionalMeetingRooms));
