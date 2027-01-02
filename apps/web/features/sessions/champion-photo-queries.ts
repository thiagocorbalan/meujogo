import { championPhotoSchema } from "@meujogo/shared"
import { REFUSED_IMAGE_TEXT } from "@meujogo/ui/components/mj/image-upload"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { apiDelete, apiUpload, codeOf } from "../../lib/api-client"
import { confirmAccount, isStillSignedIn } from "../access/access-query"
import { hallOfFameKey } from "../seasons/season-queries"
import { dayRankingQuery } from "./day-ranking-queries"
import { sessionsKey } from "./session-keys"
import { refreshAfterRefusal, sessionPathOf } from "./session-queries"

type ChampionPhotoOptions = { slug: string; sessionId: string; accountId: string }

export function useSendChampionPhoto(options: ChampionPhotoOptions) {
  return useChampionPhotoWrite<File>(options, "A foto não foi salva.", async (path, file) => {
    const { championPhotoUrl } = await apiUpload(path, file, championPhotoSchema)
    return championPhotoUrl
  })
}

export function useDeleteChampionPhoto(options: ChampionPhotoOptions) {
  return useChampionPhotoWrite<void>(options, "A foto não foi apagada.", async (path) => {
    await apiDelete(path)
    return null
  })
}

/** Any try can be repeated: sending again replaces the photo, and deleting one that is gone changes nothing. */
function useChampionPhotoWrite<Input>(
  { slug, sessionId, accountId }: ChampionPhotoOptions,
  unsaved: string,
  write: (path: string, input: Input) => Promise<string | null>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sessionsKey(slug),
    mutationFn: async (input: Input) => {
      await confirmAccount(queryClient, accountId, unsaved)
      const championPhotoUrl = await write(`${sessionPathOf(slug, sessionId)}/champion-photo`, input)
      const { queryKey } = dayRankingQuery(slug, sessionId)
      // Not in `onSuccess`, which would have the account of the last render.
      if (!isStillSignedIn(queryClient, accountId)) return
      await queryClient.cancelQueries({ queryKey })
      if (!isStillSignedIn(queryClient, accountId)) return
      queryClient.setQueryData(queryKey, (ranking) => ranking && { ...ranking, championPhotoUrl })
      void queryClient.invalidateQueries({ queryKey })
      void queryClient.invalidateQueries({ queryKey: hallOfFameKey(slug) })
    },
    networkMode: "always",
    onError: (error) => {
      if (refusedImageText(error) === null) refreshAfterRefusal(queryClient, slug, error)
    },
  })
}

/** `null` when it was not for what the file is. */
export function refusedImageText(error: Error | null): string | null {
  return ["invalid_image", "image_too_large"].includes(codeOf(error) ?? "") ? REFUSED_IMAGE_TEXT : null
}
