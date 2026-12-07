## Personal Blog / Website

- [ ] Add just file
- [ ] Add command to open today's day log and create it if it doesn't exist
- [ ] Set projects as personal and don't publish projects online
- [ ] Add SOP to website
- [ ] Add LinkedIn compatible certificates and sections
- [ ] Symlink the contents
- [ ] Expose notes via API for AI chatbot

## Draft previews

Entries with `draft: true` in their frontmatter are excluded from
production builds, so they are never published. The dev server
(`bun run dev`) always shows them.

To review drafts in a production-like build without deploying them:

```sh
bun run build:preview   # equivalent to PREVIEW=1 bun run build
bun run preview         # serve the preview build locally
```

`PREVIEW` accepts `1`, `true`, `yes`, or `on`. Because this site is fully
prerendered, preview mode is a build-time setting: a `?preview=` query
parameter cannot add pages that were not generated.

Preview builds are review artifacts only. They carry a "Draft preview
build" banner, serve `Disallow: /` in `robots.txt`, and produce no
sitemap; drafts are also kept out of the RSS feed. Never set `PREVIEW`
for the GitHub Pages deploy — `deploy.yml` builds with it explicitly off.
Pull requests get a preview build uploaded as a short-lived workflow
artifact (see `.github/workflows/preview.yml`), which is not deployed.

Projects follow a related rule: a project is listed only when it is
explicitly public — `private: false` or `draft: false` — and neither flag
marks it hidden. This covers both the local vault (`private:`) and the
vault checkout used in CI (`draft:`), which have diverged; e.g. Arach9 is
`private: false` locally and `draft: false` in CI.

## Analytics

The site supports privacy-friendly analytics via [GoatCounter](https://www.goatcounter.com)
(free for personal sites, cookieless). To enable it, create a free
GoatCounter account and set `goatCounterCode` in `src/site.config.ts` to
your site code. Until then no analytics script is loaded, and preview
builds never load it.
