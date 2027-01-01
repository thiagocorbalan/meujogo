import { useNavigation } from "../navigation/navigation"
import { hasPreviousScreen } from "./screen-history"

/** Back to where the person came from, or to the parent when the screen was opened by its address. */
export function useGoBack(parentPath: string): () => void {
  const navigation = useNavigation()
  return () => {
    if (hasPreviousScreen()) navigation.back()
    else navigation.replace(parentPath)
  }
}
