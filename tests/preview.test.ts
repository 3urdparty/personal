import { describe, expect, test } from "bun:test"
import {
  isEntryVisible,
  isPreviewBuild,
  isProjectVisible,
  parsePreviewFlag,
  shouldIncludeDrafts,
} from "../src/lib/preview"

describe("parsePreviewFlag", () => {
  test.each([
    "1",
    "true",
    "TRUE",
    " true ",
    "yes",
    "on",
  ])("treats %j as enabling preview", (value) => {
    expect(parsePreviewFlag(value)).toBe(true)
  })

  test.each([
    undefined,
    null,
    "",
    "0",
    "false",
    "no",
    "off",
    "anything",
  ])("treats %j as not enabling preview", (value) => {
    expect(parsePreviewFlag(value)).toBe(false)
  })
})

describe("isPreviewBuild", () => {
  test("reads PREVIEW from the supplied env", () => {
    expect(isPreviewBuild({ PREVIEW: "1" })).toBe(true)
    expect(isPreviewBuild({ PREVIEW: "false" })).toBe(false)
    expect(isPreviewBuild({})).toBe(false)
  })

  test("reads PREVIEW from process.env by default", () => {
    const previous = process.env.PREVIEW
    try {
      delete process.env.PREVIEW
      expect(isPreviewBuild()).toBe(false)
      process.env.PREVIEW = "yes"
      expect(isPreviewBuild()).toBe(true)
    } finally {
      if (previous === undefined) delete process.env.PREVIEW
      else process.env.PREVIEW = previous
    }
  })
})

describe("shouldIncludeDrafts", () => {
  test("production builds exclude drafts unless preview is on", () => {
    expect(shouldIncludeDrafts({ prod: true, preview: false })).toBe(false)
    expect(shouldIncludeDrafts({ prod: true, preview: true })).toBe(true)
  })

  test("dev builds always include drafts", () => {
    expect(shouldIncludeDrafts({ prod: false, preview: false })).toBe(true)
    expect(shouldIncludeDrafts({ prod: false, preview: true })).toBe(true)
  })
})

describe("isEntryVisible", () => {
  test("ignore always hides an entry", () => {
    expect(isEntryVisible({ ignore: true }, true)).toBe(false)
    expect(isEntryVisible({ ignore: true, draft: true }, true)).toBe(false)
    expect(isEntryVisible({ ignore: false }, false)).toBe(true)
  })

  test("drafts are visible only when drafts are included", () => {
    expect(isEntryVisible({ draft: true }, true)).toBe(true)
    expect(isEntryVisible({ draft: true }, false)).toBe(false)
    expect(isEntryVisible({ draft: false }, false)).toBe(true)
    expect(isEntryVisible({}, false)).toBe(true)
  })
})

describe("isProjectVisible", () => {
  test("shows the CI-vault Arach9 shape (draft: false, no private)", () => {
    expect(isProjectVisible({ title: "Arach9", draft: false })).toBe(true)
  })

  test("shows the local-vault Arach9 shape (private: false, no draft)", () => {
    expect(isProjectVisible({ title: "Arach9", private: false })).toBe(true)
    expect(
      isProjectVisible({ title: "Arach9", private: false, draft: false }),
    ).toBe(true)
  })

  test("hides projects marked private or draft in either dialect", () => {
    expect(isProjectVisible({ title: "House", private: true })).toBe(false)
    expect(isProjectVisible({ title: "GRE", draft: true })).toBe(false)
  })

  test("an explicit hide wins over an explicit show", () => {
    expect(
      isProjectVisible({ title: "House", private: true, draft: false }),
    ).toBe(false)
    expect(
      isProjectVisible({ title: "GRE", private: false, draft: true }),
    ).toBe(false)
  })

  test("stays hidden when neither flag is specified (safe default)", () => {
    expect(isProjectVisible({ title: "Travelling to Algeria" })).toBe(false)
  })

  test("requires a title and honours ignore", () => {
    expect(isProjectVisible({ title: "  ", private: false })).toBe(false)
    expect(isProjectVisible({ private: false })).toBe(false)
    expect(
      isProjectVisible({ title: "Arach9", private: false, ignore: true }),
    ).toBe(false)
  })
})
