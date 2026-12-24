import { portalClient, type Timed } from "@bubblychinese/portal-ui/client";
import { timesFrom } from "@bubblychinese/portal-ui";

export const loadTimes = (timed: Timed) =>
  timesFrom((range, signal) => portalClient.times(timed, range, signal));
