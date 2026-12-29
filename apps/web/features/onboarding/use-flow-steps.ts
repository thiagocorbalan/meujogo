import { useEffect, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { hasPreviousScreen } from "../group-shell/screen-history"
import { countEntriesBehind, rewind } from "./flow-history"
import { readStep, STEPS, type Step } from "./group-draft"

const FLOW_PATH = "/new-group"
/** A second tap of the same gesture would land on a button of the next step. */
const DOUBLE_TAP_MS = 400

type FlowStepsOptions = {
  /** The first step without an answer, which the address cannot pass. */
  missingStep: Step
  /** The steps the person went on from. Called while drawing. */
  onPass: (steps: Step[]) => void
}

/** The step of the flow lives in the address, one entry of the history for each. */
export function useFlowSteps({ missingStep, onPass }: FlowStepsOptions) {
  const router = useRouter()
  const addressStep = readStep(useSearchParams().get("step"))
  const reachableStep = Math.min(addressStep ?? 1, missingStep) as Step
  const [lastStep, setLastStep] = useState(reachableStep)
  const [isLeaving, setIsLeaving] = useState(false)
  // On the way out the history goes back over the steps, and the screen stays as it was.
  const step = isLeaving ? lastStep : reachableStep
  if (step !== lastStep) {
    setLastStep(step)
    onPass(STEPS.filter((candidate) => candidate >= lastStep && candidate < step))
  }

  const movedAt = useRef(0)
  const isOpen = useRef(false)
  useEffect(() => {
    if (isLeaving) return
    keepAddressAt(step, { routedStep: addressStep, hasStepsBehind: isOpen.current })
    isOpen.current = true
  }, [step, addressStep, isLeaving])

  function holdTaps() {
    movedAt.current = Date.now()
  }

  function goForward() {
    holdTaps()
    window.history.pushState(null, "", addressOf(step + 1))
  }

  /** The step on screen can be another one by the time an answer of the API asks for this. */
  function goTo(target: Step): boolean {
    const current = readAddress().step ?? 1
    if (target === current) return false
    holdTaps()
    window.history.go(target - current)
    return true
  }

  function goBack() {
    holdTaps()
    if (step > 1) {
      window.history.back()
      return
    }
    const stepsBehind = countEntriesBehind(FLOW_PATH, 0, { acrossDocuments: true })
    const hasScreenBefore = hasPreviousScreen() && window.navigation.currentEntry?.index !== stepsBehind
    if (hasScreenBefore) window.history.go(-stepsBehind - 1)
    else rewind(countEntriesBehind(FLOW_PATH, 0), () => router.replace("/"))
  }

  /** Leaves no step behind the next screen. */
  function leaveTo(path: string) {
    setIsLeaving(true)
    const current = readAddress().step ?? 1
    rewind(countEntriesBehind(FLOW_PATH, current - 1), () => router.replace(path))
  }

  return {
    step,
    isLeaving,
    /** Read at the moment of a tap, because a second one can come before the screen is drawn again. */
    hasJustMoved: () => Date.now() - movedAt.current < DOUBLE_TAP_MS,
    holdTaps,
    goForward,
    goTo,
    goBack,
    leaveTo,
  }
}

const addressOf = (step: number) => `?step=${String(step)}`

function readAddress(): { step: Step | null; hasStep: boolean } {
  const value = new URLSearchParams(window.location.search).get("step")
  return { step: readStep(value), hasStep: value !== null }
}

/** Takes the address back to `step` when it asks for one that is invalid or still out of reach. */
function keepAddressAt(
  step: Step,
  { routedStep, hasStepsBehind }: { routedStep: Step | null; hasStepsBehind: boolean }
): void {
  const { step: current, hasStep } = readAddress()
  // The router is still on its way to the address.
  if (current !== routedStep) return
  if (current === step || (!hasStep && step === 1)) return
  if (current !== null && hasStepsBehind) window.history.go(step - current)
  else window.history.replaceState(null, "", addressOf(step))
}
