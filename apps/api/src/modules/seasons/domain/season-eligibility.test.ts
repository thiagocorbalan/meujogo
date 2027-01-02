import { describe, expect, it } from "vitest"
import {
  competesForTitle,
  isListed,
  type PlayerSituation,
  type SeasonEligibility,
} from "./season-eligibility.js"

const nobody: SeasonEligibility = () => ({
  isListed: false,
  competesForTitle: false,
  competesForTopScorer: false,
})
const everybody: SeasonEligibility = () => ({
  isListed: true,
  competesForTitle: true,
  competesForTopScorer: true,
})

const REGULAR: PlayerSituation = { type: "regular", status: "active" }
const GUEST: PlayerSituation = { type: "guest", status: "active" }

describe("isListed (RN-037)", () => {
  it.each([nobody, everybody])(
    "lists an active regular, with or without the guests (%#)",
    (rule) => {
      expect(isListed(REGULAR, { includeGuests: false }, rule)).toBe(true)
      expect(isListed(REGULAR, { includeGuests: true }, rule)).toBe(true)
    }
  )

  it.each([nobody, everybody])(
    "hides an active guest until the guests are asked for (%#)",
    (rule) => {
      expect(isListed(GUEST, { includeGuests: false }, rule)).toBe(false)
      expect(isListed(GUEST, { includeGuests: true }, rule)).toBe(true)
    }
  )
})

describe("competesForTitle (RN-228)", () => {
  it.each([nobody, everybody])(
    "takes an active regular and never a guest (%#)",
    (rule) => {
      expect(competesForTitle(REGULAR, rule)).toBe(true)
      expect(competesForTitle(GUEST, rule)).toBe(false)
    }
  )
})
