"use client"

import { useId } from "react"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ColorPicker } from "@meujogo/ui/components/mj/color-picker"
import { EmblemUpload } from "@meujogo/ui/components/mj/emblem-upload"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { IdentityPreview } from "@meujogo/ui/components/mj/identity-preview"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { SaveFailure } from "../courts/save-failure"
import { LeaveDialog } from "../forms/leave-dialog"
import { Panel } from "../forms/panel"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { ACCENT_PALETTE } from "./accent-palette"
import { IdentityDetails } from "./identity-details"
import { EmblemNotSavedError } from "./identity-queries"
import { useIdentityForm, type IdentityFormOptions } from "./use-identity-form"

const ADDRESS_START = "meujogo.app/g/"

export function IdentityScreen() {
  const { group, currentSlug, signedIn } = useCurrentGroup()

  return group && signedIn ? (
    <GroupIdentity key={group.slug} group={group} currentSlug={currentSlug} accountId={signedIn.account.id} />
  ) : null
}

function GroupIdentity({ group, currentSlug, accountId }: IdentityFormOptions) {
  const formId = useId()
  const { formRef, texts, shown, errors, guard, canManage, isLocked, ...form } = useIdentityForm({
    group,
    currentSlug,
    accountId,
  })
  const address = ADDRESS_START + shown.slug

  return (
    <DetailScreen
      title="Identidade"
      parentPath={tabPath(group.slug, "group")}
      onLeave={guard.onLeave}
      footer={
        form.isOpen ? (
          <ActionBar>
            {form.failure ? <IdentitySaveFailure error={form.failure} /> : null}
            {!canManage ? (
              <ErrorMessage>
                Você não é mais admin. O que você mudou continua aqui, mas só um admin pode salvar.
              </ErrorMessage>
            ) : null}
            <SaveButton type="submit" form={formId} isSaving={isLocked} disabled={!canManage}>
              Salvar
            </SaveButton>
          </ActionBar>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-6">
        {/* Losing the role does not take away what was typed. */}
        {canManage || form.isChanged ? (
          // The margins keep the field that takes the focus clear of the header and of the action bar.
          <form ref={formRef} id={formId} noValidate onSubmit={form.submit} className="flex flex-col gap-4 **:scroll-my-24">
            <Panel>
              <TextField
                label="Nome do grupo"
                aria-required="true"
                value={texts.name}
                onChange={(name) => form.edit("name", name)}
                onBlur={() => form.check("name")}
                error={errors.name}
                readOnly={isLocked}
              />
              <TextField
                label="Endereço do grupo"
                leading={ADDRESS_START}
                aria-required="true"
                autoCapitalize="none"
                spellCheck={false}
                value={texts.slug}
                onChange={(slug) => form.edit("slug", slug)}
                onBlur={() => form.check("slug")}
                error={errors.slug}
                readOnly={isLocked}
              />
              <EmblemUpload
                label="Emblema"
                name={shown.name}
                {...shown.colors}
                currentUrl={typeof shown.emblem === "string" ? shown.emblem : null}
                file={shown.emblem instanceof File ? shown.emblem : null}
                onFileChange={form.chooseEmblem}
                onRemove={form.removeEmblem}
                disabled={isLocked}
              />
            </Panel>
            <Panel>
              <ColorPicker
                label="Cor de destaque"
                swatch="dot"
                palette={ACCENT_PALETTE}
                value={texts.accentColor}
                onChange={(color) => form.edit("accentColor", color)}
                onRemove={() => form.edit("accentColor", "")}
                error={errors.accentColor}
                suggestion={form.suggestedColor}
                disabled={isLocked}
              />
            </Panel>
          </form>
        ) : (
          <IdentityDetails group={group} address={address} />
        )}
        <IdentityPreview
          name={shown.name}
          emblem={shown.emblem}
          {...shown.colors}
          address={address}
        />
      </div>
      <LeaveDialog open={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
    </DetailScreen>
  )
}

function IdentitySaveFailure({ error }: { error: Error }) {
  if (!(error instanceof EmblemNotSavedError)) return <SaveFailure error={error} />
  const outcome = error.wasRemoval ? "emblema não saiu." : "emblema não subiu."
  return (
    <SaveFailure
      error={error.cause}
      context={error.wereDetailsSaved ? `O resto foi salvo, mas o ${outcome}` : `O ${outcome}`}
    />
  )
}
