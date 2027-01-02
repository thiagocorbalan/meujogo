// @vitest-environment node
import { describe, expect, it } from "vitest"
import { ID, installed, MATCH, STYLE } from "./shell-worker-testing"

describe("leaves to the browser", () => {
  it.each([
    "/",
    "/g/racha",
    `/g/racha/sessions/${ID}`,
    `${MATCH}/x`,
    `${MATCH}/`,
    `/x${MATCH}`,
    "/g/racha/sessions/1/matches/2",
    "/g/racha/hall-of-fame",
    "/invite/abc",
    "/sign-in",
    "/offline/match",
    `https://other.example${MATCH}`,
  ])("the page %s", async (url) => {
    expect((await installed()).ask(url, { mode: "navigate" })).toBeNull()
  })

  it.each([
    ["a form sent to a match", MATCH, { method: "POST", mode: "navigate" }],
    ["the data of a match", `${MATCH}?_rsc=1`, { mode: "cors" }],
    ["a match read by a script", MATCH, { mode: "cors" }],
    ["the shell read by a script", "/offline/match", { mode: "cors" }],
    ["the headers of a file", STYLE, { method: "HEAD" }],
    ["a file of another build", "/_next/static/chunks/b.js", {}],
    ["the same file of another deployment", "/_next/static/chunks/a.js?dpl=2", {}],
    ["the same address on another site", `https://other.example${STYLE}`, {}],
    ["the API", "https://api.example/groups", { mode: "cors" }],
    ["the photo of the champion", `https://api.example/groups/racha/sessions/${ID}/champion-photo?v=1`, { mode: "no-cors" }],
    ["the ranking of a session", `https://api.example/groups/racha/sessions/${ID}/ranking`, { mode: "cors" }],
    ["the hall of fame", `https://api.example/groups/racha/hall-of-fame?season=${ID}`, { mode: "cors" }],
  ])("%s", async (_, url, asked) => {
    expect((await installed()).ask(url, asked)).toBeNull()
  })
})
