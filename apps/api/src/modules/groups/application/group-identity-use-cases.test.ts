import { describe, expect, it } from "vitest"
import { ForbiddenError, NotFoundError } from "../../../kernel/domain-error.js"
import type { GroupRole } from "../../../kernel/group-role.js"
import { InvalidImageError } from "../../../kernel/image-errors.js"
import {
  IdentityBusyError,
  LowContrastError,
  SlugLimitReachedError,
  SlugTakenError,
} from "../domain/group-identity-errors.js"
import { ChangeGroupEmblem } from "./change-group-emblem.js"
import type {
  EditorRef,
  GroupIdentityRepository,
  LockedGroupIdentity,
} from "./ports/group-identity-repository.js"
import { RemoveGroupEmblem } from "./remove-group-emblem.js"
import { UpdateGroupIdentity } from "./update-group-identity.js"

const editor: EditorRef = { groupId: "group_1", memberId: "member_1" }

interface Row {
  name: string
  slug: string
  accentColor: string | null
  emblemKey: string | null
}

/** One edition at a time, saved only when the work ends well, as a transaction does. */
class FakeIdentities implements GroupIdentityRepository {
  editorRole: GroupRole | null = "admin"
  row: Row = {
    name: "Racha",
    slug: "racha",
    accentColor: null,
    emblemKey: "old.webp",
  }
  oldSlugs = new Set<string>()
  readonly takenByOthers = new Set<string>(["fut", "old-of-fut"])
  editions = 0
  private lastEdition: Promise<unknown> = Promise.resolve()

  edit<Result>(
    editor: EditorRef,
    work: (identity: LockedGroupIdentity) => Promise<Result>
  ): Promise<Result> {
    const edition = this.lastEdition.then(() => this.editAlone(editor, work))
    this.lastEdition = edition.catch(() => undefined)
    return edition
  }

  private async editAlone<Result>(
    { groupId }: EditorRef,
    work: (identity: LockedGroupIdentity) => Promise<Result>
  ) {
    this.editions += 1
    const row = { ...this.row }
    const oldSlugs = new Set(this.oldSlugs)
    const result = await work({
      editorRole: this.editorRole,
      slug: row.slug,
      takeSlug: async (slug) => {
        if (this.takenByOthers.has(slug)) return false
        oldSlugs.add(row.slug)
        oldSlugs.delete(slug)
        row.slug = slug
        return true
      },
      countOldSlugs: async () => oldSlugs.size,
      save: async ({ name, accentColor }) => {
        row.name = name ?? row.name
        if (accentColor !== undefined) row.accentColor = accentColor
        return { id: groupId, ...row }
      },
      replaceEmblem: async (emblemKey) => {
        const previousKey = row.emblemKey
        row.emblemKey = emblemKey
        return { previousKey }
      },
    })
    this.row = row
    this.oldSlugs = oldSlugs
    return result
  }
}

describe("UpdateGroupIdentity (UC-31)", () => {
  function setup() {
    const identities = new FakeIdentities()
    const update = new UpdateGroupIdentity(identities)
    return {
      identities,
      update: (changes: Parameters<typeof update.execute>[1]) =>
        update.execute(editor, changes),
    }
  }

  it("changes only the fields it receives and answers the group", async () => {
    const { identities, update } = setup()

    await expect(update({ name: "Racha do Zé" })).resolves.toEqual({
      id: "group_1",
      name: "Racha do Zé",
      slug: "racha",
      accentColor: null,
      emblemKey: "old.webp",
      role: "admin",
    })
    await update({ accentColor: "#2F6FD6" })

    expect(identities.row).toEqual({
      name: "Racha do Zé",
      slug: "racha",
      accentColor: "#2F6FD6",
      emblemKey: "old.webp",
    })
    expect(identities.oldSlugs).toEqual(new Set())
  })

  it("takes the color off alone and keeps the rest", async () => {
    const { identities, update } = setup()
    identities.row.accentColor = "#2F6FD6"

    await expect(update({ accentColor: null })).resolves.toMatchObject({
      accentColor: null,
    })
    expect(identities.row).toEqual({
      name: "Racha",
      slug: "racha",
      accentColor: null,
      emblemKey: "old.webp",
    })
  })

  it("takes the color off along with a new name and address", async () => {
    const { identities, update } = setup()
    identities.row.accentColor = "#2F6FD6"

    await update({ name: "Outro", slug: "outro", accentColor: null })

    expect(identities.row).toEqual({
      name: "Outro",
      slug: "outro",
      accentColor: null,
      emblemKey: "old.webp",
    })
  })

  it("takes no color off a group without one", async () => {
    const { update } = setup()

    await expect(update({ accentColor: null })).resolves.toMatchObject({
      accentColor: null,
    })
  })

  it("keeps the old address of the group when it changes (RN-015)", async () => {
    const { identities, update } = setup()

    await expect(update({ slug: "racha-do-ze" })).resolves.toMatchObject({
      slug: "racha-do-ze",
    })
    expect(identities.oldSlugs).toEqual(new Set(["racha"]))
  })

  it("lets the group go back to an address that was its own", async () => {
    const { identities, update } = setup()
    await update({ slug: "racha-do-ze" })

    await expect(update({ slug: "racha" })).resolves.toMatchObject({
      slug: "racha",
    })
    expect(identities.oldSlugs).toEqual(new Set(["racha-do-ze"]))
  })

  it("changes nothing with the current address", async () => {
    const { identities, update } = setup()

    await expect(update({ slug: "racha" })).resolves.toMatchObject({
      slug: "racha",
    })
    expect(identities.oldSlugs).toEqual(new Set())
  })

  it.each([
    ["in use by another group", "fut"],
    ["reserved by another group", "old-of-fut"],
  ])("refuses an address %s and saves nothing", async (_case, slug) => {
    const { identities, update } = setup()

    await expect(update({ name: "Outro", slug })).rejects.toBeInstanceOf(
      SlugTakenError
    )
    expect(identities.row).toMatchObject({ name: "Racha", slug: "racha" })
  })

  it("keeps at most 50 old addresses, and still lets the group go back", async () => {
    const { identities, update } = setup()
    for (let index = 1; index <= 50; index += 1) {
      await update({ slug: `racha-${index}` })
    }
    expect(identities.oldSlugs.size).toBe(50)

    await expect(update({ slug: "racha-51" })).rejects.toBeInstanceOf(
      SlugLimitReachedError
    )
    expect(identities.row.slug).toBe("racha-50")
    await expect(update({ slug: "racha" })).resolves.toMatchObject({
      slug: "racha",
    })
    expect(identities.oldSlugs.size).toBe(50)
  })

  it.each([
    ["#FFFFFF", "light", "#8D8D8D"],
    ["#000000", "dark", "#616161"],
  ])(
    "refuses %s, which fades on %s, with the nearest tone",
    async (accentColor, background, suggestedColor) => {
      const { identities, update } = setup()

      const error = await update({ name: "Outro", accentColor }).catch(
        (reason: unknown) => reason
      )

      expect(error).toBeInstanceOf(LowContrastError)
      expect(error).toMatchObject({
        field: "accentColor",
        details: { background, suggestedColor },
      })
      expect(identities.editions).toBe(0)
    }
  )

  it.each([
    ["moderator", ForbiddenError],
    ["player", ForbiddenError],
    [null, NotFoundError],
  ] as const)(
    "refuses who became %s after the guard",
    async (role, expected) => {
      const { identities, update } = setup()
      identities.editorRole = role

      await expect(
        update({ name: "Outro", slug: "fut" })
      ).rejects.toBeInstanceOf(expected)
      expect(identities.row.name).toBe("Racha")
    }
  )

  it("lets the owner edit", async () => {
    const { identities, update } = setup()
    identities.editorRole = "owner"

    await expect(update({ name: "Outro" })).resolves.toMatchObject({
      name: "Outro",
      role: "owner",
    })
  })
})

class FakeImages {
  readonly saved = new Set<string>(["old.webp"])
  readonly deletions: string[] = []
  private count = 0

  async save() {
    const key = `new-${(this.count += 1)}.webp`
    this.saved.add(key)
    return key
  }

  async delete(key: string) {
    this.deletions.push(key)
    this.saved.delete(key)
  }

  urlOf(key: string) {
    return `https://api/uploads/${key}`
  }
}

describe("ChangeGroupEmblem (RN-015, RN-183)", () => {
  function setup() {
    const identities = new FakeIdentities()
    const images = new FakeImages()
    const change = () =>
      new ChangeGroupEmblem(identities, images).execute(
        editor,
        new Uint8Array([1])
      )
    return { identities, images, change }
  }

  it("saves the new emblem and deletes the old one", async () => {
    const { identities, images, change } = setup()

    await expect(change()).resolves.toBe("https://api/uploads/new-1.webp")

    expect(identities.row.emblemKey).toBe("new-1.webp")
    expect([...images.saved]).toEqual(["new-1.webp"])
  })

  it("has nothing to delete on the first emblem", async () => {
    const { identities, images, change } = setup()
    identities.row.emblemKey = null

    await change()

    expect([...images.saved]).toEqual(["old.webp", "new-1.webp"])
  })

  it("keeps the old emblem when the file is not an image", async () => {
    const { identities, images, change } = setup()
    images.save = () => Promise.reject(new InvalidImageError())

    await expect(change()).rejects.toBeInstanceOf(InvalidImageError)
    expect(identities.row.emblemKey).toBe("old.webp")
    expect([...images.saved]).toEqual(["old.webp"])
  })

  it.each([new Error("boom"), new IdentityBusyError()])(
    "deletes the new file when the database answers %s",
    async (failure) => {
      const { identities, images, change } = setup()
      identities.edit = () => Promise.reject(failure)

      await expect(change()).rejects.toBe(failure)
      expect([...images.saved]).toEqual(["old.webp"])
    }
  )

  it.each([
    ["player", ForbiddenError],
    ["moderator", ForbiddenError],
    [null, NotFoundError],
  ] as const)(
    "refuses who became %s after the guard and leaves no file",
    async (role, expected) => {
      const { identities, images, change } = setup()
      identities.editorRole = role

      await expect(change()).rejects.toBeInstanceOf(expected)
      expect(identities.row.emblemKey).toBe("old.webp")
      expect([...images.saved]).toEqual(["old.webp"])
    }
  )
})

describe("RemoveGroupEmblem (RN-015)", () => {
  function setup() {
    const identities = new FakeIdentities()
    const images = new FakeImages()
    const removal = new RemoveGroupEmblem(identities, images)
    const change = new ChangeGroupEmblem(identities, images)
    return {
      identities,
      images,
      remove: () => removal.execute(editor),
      change: () => change.execute(editor, new Uint8Array([1])),
    }
  }

  it("leaves the group without an emblem and deletes the file after saving", async () => {
    const { identities, images, remove } = setup()
    const keysAtDeletion: (string | null)[] = []
    const deleteFile = images.delete.bind(images)
    images.delete = async (key) => {
      keysAtDeletion.push(identities.row.emblemKey)
      await deleteFile(key)
    }

    await remove()

    expect(identities.row).toEqual({
      name: "Racha",
      slug: "racha",
      accentColor: null,
      emblemKey: null,
    })
    expect(keysAtDeletion).toEqual([null])
    expect(images.deletions).toEqual(["old.webp"])
  })

  it("deletes the file only once when repeated", async () => {
    const { identities, images, remove } = setup()

    await Promise.all([remove(), remove()])
    await remove()

    expect(identities.row.emblemKey).toBeNull()
    expect(images.deletions).toEqual(["old.webp"])
  })

  it.each([new Error("boom"), new IdentityBusyError()])(
    "deletes nothing when the database answers %s",
    async (failure) => {
      const { identities, images, remove } = setup()
      identities.edit = () => Promise.reject(failure)

      await expect(remove()).rejects.toBe(failure)
      expect(images.deletions).toEqual([])
    }
  )

  it.each([
    ["player", ForbiddenError],
    ["moderator", ForbiddenError],
    [null, NotFoundError],
  ] as const)(
    "refuses who became %s after the guard and keeps the emblem",
    async (role, expected) => {
      const { identities, images, remove } = setup()
      identities.editorRole = role

      await expect(remove()).rejects.toBeInstanceOf(expected)
      expect(identities.row.emblemKey).toBe("old.webp")
      expect(images.deletions).toEqual([])
    }
  )

  it.each([
    ["change first", ["change", "remove"]],
    ["removal first", ["remove", "change"]],
  ] as const)(
    "leaves no orphan file along with a change at the same time, %s",
    async (_case, order) => {
      const { identities, images, ...actions } = setup()

      await Promise.all(order.map((action) => actions[action]()))

      const { emblemKey } = identities.row
      expect([...images.saved]).toEqual(emblemKey ? [emblemKey] : [])
      expect(images.deletions).toContain("old.webp")
      expect(new Set(images.deletions).size).toBe(images.deletions.length)
    }
  )
})
