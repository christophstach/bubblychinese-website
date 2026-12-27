import { portalClient, type Timed } from "@bubblychinese/portal/client";
import { timesFrom } from "@bubblychinese/portal";

export const loadTimes = (timed: Timed) =>
  timesFrom((range, signal) => portalClient.times(timed, range, signal));
