import {
  Body,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
} from "@nestjs/common"
import {
  createFeatureFlagRequestSchema,
  setFeatureFlagOverrideRequestSchema,
  updateFeatureFlagRequestSchema,
  type CreateFeatureFlagRequest,
  type FeatureFlag,
  type FeatureFlagList,
  type FeatureFlagOverride,
  type SetFeatureFlagOverrideRequest,
  type UpdateFeatureFlagRequest,
} from "@meujogo/shared"
import { AdminController } from "../../../http/admin-controller.decorator.js"
import {
  AuditNotes,
  AuditedAction,
  CurrentAuditNotes,
} from "../../../http/audited-action.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireRecentSignIn } from "../../../http/recent-sign-in.guard.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { ChangeFlagDefault } from "../application/change-flag-default.js"
import { CreateFlag } from "../application/create-flag.js"
import { ListFlags } from "../application/list-flags.js"
import { RemoveFlagOverride } from "../application/remove-flag-override.js"
import { RemoveFlag } from "../application/remove-flag.js"
import { SetFlagOverride } from "../application/set-flag-override.js"
import { FlagKeyParamPipe } from "./flag-key-param.pipe.js"
import { presentFlag, presentFlags, presentOverride } from "./flag-presenter.js"

const FLAG_IN_PATH = { type: "feature_flag", param: "key" }
const CREATED_FLAG = { type: "feature_flag", responseField: "key" }

@AdminController("flags")
export class FlagsController {
  constructor(
    private readonly listFlags: ListFlags,
    private readonly createFlag: CreateFlag,
    private readonly changeFlagDefault: ChangeFlagDefault,
    private readonly removeFlag: RemoveFlag,
    private readonly setFlagOverride: SetFlagOverride,
    private readonly removeFlagOverride: RemoveFlagOverride
  ) {}

  @Get()
  async list(): Promise<FeatureFlagList> {
    return presentFlags(await this.listFlags.execute())
  }

  @Post()
  @RequireRecentSignIn()
  @AuditedAction({ action: "flag.create", target: CREATED_FLAG })
  async create(
    @Body(new ZodValidationPipe(createFeatureFlagRequestSchema))
    request: CreateFeatureFlagRequest,
    @CurrentAuditNotes() notes: AuditNotes
  ): Promise<FeatureFlag> {
    const flag = await this.createFlag.execute(request)
    notes.add({ previous: null, current: flag.enabledByDefault })
    return presentFlag(flag)
  }

  @Patch(":key")
  @RequireRecentSignIn()
  @AuditedAction({ action: "flag.change_default", target: FLAG_IN_PATH })
  async changeDefault(
    @Param("key", FlagKeyParamPipe) key: string,
    @Body(new ZodValidationPipe(updateFeatureFlagRequestSchema))
    { enabledByDefault }: UpdateFeatureFlagRequest,
    @CurrentAuditNotes() notes: AuditNotes
  ): Promise<FeatureFlag> {
    const { flag, previous } = await this.changeFlagDefault.execute(
      key,
      enabledByDefault
    )
    notes.add({ previous, current: enabledByDefault })
    return presentFlag(flag)
  }

  @Delete(":key")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireRecentSignIn()
  @AuditedAction({ action: "flag.remove", target: FLAG_IN_PATH })
  async remove(
    @Param("key", FlagKeyParamPipe) key: string,
    @CurrentAuditNotes() notes: AuditNotes
  ): Promise<void> {
    const { previous } = await this.removeFlag.execute(key)
    notes.add({ previous, current: null })
  }

  @Put(":key/groups/:groupId")
  @RequireRecentSignIn()
  @AuditedAction({ action: "flag.set_override", target: FLAG_IN_PATH })
  async setOverride(
    @Param("key", FlagKeyParamPipe) key: string,
    @Param("groupId", UuidParamPipe) groupId: string,
    @Body(new ZodValidationPipe(setFeatureFlagOverrideRequestSchema))
    { enabled }: SetFeatureFlagOverrideRequest,
    @CurrentUser() user: AuthenticatedUser,
    @CurrentAuditNotes() notes: AuditNotes
  ): Promise<FeatureFlagOverride> {
    const { override, previous } = await this.setFlagOverride.execute({
      key,
      groupId,
      enabled,
      updatedBy: user.id,
    })
    notes.add({ groupId, previous, current: enabled })
    return presentOverride(override)
  }

  @Delete(":key/groups/:groupId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireRecentSignIn()
  @AuditedAction({ action: "flag.remove_override", target: FLAG_IN_PATH })
  async removeOverride(
    @Param("key", FlagKeyParamPipe) key: string,
    @Param("groupId", UuidParamPipe) groupId: string,
    @CurrentAuditNotes() notes: AuditNotes
  ): Promise<void> {
    const { previous } = await this.removeFlagOverride.execute({ key, groupId })
    notes.add({ groupId, previous, current: null })
  }
}
