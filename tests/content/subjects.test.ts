import { describe, expect, test } from "bun:test"
import {
  containingSubjectSlug,
  isFolderNoteId,
  subjectEntrySlugFromId,
} from "../../src/lib/subject-slugs"

describe("subject folder notes", () => {
  test("detects folder notes at any depth", () => {
    expect(isFolderNoteId("mathematics/mathematics")).toBe(true)
    expect(isFolderNoteId("mathematics/index")).toBe(true)
    expect(isFolderNoteId("mathematics/linear-algebra/linear-algebra")).toBe(
      true,
    )
    expect(isFolderNoteId("mathematics/linear-algebra/index")).toBe(true)
    expect(isFolderNoteId("mathematics/linear-algebra/12-graphs")).toBe(false)
    expect(isFolderNoteId("mathematics")).toBe(false)
  })

  test("derives route slugs from folder-note ids", () => {
    expect(subjectEntrySlugFromId("mathematics/index")).toBe("mathematics")
    expect(
      subjectEntrySlugFromId("mathematics/linear-algebra/linear-algebra"),
    ).toBe("mathematics/linear-algebra")
    expect(subjectEntrySlugFromId("mathematics/linear-algebra/12-graphs")).toBe(
      "mathematics/linear-algebra/12-graphs",
    )
  })
})

describe("containingSubjectSlug", () => {
  const subjects = ["mathematics/linear-algebra", "bjj"]

  test("finds the deepest containing subject", () => {
    expect(
      containingSubjectSlug("mathematics/linear-algebra/12-graphs", subjects),
    ).toBe("mathematics/linear-algebra")
    expect(
      containingSubjectSlug("mathematics/linear-algebra", subjects),
    ).toBe("mathematics/linear-algebra")
    expect(containingSubjectSlug("bjj/moves/bridge-and-roll", subjects)).toBe(
      "bjj",
    )
  })

  test("returns undefined under organizational folders only", () => {
    expect(containingSubjectSlug("mathematics/mathematics", subjects)).toBeUndefined()
    expect(containingSubjectSlug("mecheng/cycloidal-drive", subjects)).toBeUndefined()
  })
})
