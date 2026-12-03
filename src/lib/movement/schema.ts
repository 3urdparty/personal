import { jointNames } from "./types.ts"
const vec3 = {
  type: "array",
  items: { type: "number" },
  minItems: 3,
  maxItems: 3,
}
const quat = {
  type: "array",
  items: { type: "number" },
  minItems: 4,
  maxItems: 4,
  description: "Normalized quaternion in x/y/z/w order.",
}
const anchor = {
  type: "object",
  required: ["actor", "joint", "offset"],
  properties: {
    actor: { enum: ["red", "blue"] },
    joint: { enum: jointNames },
    offset: vec3,
  },
}
const pose = {
  type: "object",
  required: ["root", "joints", "grips"],
  properties: {
    root: {
      type: "object",
      required: ["position", "rotation"],
      properties: { position: vec3, rotation: quat },
    },
    joints: {
      type: "object",
      required: jointNames,
      additionalProperties: false,
      properties: Object.fromEntries(jointNames.map((name) => [name, quat])),
    },
    grips: {
      type: "object",
      required: ["left", "right"],
      properties: {
        left: { enum: ["open", "closed"] },
        right: { enum: ["open", "closed"] },
      },
    },
  },
}
export const legacyMovementSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "Legacy BJJ MovementDocument v1",
  type: "object",
  description:
    "Times are seconds. Steps partition the timeline. Keyframes increase strictly from 0. Runtime validation additionally checks quaternions, intervals and identifiers.",
  required: [
    "schemaVersion",
    "rigId",
    "id",
    "title",
    "description",
    "kind",
    "tags",
    "sources",
    "steps",
    "keyframes",
    "contacts",
  ],
  properties: {
    schemaVersion: { const: 1 },
    rigId: { const: "bjj-humanoid-v1" },
    id: { type: "string", pattern: "^[a-z0-9]+(-[a-z0-9]+)*$" },
    title: { type: "string", minLength: 1 },
    description: { type: "string" },
    kind: { enum: ["position", "technique"] },
    tags: { type: "array", items: { type: "string", minLength: 1 } },
    sources: {
      type: "array",
      items: {
        type: "object",
        required: ["title", "url"],
        properties: {
          title: { type: "string", minLength: 1 },
          url: { type: "string", pattern: "^https://" },
        },
      },
    },
    steps: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["id", "title", "instruction", "start", "end"],
        properties: {
          id: { type: "string" },
          title: { type: "string", minLength: 1 },
          instruction: { type: "string", minLength: 1 },
          start: { type: "number", minimum: 0 },
          end: { type: "number", exclusiveMinimum: 0 },
        },
      },
    },
    keyframes: {
      type: "array",
      minItems: 2,
      maxItems: 10000,
      items: {
        type: "object",
        required: ["id", "time", "actors"],
        properties: {
          id: { type: "string" },
          time: { type: "number", minimum: 0 },
          actors: {
            type: "object",
            required: ["red", "blue"],
            properties: { red: pose, blue: pose },
          },
        },
      },
    },
    contacts: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "label", "start", "end", "source", "target", "solve"],
        properties: {
          id: { type: "string" },
          label: { type: "string", minLength: 1 },
          start: { type: "number", minimum: 0 },
          end: { type: "number", minimum: 0 },
          source: anchor,
          target: {
            oneOf: [
              anchor,
              {
                type: "object",
                required: ["point"],
                properties: { point: vec3 },
              },
            ],
          },
          solve: { type: "boolean" },
        },
      },
    },
  },
}

export const movementSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "MovementDocument",
  oneOf: [
    legacyMovementSchema,
    {
      ...legacyMovementSchema,
      title: "MovementDocument v2",
      required: [...legacyMovementSchema.required, "actors"],
      properties: {
        ...legacyMovementSchema.properties,
        schemaVersion: { const: 2 },
        rigId: { const: "humanoid-v1" },
        kind: { enum: ["position", "technique", "exercise"] },
        documentation: {
          type: "object",
          required: ["markdown"],
          properties: { markdown: { type: "string" } },
        },
        actors: {
          type: "array",
          minItems: 1,
          maxItems: 2,
          uniqueItems: true,
          items: { enum: ["red", "blue"] },
        },
        keyframes: {
          ...legacyMovementSchema.properties.keyframes,
          items: {
            ...legacyMovementSchema.properties.keyframes.items,
            properties: {
              ...legacyMovementSchema.properties.keyframes.items.properties,
              actors: {
                type: "object",
                minProperties: 1,
                additionalProperties: false,
                properties: { red: pose, blue: pose },
              },
            },
          },
        },
      },
    },
  ],
}
