import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const filterPath = fileURLToPath(new URL('./slides.lua', import.meta.url));

const run = (command, args, options = {}) => {
    const result = spawnSync(command, args, {
        cwd: options.cwd,
        encoding: 'utf8',
        input: options.input,
        env: {...process.env, ...options.env},
        maxBuffer: 20 * 1024 * 1024,
    });

    if (result.error) {
        throw new Error(`Could not start ${command}: ${result.error.message}`);
    }

    if (result.status !== 0) {
        throw new Error(`\`${command} ${args.join(' ')}\` failed.\n${result.stdout ?? ''}${result.stderr ?? ''}`);
    }

    return {stdout: result.stdout, stderr: result.stderr};
};

const pandocJson = (input) => run('pandoc', ['-f', 'markdown', '-t', 'json'], {input}).stdout;

// Obsidian callouts:
//   > [!definition] Definition
//   > Text...
// become pandoc fenced divs. The AST renderer reads their classes and title;
// the Beamer filter turns them into native blocks.
const convertCallouts = (markdown) => {
    const lines = markdown.split('\n');
    const output = [];

    for (let index = 0; index < lines.length; index++) {
        const match = lines[index].match(/^>\s*\[!([\w-]+)\][+-]?\s*(.*)$/);
        if (!match) {
            output.push(lines[index]);
            continue;
        }

        const type = match[1].toLowerCase();
        const title = (match[2].trim() || type.charAt(0).toUpperCase() + type.slice(1)).replace(/"/g, '”');
        const body = [];
        let cursor = index + 1;

        // A line without `>` closes the callout, so consecutive callouts only
        // need one blank line between them (as in Obsidian).
        while (cursor < lines.length && lines[cursor].startsWith('>')) {
            body.push(lines[cursor].replace(/^>\s?/, ''));
            cursor++;
        }

        output.push(`::: {.callout .callout-${type} title="${title}"}`);
        output.push(...body);
        output.push(':::');
        index = cursor - 1;
    }

    return output.join('\n');
};

const inlineText = (node) => {
    if (!node || typeof node !== 'object') {
        return '';
    }

    switch (node.t) {
        case 'Str':
        case 'Code':
            return Array.isArray(node.c) ? node.c[node.t === 'Code' ? 1 : 0] : node.c;
        case 'Space':
        case 'SoftBreak':
        case 'LineBreak':
            return ' ';
        case 'Math':
            return node.c[1];
        case 'Emph':
        case 'Strong':
        case 'Strikeout':
        case 'Superscript':
        case 'Subscript':
        case 'SmallCaps':
        case 'Underline':
            return node.c.map(inlineText).join('');
        case 'Quoted':
            return node.c[1].map(inlineText).join('');
        case 'Cite':
            return node.c[1].map(inlineText).join('');
        case 'Span':
            return node.c[1].map(inlineText).join('');
        case 'Link':
        case 'Image':
            return node.c[1].map(inlineText).join('');
        default:
            return '';
    }
};

const metaText = (meta, key) => {
    const value = meta[key];
    if (!value) {
        return '';
    }
    if (value.t === 'MetaString') {
        return value.c;
    }
    if (value.t === 'MetaInlines') {
        return value.c.map(inlineText).join('').trim();
    }
    if (value.t === 'MetaBlocks') {
        return value.c
            .map((block) => (block.c ? block.c.map(inlineText).join('') : ''))
            .join(' ')
            .trim();
    }
    return '';
};

const renderAnimationFrame = (root, workDir, slide, index) => {
    const image = path.join(workDir, `animation-frame-${slideNumber(index)}.png`);
    run('ffmpeg', ['-y', '-i', path.join(root, slide.video), '-vf', 'thumbnail', '-frames:v', '1', image]);
    return image;
};

// ---------------------------------------------------------------------------
// Pandoc AST → TSX
// ---------------------------------------------------------------------------

const pad = (level) => '    '.repeat(level);
const line = (level, text) => `${pad(level)}${text}`;

const jsxText = (text) => {
    if (text === '') {
        return '';
    }
    // JSX text cannot contain braces or angle brackets, and `&` can be read as
    // an HTML entity. Everything else is valid as literal text.
    return /[<>{}\n&]/.test(text) ? `{${JSON.stringify(text)}}` : text;
};

const jsxAttr = (name, value) => {
    if (value === undefined || value === null || value === '') {
        return '';
    }
    return /^[^"\\\n<>{}&]*$/.test(value) ? ` ${name}="${value}"` : ` ${name}={${JSON.stringify(value)}}`;
};

const elementAttrs = (attr) => {
    const [id, classes] = attr;
    const attrs = [];
    if (id) {
        attrs.push(jsxAttr('id', id));
    }
    if (classes && classes.length > 0) {
        attrs.push(jsxAttr('className', classes.join(' ')));
    }
    return attrs.join('');
};

const webAsset = (url) => url.replace(/^public\//, './');

const renderInlines = (nodes) => nodes.map(renderInline).join('');

const renderInline = (node) => {
    switch (node.t) {
        case 'Str':
            return jsxText(node.c);
        case 'Space':
        case 'SoftBreak':
            return ' ';
        case 'LineBreak':
            return '<br />';
        case 'Emph':
            return `<em>${renderInlines(node.c)}</em>`;
        case 'Strong':
            return `<strong>${renderInlines(node.c)}</strong>`;
        case 'Strikeout':
            return `<del>${renderInlines(node.c)}</del>`;
        case 'Superscript':
            return `<sup>${renderInlines(node.c)}</sup>`;
        case 'Subscript':
            return `<sub>${renderInlines(node.c)}</sub>`;
        case 'SmallCaps':
            return `<span className="small-caps">${renderInlines(node.c)}</span>`;
        case 'Underline':
            return `<u>${renderInlines(node.c)}</u>`;
        case 'Code':
            return `<code>${jsxText(node.c[1])}</code>`;
        case 'Math': {
            const display = node.c[0].t === 'DisplayMath';
            return `<Formula tex={${JSON.stringify(node.c[1])}}${display ? ' display' : ''} />`;
        }
        case 'Link': {
            const [attr, inlines, target] = node.c;
            const [url, title] = target;
            const attrs = `${elementAttrs(attr)}${jsxAttr('href', webAsset(url))}${jsxAttr('title', title)}`;
            return `<a${attrs}>${renderInlines(inlines)}</a>`;
        }
        case 'Image': {
            const [attr, inlines, target] = node.c;
            const [url, title] = target;
            const attrs = `${elementAttrs(attr)}${jsxAttr('src', webAsset(url))}${jsxAttr(
                'alt',
                inlineText(inlines),
            )}${jsxAttr('title', title)}`;
            return `<img${attrs} />`;
        }
        case 'Quoted': {
            const [kind, inlines] = node.c;
            const [open, close] = kind.t === 'SingleQuote' ? ['‘', '’'] : ['“', '”'];
            return `${open}${renderInlines(inlines)}${close}`;
        }
        case 'Cite':
            return renderInlines(node.c[1]);
        case 'Span': {
            const [attr, inlines] = node.c;
            return `<span${elementAttrs(attr)}>${renderInlines(inlines)}</span>`;
        }
        default:
            throw new Error(`Unsupported inline node: ${node.t}`);
    }
};

const isPause = (block) => block.t === 'Para' && block.c.map(inlineText).join('').trim() === '. . .';

const SLIDE_TYPES = new Set(['title', 'outline', 'content', 'animation']);
const SLIDE_TYPE_PATTERN = /^\s*<!--\s*slide-type\s*:\s*([\w-]+)\s*-->\s*$/i;

const slideTypeMarker = (block) => {
    if (block?.t !== 'RawBlock' || block.c[0] !== 'html') {
        return null;
    }
    const match = block.c[1].match(SLIDE_TYPE_PATTERN);
    return match ? match[1].toLowerCase() : null;
};

const validateVideo = (root, video, slideNumber) => {
    // Vite serves public/ at the site root; other local paths cannot be used by the web deck.
    if (!/^public\/[\w./-]+\.mp4$/i.test(video) || video.split('/').includes('..')) {
        throw new Error(`Slide ${slideNumber}: video must be an .mp4 file under public/ (no parent paths).`);
    }
    const file = path.join(root, video);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
        throw new Error(`Slide ${slideNumber}: video not found: ${video}`);
    }
    return video;
};

const singleInline = (blocks) => {
    if (blocks.length === 1 && (blocks[0].t === 'Plain' || blocks[0].t === 'Para')) {
        return renderInlines(blocks[0].c);
    }
    return null;
};

const renderListItem = (blocks, level) => {
    const inline = singleInline(blocks);
    if (inline !== null) {
        return line(level, `<li>${inline}</li>`);
    }

    return [line(level, '<li>'), renderBlocks(blocks, level + 1), line(level, '</li>')].join('\n');
};

const renderCallout = (attr, children, level) => {
    const [id, classes, pairs] = attr;
    const title = pairs.find(([key]) => key === 'title')?.[1];
    const calloutClasses = classes.map((className) =>
        className.startsWith('callout-') ? `callout--${className.slice('callout-'.length)}` : className,
    );
    const lines = [line(level, `<div${elementAttrs([id, calloutClasses])}>`)];
    if (title) {
        lines.push(line(level + 1, `<div className="callout__title">${jsxText(title)}</div>`));
    }
    lines.push(renderBlocks(children, level + 1));
    lines.push(line(level, '</div>'));
    return lines.filter(Boolean).join('\n');
};

const renderTableCell = (cell, tag, level) => {
    const [, , rowspan, colspan, blocks] = cell;
    const attrs = [
        rowspan > 1 ? ` rowSpan={${rowspan}}` : '',
        colspan > 1 ? ` colSpan={${colspan}}` : '',
    ].join('');
    const inline = singleInline(blocks);
    if (inline !== null) {
        return line(level, `<${tag}${attrs}>${inline}</${tag}>`);
    }
    return [line(level, `<${tag}${attrs}>`), renderBlocks(blocks, level + 1), line(level, `</${tag}>`)]
        .filter(Boolean)
        .join('\n');
};

const renderTableRow = (row, tag, level) => {
    const lines = [line(level, '<tr>')];
    for (const cell of row[1]) {
        lines.push(renderTableCell(cell, tag, level + 1));
    }
    lines.push(line(level, '</tr>'));
    return lines.join('\n');
};

const renderTable = (table, level) => {
    const [attr, caption, , thead, tbodies, foot] = table.c;
    const lines = [line(level, `<table${elementAttrs(attr)}>`)];

    if (caption[1].length > 0) {
        const inline = singleInline(caption[1]);
        if (inline !== null) {
            lines.push(line(level + 1, `<caption>${inline}</caption>`));
        } else {
            lines.push(
                [
                    line(level + 1, '<caption>'),
                    renderBlocks(caption[1], level + 2),
                    line(level + 1, '</caption>'),
                ].join('\n'),
            );
        }
    }

    const headRows = thead[1];
    if (headRows.length > 0) {
        lines.push(line(level + 1, '<thead>'));
        for (const row of headRows) {
            lines.push(renderTableRow(row, 'th', level + 2));
        }
        lines.push(line(level + 1, '</thead>'));
    }

    const bodyRows = tbodies.flatMap((tbody) => tbody[3]);
    if (bodyRows.length > 0) {
        lines.push(line(level + 1, '<tbody>'));
        for (const row of bodyRows) {
            lines.push(renderTableRow(row, 'td', level + 2));
        }
        lines.push(line(level + 1, '</tbody>'));
    }

    const footRows = foot[1];
    if (footRows.length > 0) {
        lines.push(line(level + 1, '<tfoot>'));
        for (const row of footRows) {
            lines.push(renderTableRow(row, 'td', level + 2));
        }
        lines.push(line(level + 1, '</tfoot>'));
    }

    lines.push(line(level, '</table>'));
    return lines.join('\n');
};

const renderBlock = (block, level) => {
    switch (block.t) {
        case 'Para':
            return line(level, `<p>${renderInlines(block.c)}</p>`);
        case 'Plain':
            return line(level, renderInlines(block.c));
        case 'Header': {
            const [headerLevel, attr, inlines] = block.c;
            const tag = `h${Math.min(headerLevel, 6)}`;
            return line(level, `<${tag}${elementAttrs(attr)}>${renderInlines(inlines)}</${tag}>`);
        }
        case 'CodeBlock': {
            const [attr, text] = block.c;
            const className = attr[1].length > 0 ? jsxAttr('className', attr[1].join(' ')) : '';
            return line(level, `<pre><code${className}>{${JSON.stringify(text)}}</code></pre>`);
        }
        case 'BlockQuote':
            return [
                line(level, '<blockquote>'),
                renderBlocks(block.c, level + 1),
                line(level, '</blockquote>'),
            ]
                .filter(Boolean)
                .join('\n');
        case 'BulletList':
            return [
                line(level, '<ul>'),
                block.c.map((item) => renderListItem(item, level + 1)).join('\n'),
                line(level, '</ul>'),
            ]
                .filter(Boolean)
                .join('\n');
        case 'OrderedList': {
            const [listAttributes, items] = block.c;
            const start = listAttributes[0];
            const startAttr = start !== 1 ? ` start={${start}}` : '';
            return [
                line(level, `<ol${startAttr}>`),
                items.map((item) => renderListItem(item, level + 1)).join('\n'),
                line(level, '</ol>'),
            ]
                .filter(Boolean)
                .join('\n');
        }
        case 'DefinitionList':
            return [
                line(level, '<dl>'),
                block.c
                    .map(([term, definitions]) =>
                        [
                            line(level + 1, `<dt>${renderInlines(term)}</dt>`),
                            definitions
                                .map((definition) =>
                                    [
                                        line(level + 1, '<dd>'),
                                        renderBlocks(definition, level + 2),
                                        line(level + 1, '</dd>'),
                                    ]
                                        .filter(Boolean)
                                        .join('\n'),
                                )
                                .join('\n'),
                        ].join('\n'),
                    )
                    .join('\n'),
                line(level, '</dl>'),
            ]
                .filter(Boolean)
                .join('\n');
        case 'Div': {
            const [attr, children] = block.c;
            if (attr[1].includes('callout')) {
                return renderCallout(attr, children, level);
            }
            return [
                line(level, `<div${elementAttrs(attr)}>`),
                renderBlocks(children, level + 1),
                line(level, '</div>'),
            ]
                .filter(Boolean)
                .join('\n');
        }
        case 'Table':
            return renderTable(block, level);
        case 'HorizontalRule':
            return line(level, '<hr />');
        case 'LineBlock':
            return [
                line(level, '<div className="line-block">'),
                block.c.map((inlines) => line(level + 1, `<div>${renderInlines(inlines)}</div>`)).join('\n'),
                line(level, '</div>'),
            ]
                .filter(Boolean)
                .join('\n');
        case 'Figure': {
            const [attr, caption, children] = block.c;
            const captionInline = singleInline(caption[1]);
            const lines = [line(level, `<figure${elementAttrs(attr)}>`), renderBlocks(children, level + 1)];
            if (captionInline !== null) {
                lines.push(line(level + 1, `<figcaption>${captionInline}</figcaption>`));
            } else if (caption[1].length > 0) {
                lines.push(
                    [
                        line(level + 1, '<figcaption>'),
                        renderBlocks(caption[1], level + 2),
                        line(level + 1, '</figcaption>'),
                    ].join('\n'),
                );
            }
            lines.push(line(level, '</figure>'));
            return lines.filter(Boolean).join('\n');
        }
        default:
            throw new Error(`Unsupported block node: ${block.t}`);
    }
};

const renderBlocks = (blocks, level) =>
    blocks
        .map((block) => renderBlock(block, level))
        .filter(Boolean)
        .join('\n');

const renderSlideBody = (blocks, level) => {
    const groups = [];
    let current = [];
    let fragment = false;

    for (const block of blocks) {
        if (isPause(block)) {
            if (current.length > 0) {
                groups.push({fragment, blocks: current});
                current = [];
            }
            fragment = true;
            continue;
        }
        current.push(block);
    }

    if (current.length > 0) {
        groups.push({fragment, blocks: current});
    }

    return groups
        .map((group) => {
            if (!group.fragment) {
                return renderBlocks(group.blocks, level);
            }
            return [
                line(level, '<div className="fragment">'),
                renderBlocks(group.blocks, level + 1),
                line(level, '</div>'),
            ].join('\n');
        })
        .join('\n');
};

const containsMath = (value) => {
    if (Array.isArray(value)) {
        return value.some(containsMath);
    }
    if (value && typeof value === 'object') {
        if (value.t === 'Math') {
            return true;
        }
        return containsMath(value.c);
    }
    return false;
};

const animationCallouts = (value) => {
    if (Array.isArray(value)) {
        return value.flatMap(animationCallouts);
    }
    if (value && typeof value === 'object') {
        if (value.t === 'Div' && value.c[0][1].includes('callout-animation')) {
            return [value];
        }
        return animationCallouts(value.c);
    }
    return [];
};

// The first link in the animation callout is its video source, not PDF body text.
const takeFirstLink = (value) => {
    if (Array.isArray(value)) {
        for (let index = 0; index < value.length; index++) {
            if (value[index]?.t === 'Link') {
                const url = value[index].c[2][0];
                value.splice(index, 1);
                return url;
            }
            const url = takeFirstLink(value[index]);
            if (url !== null) {
                return url;
            }
        }
    } else if (value && typeof value === 'object') {
        return takeFirstLink(value.c);
    }
    return null;
};

const slideNumber = (index) => String(index + 1).padStart(2, '0');
const componentName = (index) => `Slide${slideNumber(index)}`;

const slideComponent = {
    title: 'TitleSlide',
    outline: 'OutlineSlide',
    content: 'ContentSlide',
    animation: 'AnimationSlide',
};

const renderSlide = (slide, index, deck) => {
    const number = index + 1;
    const name = componentName(index);

    if (slide.type === 'animation') {
        return `// Generated by scripts/build-slides.mjs from slides.md. Do not edit.
import React from 'react';
import {AnimationSlide} from '../../slides/AnimationSlide';

export default function ${name}() {
    return <AnimationSlide number={${number}} src={${JSON.stringify(webAsset(slide.video))}} />;
}
`;
    }

    const component = slideComponent[slide.type];
    const imports = [`import React from 'react';`, `import {${component}} from '../../slides/${component}';`];
    if (containsMath(slide.blocks) || (slide.title && containsMath(slide.title))) {
        imports.push(`import {Formula} from '../../components/Formula';`);
    }

    const props = [line(3, `number={${number}}`)];
    if (slide.title) {
        props.push(line(3, `title={<>${renderInlines(slide.title)}</>}`));
    }
    if (slide.titleId) {
        props.push(line(3, `titleId={${JSON.stringify(slide.titleId)}}`));
    }
    if (slide.type !== 'title' && deck.footer) {
        props.push(line(3, `footer={${JSON.stringify(deck.footer)}}`));
    }

    return `// Generated by scripts/build-slides.mjs from slides.md. Do not edit.
${imports.join('\n')}

export default function ${name}() {
    return (
        <${component}
${props.join('\n')}
        >
${renderSlideBody(slide.blocks, 3)}
        </${component}>
    );
}
`;
};

const renderIndex = (names, deck) => {
    const imports = names
        .map((name, index) => `import ${componentName(index)} from './slides/${name}';`)
        .join('\n');
    const slides = names.map((_, index) => `        <${componentName(index)} />`).join('\n');

    return `// Generated by scripts/build-slides.mjs from slides.md. Do not edit.
import React from 'react';
${imports}

export const deck = ${JSON.stringify(deck, null, 4)};

export const slideCount = ${names.length};

export const Slides: React.FC = () => (
    <>
${slides}
    </>
);
`;
};

const stripBeamerFrame = (latex) => {
    const trimmed = latex.trim();
    return trimmed
        .replace(/^\\begin\{frame\}(?:\[[^\]]*\])?\s*/, '')
        .replace(/\s*\\end\{frame\}$/, '')
        .trim();
};

const blocksToBeamer = (blocks, apiVersion, env) => {
    const input = JSON.stringify({
        'pandoc-api-version': apiVersion,
        meta: {},
        blocks,
    });
    const output = run('pandoc', ['-f', 'json', '-t', 'beamer', '--no-highlight', '--lua-filter', filterPath], {
        input,
        env,
    }).stdout;
    return stripBeamerFrame(output);
};

const inlinesToLatex = (inlines, apiVersion) => {
    if (!inlines || inlines.length === 0) {
        return '';
    }
    const input = JSON.stringify({
        'pandoc-api-version': apiVersion,
        meta: {},
        blocks: [{t: 'Plain', c: inlines}],
    });
    return run('pandoc', ['-f', 'json', '-t', 'latex'], {input}).stdout.trim();
};

const beamerMacro = {
    title: 'TitleSlide',
    outline: 'OutlineSlide',
    content: 'ContentSlide',
    animation: 'AnimationSlide',
};

const renderBeamerSlide = (slide, apiVersion, env) => {
    const title = inlinesToLatex(slide.title, apiVersion);
    const body = blocksToBeamer(slide.blocks, apiVersion, env);
    return `\\${beamerMacro[slide.type]}{${title}}{${body}}`;
};

const parseSlide = (root, blocks, index) => {
    const markerType = slideTypeMarker(blocks[0]);
    const content = markerType ? blocks.slice(1) : blocks;

    const misplacedMarker = content.find((block) => slideTypeMarker(block));
    if (misplacedMarker) {
        throw new Error('A `<!-- slide-type: … -->` marker must be the first block of a slide.');
    }

    let title = null;
    let titleId = '';
    let body = content;
    if (content[0]?.t === 'Header' && content[0].c[0] === 1) {
        title = content[0].c[2];
        titleId = content[0].c[1][0];
        body = content.slice(1);
    }

    const laterTitle = body.find((block) => block.t === 'Header' && block.c[0] === 1);
    if (laterTitle) {
        throw new Error('A level-one heading must be the first content block of a slide.');
    }

    const callouts = animationCallouts(body);
    const type = markerType ?? (callouts.length ? 'animation' : 'content');
    if (!SLIDE_TYPES.has(type)) {
        throw new Error(`Unknown slide type: ${type}. Use title, outline, content or animation.`);
    }
    if (callouts.length > 1) {
        throw new Error(`Slide ${index + 1}: only one [!animation] callout is supported per slide.`);
    }
    if (type === 'animation' && !callouts.length) {
        throw new Error(`Slide ${index + 1}: an animation slide needs an [!animation] callout.`);
    }
    if (type !== 'animation' && callouts.length) {
        throw new Error(`Slide ${index + 1}: an [!animation] callout requires an animation slide.`);
    }
    const video = callouts.length ? takeFirstLink(callouts[0].c[1]) : null;
    if (callouts.length && !video) {
        throw new Error(`Slide ${index + 1}: add a video link inside the [!animation] callout.`);
    }
    return {
        type,
        title,
        titleId,
        blocks: body,
        video: video ? validateVideo(root, video, index + 1) : null,
    };
};

const splitSlides = (root, blocks) => {
    const chunks = [];
    let current = [];

    for (const block of blocks) {
        // `---` separates slides, so pandoc's horizontal rule is structural.
        if (block.t === 'HorizontalRule') {
            if (current.length > 0) {
                chunks.push(current);
            }
            current = [];
            continue;
        }
        current.push(block);
    }

    if (current.length > 0) {
        chunks.push(current);
    }

    return chunks.map((chunk, index) => parseSlide(root, chunk, index));
};

const writeSlides = (root, slides, deck) => {
    const generatedDir = path.join(root, 'web', 'generated');
    const generatedSlidesDir = path.join(generatedDir, 'slides');
    fs.mkdirSync(generatedSlidesDir, {recursive: true});

    for (const file of fs.readdirSync(generatedSlidesDir)) {
        if (/^\d+\.tsx$/.test(file)) {
            fs.rmSync(path.join(generatedSlidesDir, file));
        }
    }

    const names = slides.map((_, index) => slideNumber(index));
    slides.forEach((slide, index) => {
        fs.writeFileSync(
            path.join(generatedSlidesDir, `${names[index]}.tsx`),
            renderSlide(slide, index, deck),
        );
    });
    fs.writeFileSync(path.join(generatedDir, 'index.tsx'), renderIndex(names, deck));
};

const writeBeamerTex = (root, directory, slides, apiVersion, animationUrl) => {
    const template = fs.readFileSync(path.join(root, 'beamer', 'template.tex'), 'utf8');
    const placeholder = /^% DECKPRESS_SLIDES\s*$/m;
    if (!placeholder.test(template)) {
        throw new Error('Add a % DECKPRESS_SLIDES line to beamer/template.tex.');
    }

    fs.mkdirSync(directory, {recursive: true});
    const slidesLatex = slides.map((slide, index) => {
        const frame = slide.video ? renderAnimationFrame(root, directory, slide, index) : '';
        return renderBeamerSlide(slide, apiVersion, {
            // Like public/ images, animation frames are resolved from the presentation root.
            SLIDES_ANIMATION_IMAGE: frame ? path.relative(root, frame).split(path.sep).join('/') : '',
            SLIDES_URL: animationUrl,
        });
    }).join('\n\n');
    const texPath = path.join(directory, 'slides.tex');
    fs.writeFileSync(texPath, template.replace(placeholder, () => slidesLatex));
    return texPath;
};

const buildPdf = (root, output, slides, apiVersion, animationUrl, pdfEngine) => {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deckpress-'));
    try {
        const texPath = writeBeamerTex(root, workDir, slides, apiVersion, animationUrl);
        const args = ['-interaction=nonstopmode', '-halt-on-error', '-output-directory', workDir, texPath];
        run(pdfEngine, args, {cwd: root});
        run(pdfEngine, args, {cwd: root});
        fs.mkdirSync(output, {recursive: true});
        const pdf = path.join(output, 'slides.pdf');
        fs.copyFileSync(path.join(workDir, 'slides.pdf'), pdf);
        console.log(`PDF: ${pdf}`);
    } finally {
        fs.rmSync(workDir, {recursive: true, force: true});
    }
};

export const build = (input, output, format, pdfEngine = 'xelatex') => {
    const root = path.dirname(input);
    const document = JSON.parse(pandocJson(convertCallouts(fs.readFileSync(input, 'utf8'))));
    const slides = splitSlides(root, document.blocks);
    if (!slides.length) {
        throw new Error('No slides found. Separate slides with `---`.');
    }

    if (format === undefined || format === 'web') {
        const webOutput = path.join(output, 'web');
        if (['web', 'beamer', 'public'].some((directory) => {
            const relative = path.relative(path.join(root, directory), webOutput);
            return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
        })) {
            throw new Error('Choose a web output directory outside web/, beamer/, and public/.');
        }
        const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
        if (!fs.existsSync(vite)) {
            throw new Error(`Run npm install in ${root} before building the web output.`);
        }
        const title = metaText(document.meta, 'title') || 'Presentation';
        writeSlides(root, slides, {title, footer: metaText(document.meta, 'footer')});
        run(process.execPath, [vite, 'build', 'web', '--config', 'web/vite.config.mjs', '--outDir', webOutput], {cwd: root});
        console.log(`Web: ${path.join(webOutput, 'index.html')}`);
    }

    if (format !== 'web') {
        const apiVersion = document['pandoc-api-version'];
        const animationUrl = metaText(document.meta, 'url');
        if (format === 'tex') {
            const texPath = writeBeamerTex(root, output, slides, apiVersion, animationUrl);
            console.log(`TeX: ${texPath}`);
        } else {
            buildPdf(root, output, slides, apiVersion, animationUrl, pdfEngine);
        }
    }
};
