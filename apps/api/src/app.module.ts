import { Module } from "@nestjs/common"
import { ConfigModule } from "@nestjs/config"
import { APP_FILTER } from "@nestjs/core"
import { ThrottlerModule } from "@nestjs/throttler"
import { validateEnv } from "./config/env.js"
import { DbModule } from "./db/db.module.js"
import { HealthModule } from "./health/health.module.js"
import { ADMIN_THROTTLERS } from "./http/admin-throttler.guard.js"
import { DomainErrorFilter } from "./http/domain-error.filter.js"
import { AccountModule } from "./modules/account/account.module.js"
import { AdminModule } from "./modules/admin/admin.module.js"
import { AuthModule } from "./modules/auth/auth.module.js"
import { AUTH_ERROR_RESPONSES } from "./modules/auth/presentation/auth-error-responses.js"
import { EmailModule } from "./modules/email/email.module.js"
import { FlagsModule } from "./modules/flags/flags.module.js"
import { FLAG_ERROR_RESPONSES } from "./modules/flags/presentation/flag-error-responses.js"
import { GroupsModule } from "./modules/groups/groups.module.js"
import { GROUP_ERROR_RESPONSES } from "./modules/groups/presentation/group-error-responses.js"
import { ImagesModule } from "./modules/images/images.module.js"
import { IMAGE_ERROR_RESPONSES } from "./modules/images/presentation/image-error-responses.js"
import { InvitesModule } from "./modules/invites/invites.module.js"
import { INVITE_ERROR_RESPONSES } from "./modules/invites/presentation/invite-error-responses.js"
import { LiveModule } from "./modules/live/live.module.js"
import { LIVE_ERROR_RESPONSES } from "./modules/live/presentation/live-error-responses.js"
import { MembersModule } from "./modules/members/members.module.js"
import { MEMBER_ERROR_RESPONSES } from "./modules/members/presentation/member-error-responses.js"
import { PlayersModule } from "./modules/players/players.module.js"
import { PLAYER_ERROR_RESPONSES } from "./modules/players/presentation/player-error-responses.js"
import { RULES_ERROR_RESPONSES } from "./modules/rules/presentation/rules-error-responses.js"
import { RulesModule } from "./modules/rules/rules.module.js"
import { SEASON_ERROR_RESPONSES } from "./modules/seasons/presentation/season-error-responses.js"
import { SeasonsModule } from "./modules/seasons/seasons.module.js"
import { SESSION_ERROR_RESPONSES } from "./modules/sessions/presentation/session-error-responses.js"
import { SessionsModule } from "./modules/sessions/sessions.module.js"
import { VENUE_ERROR_RESPONSES } from "./modules/venues/presentation/venue-error-responses.js"
import { VenuesModule } from "./modules/venues/venues.module.js"
import { UnexpectedErrorFilter } from "./unexpected-error.filter.js"

@Module({
  imports: [
    // The env file is loaded by node --env-file, so Nest only validates what is already set.
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot(ADMIN_THROTTLERS),
    DbModule,
    HealthModule,
    AccountModule,
    AdminModule,
    AuthModule,
    EmailModule,
    FlagsModule,
    GroupsModule,
    ImagesModule,
    InvitesModule,
    LiveModule,
    MembersModule,
    PlayersModule,
    RulesModule,
    SeasonsModule,
    SessionsModule,
    VenuesModule,
  ],
  providers: [
    // Nest tries the last declared filter first, so the catch-all comes before the specific one.
    { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
    {
      provide: APP_FILTER,
      useFactory: () =>
        new DomainErrorFilter({
          ...AUTH_ERROR_RESPONSES,
          ...FLAG_ERROR_RESPONSES,
          ...GROUP_ERROR_RESPONSES,
          ...IMAGE_ERROR_RESPONSES,
          ...INVITE_ERROR_RESPONSES,
          ...LIVE_ERROR_RESPONSES,
          ...MEMBER_ERROR_RESPONSES,
          ...PLAYER_ERROR_RESPONSES,
          ...RULES_ERROR_RESPONSES,
          ...SEASON_ERROR_RESPONSES,
          ...SESSION_ERROR_RESPONSES,
          ...VENUE_ERROR_RESPONSES,
        }),
    },
  ],
})
export class AppModule {}
