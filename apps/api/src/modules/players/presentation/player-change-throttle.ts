import { seconds } from "@nestjs/throttler"

/** Per account, in each controller. Every change makes who follows the games read them again. */
export const PLAYER_CHANGE_THROTTLE = { ttl: seconds(60), limit: 30 }
