'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..');
const barcodeFiles = [
    'Frontend/public/js/wh-barcode.js',
    'Frontend/views/wh-barcode.html',
    'Frontend/public/css/wh-barcode-print.css'
];

function runGit(args, options = {}) {
    return execFileSync('git', args, {
        cwd: repoRoot,
        encoding: options.encoding === undefined ? 'utf8' : options.encoding,
        stdio: ['ignore', 'pipe', 'inherit']
    });
}

function getFileHash(content) {
    return crypto.createHash('sha256').update(content).digest('hex');
}

function readUpdateState(stateFile) {
    try {
        return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

function updateBarcodePrinting() {
    const actualRoot = path.resolve(runGit(['rev-parse', '--show-toplevel']).trim());
    if (actualRoot !== repoRoot) {
        throw new Error('Run this script from inside the Faida Client repository.');
    }

    const stateFile = path.resolve(
        repoRoot,
        runGit(['rev-parse', '--git-path', 'barcode-printing-update-state.json']).trim()
    );
    runGit(['fetch', 'origin', 'main']);

    const stagedChanges = runGit(['diff', '--cached', '--name-only', '--', ...barcodeFiles]).trim();
    if (stagedChanges) {
        throw new Error('Barcode Printing files are staged. Commit or unstage them before updating.');
    }

    const previousState = readUpdateState(stateFile);
    const localChanges = runGit(['status', '--porcelain', '--', ...barcodeFiles])
        .split(/\r?\n/)
        .filter(Boolean)
        .map(line => line.slice(3));
    const locallyChangedFiles = localChanges.filter(file => {
        const previousHash = previousState?.files?.[file];
        if (!previousHash) return true;
        const target = path.join(repoRoot, ...file.split('/'));
        return getFileHash(fs.readFileSync(target)) !== previousHash;
    });

    if (locallyChangedFiles.length) {
        throw new Error(
            `Barcode Printing files have local edits: ${locallyChangedFiles.join(', ')}. Back them up or commit them before updating.`
        );
    }

    const updates = barcodeFiles.map(file => {
        const content = runGit(['show', `origin/faida:${file}`], { encoding: null });
        const target = path.join(repoRoot, ...file.split('/'));
        if (!fs.existsSync(target)) {
            throw new Error(`Expected Barcode Printing file is missing: ${file}`);
        }
        return { file, target, content, backup: fs.readFileSync(target) };
    });

    const applied = [];
    const commit = runGit(['rev-parse', '--short', 'origin/faida']).trim();
    try {
        updates.forEach(({ file, target, content }) => {
            const temporaryFile = `${target}.barcode-update-${process.pid}`;
            fs.writeFileSync(temporaryFile, content);
            try {
                fs.renameSync(temporaryFile, target);
                applied.push(file);
            } finally {
                if (fs.existsSync(temporaryFile)) fs.unlinkSync(temporaryFile);
            }
        });

        const state = {
            commit,
            files: Object.fromEntries(
                updates.map(({ file, content }) => [file, getFileHash(content)])
            )
        };
        const temporaryStateFile = `${stateFile}.tmp-${process.pid}`;
        fs.writeFileSync(temporaryStateFile, JSON.stringify(state, null, 2));
        try {
            fs.renameSync(temporaryStateFile, stateFile);
        } finally {
            if (fs.existsSync(temporaryStateFile)) fs.unlinkSync(temporaryStateFile);
        }
    } catch (error) {
        updates
            .filter(update => applied.includes(update.file))
            .forEach(update => fs.writeFileSync(update.target, update.backup));
        throw error;
    }

    console.log(`Updated only Barcode Printing files from origin/faida (${commit}).`);
    console.log('No backend restart is needed; refresh the barcode page with Ctrl+F5.');
}

try {
    updateBarcodePrinting();
} catch (error) {
    console.error(`Barcode Printing update failed: ${error.message}`);
    process.exitCode = 1;
}
