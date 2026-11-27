#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {build} from '../lib/build.mjs';

const usage = `Usage:
    deckpress init <directory>
    deckpress build --input <markdown> --output <directory> [--format web|pdf|tex]

Without --format, build generates both web/index.html and slides.pdf.
Use --format tex to generate slides.tex without compiling it.
`;

try {
    const [command, ...args] = process.argv.slice(2);

    if (!command || command === '--help' || command === '-h' || args.includes('--help') || args.includes('-h')) {
        console.log(usage.trimEnd());
    } else if (command === 'init' && args.length === 1 && !args[0].startsWith('-')) {
        const target = path.resolve(args[0]);
        if (fs.existsSync(target) && (!fs.statSync(target).isDirectory() || fs.readdirSync(target).length)) {
            throw new Error(`Cannot initialize a non-empty destination: ${target}`);
        }
        fs.cpSync(new URL('../template/', import.meta.url), target, {recursive: true, force: false, errorOnExist: true});
        console.log(`Initialized ${target}. Run npm install there before building the web output.`);
    } else if (command === 'build') {
        const {values: {input, output, format}} = parseArgs({
            args,
            options: {
                input: {type: 'string'},
                output: {type: 'string'},
                format: {type: 'string'},
            },
        });
        if (!input || !output || (format !== undefined && !['web', 'pdf', 'tex'].includes(format))) {
            throw new Error('Build requires --input and --output. Optional --format must be web, pdf, or tex.');
        }
        build(path.resolve(input), path.resolve(output), format);
    } else {
        throw new Error(usage.trimEnd());
    }
} catch (error) {
    console.error(`Deckpress: ${error.message}`);
    process.exitCode = 1;
}
