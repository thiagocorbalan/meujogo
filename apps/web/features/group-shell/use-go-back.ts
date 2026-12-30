import { useRouter } from "next/navigation"
import { hasPreviousScreen } from "./screen-history"

/** Back to where the person came from, or to the parent when the screen was opened by its address. */
export function useGoBack(parentPath: string): () => void {
  const router = useRouter()
  return () => {
    if (hasPreviousScreen()) router.back()
    else router.replace(parentPath)
  }
}
