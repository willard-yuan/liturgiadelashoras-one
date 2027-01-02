## Welcome to GitHub Pages

You can use the [editor on GitHub](https://github.com/liturgiadelashoras/website/edit/master/index.md) to maintain and preview the content for your website in Markdown files.

Whenever you commit to this repository, GitHub Pages will run [Jekyll](https://jekyllrb.com/) to rebuild the pages in your site, from the content in your Markdown files.

### Markdown

Markdown is a lightweight and easy-to-use syntax for styling your writing. It includes conventions for

```markdown
Syntax highlighted code block

# Header 1
## Header 2
### Header 3

- Bulleted
- List

1. Numbered
2. List

**Bold** and _Italic_ and `Code` text

[Link](url) and ![Image](src)
```

For more details see [GitHub Flavored Markdown](https://guides.github.com/features/mastering-markdown/).

### Jekyll Themes

Your Pages site will use the layout and styles from the Jekyll theme you have selected in your [repository settings](https://github.com/liturgiadelashoras/website/settings). The name of this theme is saved in the Jekyll `_config.yml` configuration file.

### Support or Contact

Having trouble with Pages? Check out our [documentation](https://help.github.com/categories/github-pages-basics/) or [contact support](https://github.com/contact) and we’ll help you sort it out.

### Information pages and footer

The information pages live in `about/`, `contact/`, `privacy/`,
`terms-conditions/` and `disclaimer/`. Keep the contact address and privacy
statements consistent with the services actually enabled on the site.

`sh scripts/build.sh` generates the human-readable `/sitemap/`, updates
`/sitemap.xml`, and adds the shared footer through `scripts/build-site-info.mjs`.
Footer styling is scoped in `css/site-info.css`; existing prayer text and
calendar styling are retained. The `/privacy/#contacto` link remains supported.
`scripts/add-analytics.mjs` then injects Umami and Microsoft Clarity into every
published HTML page in `dist`, including generated pages and `404.html`; keep
the privacy disclosure in `privacy/` in sync when these trackers change.

After building, run `python3 scripts/check-site-info.py` (Node.js must be on
PATH) to check information-page metadata, footer links, sitemap URLs, one Umami
tracker and one Clarity tag per page, and preservation of the prayer bodies.
Update the privacy disclosure and applicable consent setup before enabling
advertising; the current site has no ad scripts. Clarity enforces a valid
consent signal for EEA/UK/CH visits; no consent manager is wired up yet.

### Date and prayer reading interface

`scripts/build-sample-pages.mjs` now formats all date and prayer pages after
metadata generation, including liturgical variants. Original source documents,
URLs and SEO metadata remain unchanged. Shared styles and reading controls live
in `css/sample-pages.css` and `js/sample-reading.js` (names retained from the
approved prototypes). Red rubrics remain red; historical notes retain brown.
The chapter index is generated from each prayer's actual sections, and text
size preferences persist across prayer pages. Content and navigation work
without JavaScript. The integrity check compares every original prayer/date
body as ordered text and checks H1 and SEO tags against the metadata build.

### Automated upstream liturgical sync

`.github/workflows/sync-upstream.yml` runs twice daily (`02:15` and `14:15` UTC)
and supports manual `workflow_dispatch` runs (with optional `dry_run` and
`months` inputs). `scripts/sync-upstream.mjs` sparse-clones only the current
and upcoming month (`sync/<YYYY>/<mes>/`) from
`liturgiadelashoras/liturgiadelashoras.github.io`, adds missing liturgical
files without overwriting local fixes or pulling old 2019–2025 archives,
auto-repairs broken relative hour links inside variant subfolders, runs
`sh scripts/build.sh` and `python3 scripts/check-site-info.py` as a gate, and
pushes verified updates directly to `main` (triggering Cloudflare Git
auto-deployment). Within 3 days of month end, it also runs `--check-only` to
alert via workflow failure if the upcoming month is still missing.

### V2 neural audio pipeline (Kokoro-82M + Cloudflare R2)

`scripts/generate-audio.py` batch-generates Spanish neural MP3 tracks and
paragraph-level timestamp JSON files (`em_alex` and `ef_dora`) from the built
prayer pages in `dist/sync/` using `mlx-audio` (`Kokoro-82M-bf16`), writing to
`.audio-out/audio/<YYYY>/<mes>/`. `scripts/upload-audio-r2.mjs` uploads the
generated tracks and monthly `manifest.json` to Cloudflare R2 with long-lived
cache headers.

Set `AUDIO_BASE_URL=https://audio.liturgiadelashoras.one` in Cloudflare build
environment variables to enable V2 neural audio (with dual-voice switching,
paragraph highlight sync, and lock-screen Media Session controls). Any prayer
without a pre-generated MP3 seamlessly falls back to browser Web Speech API.
