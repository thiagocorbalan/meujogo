import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from "@nestjs/common"
import {
  createVenueRequestSchema,
  updateVenueRequestSchema,
  venueListSchema,
  venueSchema,
  type CreateVenueRequest,
  type UpdateVenueRequest,
  type VenueList,
  type Venue as VenueResponse,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ArchiveVenue } from "../application/archive-venue.js"
import { CreateVenue } from "../application/create-venue.js"
import { DeleteVenue } from "../application/delete-venue.js"
import { ListVenues } from "../application/list-venues.js"
import { MakeVenueDefault } from "../application/make-venue-default.js"
import { UnarchiveVenue } from "../application/unarchive-venue.js"
import { UpdateVenue } from "../application/update-venue.js"
import type { Venue } from "../domain/venue.js"

@Controller("groups/:slug/venues")
export class VenuesController {
  constructor(
    private readonly listVenues: ListVenues,
    private readonly createVenue: CreateVenue,
    private readonly updateVenue: UpdateVenue,
    private readonly makeVenueDefault: MakeVenueDefault,
    private readonly archiveVenue: ArchiveVenue,
    private readonly unarchiveVenue: UnarchiveVenue,
    private readonly deleteVenue: DeleteVenue
  ) {}

  @Get()
  @RequireGroupRole("player")
  async list(@CurrentGroup() { groupId }: GroupAccess): Promise<VenueList> {
    const venues = await this.listVenues.execute(groupId)
    return venueListSchema.parse({ venues: venues.map(toResponse) })
  }

  @Post()
  @RequireGroupRole("admin")
  async create(
    @CurrentGroup() { groupId }: GroupAccess,
    @Body(new ZodValidationPipe(createVenueRequestSchema))
    venue: CreateVenueRequest
  ): Promise<VenueResponse> {
    return toResponse(await this.createVenue.execute({ groupId, venue }))
  }

  @Patch(":id")
  @RequireGroupRole("admin")
  async update(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("id", UuidParamPipe) venueId: string,
    @Body(new ZodValidationPipe(updateVenueRequestSchema))
    changes: UpdateVenueRequest
  ): Promise<VenueResponse> {
    return toResponse(
      await this.updateVenue.execute({ groupId, venueId }, changes)
    )
  }

  @Post(":id/default")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async makeDefault(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("id", UuidParamPipe) venueId: string
  ): Promise<VenueResponse> {
    return toResponse(await this.makeVenueDefault.execute({ groupId, venueId }))
  }

  @Post(":id/archive")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async archive(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("id", UuidParamPipe) venueId: string
  ): Promise<VenueResponse> {
    return toResponse(await this.archiveVenue.execute({ groupId, venueId }))
  }

  @Post(":id/unarchive")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async unarchive(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("id", UuidParamPipe) venueId: string
  ): Promise<VenueResponse> {
    return toResponse(await this.unarchiveVenue.execute({ groupId, venueId }))
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireGroupRole("admin")
  async delete(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("id", UuidParamPipe) venueId: string
  ): Promise<void> {
    await this.deleteVenue.execute({ groupId, venueId })
  }
}

function toResponse(venue: Venue): VenueResponse {
  return venueSchema.parse({ ...venue, isArchived: venue.archivedAt !== null })
}
