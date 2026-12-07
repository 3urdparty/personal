import { describe, expect, test } from "bun:test"
import {
  isEntryVisible,
  isPreviewBuild,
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
