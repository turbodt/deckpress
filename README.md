# Deckpress

Convert Markdown into Reveal.js slides and a Beamer PDF using editable templates.

## Installation

Deckpress requires Node.js 22.12 or later. To install the latest development
build from `main`, run:

```sh
npm install -g https://github.com/turbodt/deckpress/releases/download/dev/deckpress.tgz
deckpress --help
```

No GitHub or npm account is required.

## Quick start

```sh
deckpress init ./my-talk
npm --prefix ./my-talk install
deckpress build --input ./my-talk/slides.md --output ./output
```

The default build writes `output/web/index.html` and `output/slides.pdf`.
Use `--format web` or `--format pdf` to build just one. Serve the web directory
over HTTP, or run `npm --prefix ./my-talk run dev` after the first web build to
preview template changes. Run `deckpress build` again after editing Markdown.

Building slides requires Pandoc. PDF output also requires
a LaTeX installation with Beamer and the selected PDF engine (XeLaTeX by
default). PDF and TeX builds need FFmpeg if the deck includes video,
but do not require the presentation's npm dependencies.

### Choose a PDF engine

Use `--pdf-engine xelatex|lualatex|pdflatex` to select the engine when building
with `--format pdf` or with no format specified. For example:

```sh
deckpress build --input ./my-talk/slides.md --output ./output --format pdf --pdf-engine lualatex
```

The option is not accepted with `--format web` or `--format tex`, which do not
compile a PDF. The starter Beamer template supports all three engines. Existing
projects keep their own template: to use pdfLaTeX with an older starter, copy
the `iftex` font setup from the current `template/beamer/template.tex`. Keep any
custom `fontspec` commands in the XeLaTeX/LuaLaTeX branch. pdfLaTeX supports
fewer Unicode characters than the other engines.

### Export Beamer source

Use `--format tex` to write `output/slides.tex` without running XeLaTeX. If the
deck includes videos, their extracted PNG frames are saved alongside the `.tex`.
To compile the source yourself, run XeLaTeX from the presentation directory so
it can find images under `public/` as well as the extracted frames:

```sh
deckpress build --input ./my-talk/slides.md --output ./output --format tex
cd ./my-talk
xelatex -output-directory=../output ../output/slides.tex
xelatex -output-directory=../output ../output/slides.tex
```

## Edit your presentation

- **Content:** `slides.md`. Separate slides with `---`. An optional
  `<!-- slide-type: title -->` or `<!-- slide-type: outline -->` selects a layout.
- **Web template:** `web/styles.css`, `web/main.tsx`, and `web/slides/`.
  `web/generated/` is regenerated from Markdown; do not edit it by hand.
- **PDF template:** `beamer/template.tex`. Edit the theme, preamble, or macros,
  but keep the `% DECKPRESS_SLIDES` line where the slides should appear.
- **Assets:** put images and videos under `public/` next to the Markdown file.
  Link to them as `public/my-file.ext`. Each slide can have one `[!animation]`
  callout; its first Markdown link must point to an existing local MP4. The
  link label does not matter. Reveal plays the video, and Beamer shows a frame.

`init` copies files into a new or empty directory and never installs packages.
`build` resolves the templates and assets relative to the Markdown file and
leaves the editable templates alone. Use a dedicated output directory outside
the template and asset directories. Deckpress does not generate videos.

Only build projects whose templates you trust: web templates are executable
code and PDF templates are compiled with LaTeX.

### Add a footer

- **Web:** Add `footer: Your text` to the YAML front matter in `slides.md`.
  The footer appears on content and outline slides, not on title or video
  slides. Customize `.slide__footer` in `web/slides.css`.
- **Beamer (PDF and TeX):** The Markdown `footer:` field only affects the web.
  In `beamer/template.tex`, after `\usetheme`, uncomment
  `\setbeamertemplate{footline}[frame number]` for slide numbers or define your
  own with `\setbeamertemplate{footline}{...}`. Remove `[plain]` from the frame
  in `\TitleSlide` if you want that footer on the title slide too.

### Style individual callouts and quotes

On the web, set `--callout-background` in `web/callouts.css` to change the
default background. For a single type, use its `.callout--<type>` selector.
The starter slides show how `[!proposition]` uses `.callout--proposition` to
override the background and add a border.

For a Markdown callout such as `[!warning]`, define an environment named
`deckpress-warning` after the theme and before `\begin{document}` in
`beamer/template.tex`. The environment receives the callout title as `#1`:

```tex
\newenvironment{deckpress-warning}[1]{%
    \setbeamercolor{block title alerted}{fg=black,bg=orange!35}%
    \setbeamercolor{block body alerted}{fg=black,bg=orange!10}%
    \begin{alertblock}{#1}%
}{%
    \end{alertblock}%
}
```

Define only the types you want to customize. Without an override, callouts use
the default `block`, `exampleblock`, or `alertblock`. `[!animation]` still
produces a video frame, not a block.

Plain Markdown quotes use Beamer's `quote` environment and HTML's `blockquote`.
For a separate quote variant, write `[!quote-source]` as a callout and customize
`deckpress-quote-source` in Beamer and `.callout--quote-source` in CSS. To omit
the callout title in Beamer, accept `#1` in the environment definition but do
not render it.

## Contributing

From a checkout, use `node bin/deckpress.mjs` in place of `deckpress` to try
your changes. Run `init` into a fresh directory to test template changes,
install the generated project's npm dependencies, then run `build` as in the
quick start. Run `npm --prefix ./my-talk run check` after the web build to
type-check the generated project. The bundled `template/public/sample.mp4`
is a synthetic test pattern generated with FFmpeg's `testsrc2` filter.

## License

Deckpress is distributed under the [MIT License](LICENSE).
