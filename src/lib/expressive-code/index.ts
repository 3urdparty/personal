import { inlineExpressiveCode } from "./inline"

// Block rendering lives in src/plugins/remark-expressive-code.ts, which
// renders via ecRenderer at the mdast stage (#9). The satteri-expressive-code
// HAST plugin is not used: it reads language/meta from code.data, which
// this pipeline does not populate, silently degrading blocks to plaintext.
export { inlineExpressiveCode }
