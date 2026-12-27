import { Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { ArchiveVenue } from "./application/archive-venue.js"
import { CreateVenue } from "./application/create-venue.js"
import { DeleteVenue } from "./application/delete-venue.js"
import { ListVenues } from "./application/list-venues.js"
import { MakeVenueDefault } from "./application/make-venue-default.js"
import {
  VENUE_REPOSITORY,
  type VenueRepository,
} from "./application/ports/venue-repository.js"
import { UnarchiveVenue } from "./application/unarchive-venue.js"
import { UpdateVenue } from "./application/update-venue.js"
import { DrizzleVenueRepository } from "./infrastructure/drizzle-venue-repository.js"
import { VenuesController } from "./presentation/venues.controller.js"

const now = () => new Date()

const providers: Provider[] = [
  {
    provide: VENUE_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleVenueRepository(db),
  },
  {
    provide: ListVenues,
    inject: [VENUE_REPOSITORY],
    useFactory: (venues: VenueRepository) => new ListVenues(venues),
  },
  {
    provide: CreateVenue,
    inject: [VENUE_REPOSITORY],
    useFactory: (venues: VenueRepository) => new CreateVenue(venues),
  },
  {
    provide: UpdateVenue,
    inject: [VENUE_REPOSITORY],
    useFactory: (venues: VenueRepository) => new UpdateVenue(venues),
  },
  {
    provide: MakeVenueDefault,
    inject: [VENUE_REPOSITORY],
    useFactory: (venues: VenueRepository) => new MakeVenueDefault(venues),
  },
  {
    provide: ArchiveVenue,
    inject: [VENUE_REPOSITORY],
    useFactory: (venues: VenueRepository) => new ArchiveVenue(venues, now),
  },
  {
    provide: UnarchiveVenue,
    inject: [VENUE_REPOSITORY],
    useFactory: (venues: VenueRepository) => new UnarchiveVenue(venues),
  },
  {
    provide: DeleteVenue,
    inject: [VENUE_REPOSITORY],
    useFactory: (venues: VenueRepository) => new DeleteVenue(venues),
  },
]

@Module({ controllers: [VenuesController], providers })
export class VenuesModule {}
