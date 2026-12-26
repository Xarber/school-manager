const crypto = require('node:crypto');
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads');
const { RequestError, requireValue } = require('./records');

const maxCharacters = 20_000;
const maxPages = 40;
let active = 0;

// The only parser input is a verified file already in the service container.
// Never hand PDF.js an address from a resource or follow links in a document.
async function extract(bytes) {
    const { getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(bytes, {
        isEvalSupported: false, useSystemFonts: false, useWorkerFetch: false, useWasm: false,
        disableFontFace: true, verbosity: 0, stopAtErrors: true,
    });
    let text = '';
    let pages = 0;
    try {
        while (pages < Math.min(pdf.numPages, maxPages) && text.length < maxCharacters) {
            const page = await pdf.getPage(++pages);
            const content = await page.getTextContent();
            for (const item of content.items) {
                if (!('str' in item)) continue;
                // PDF.js already emits spaces. A single word can span several
                // fragments when the font uses a ligature or changes style.
                text += item.str.replace(/\p{Cc}/gu, ' ') + (item.hasEOL ? '\n' : '');
                if (text.length > maxCharacters) break;
            }
            text += '\n';
            page.cleanup();
        }
        const truncated = pages < pdf.numPages || text.length > maxCharacters;
        return { text: text.slice(0, maxCharacters).trim(), truncated, pages };
    } finally {
        await pdf.loadingTask.destroy();
    }
}

if (!isMainThread && require.main === module) {
    extract(workerData).then(result => parentPort.postMessage(result), () => parentPort.postMessage(null));
}

function parse(bytes) {
    // Limit expensive work independently of the HTTP request deadline.
    const worker = new Worker(__filename, {
        workerData: bytes, transferList: [bytes.buffer], env: {}, execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 16 },
    });
    return new Promise((resolve, reject) => {
        const failed = () => reject(new RequestError(422, 'This PDF has no readable text or could not be opened.'));
        const timer = setTimeout(failed, 10_000);
        worker.once('error', failed);
        worker.once('exit', failed);
        worker.once('message', result => result?.text ? resolve(result) : failed());
        worker.once('exit', () => clearTimeout(timer));
    }).finally(() => worker.terminate());
}

async function documentText(files, record, maxBytes) {
    const { size, mimetype, sha256, fileId, removing } = record.data;
    requireValue(!removing && mimetype === 'application/pdf' && fileId, 404);
    requireValue(Number.isSafeInteger(size) && size > 0 && size <= maxBytes, 413);
    requireValue(active < 2, 429);
    active++;
    try {
        const response = await files.download(fileId);
        requireValue(response.ok && response.body, 404);
        const bytes = new Uint8Array(size);
        let offset = 0;
        for await (const chunk of response.body) {
            requireValue(offset + chunk.length <= size, 409);
            bytes.set(chunk, offset);
            offset += chunk.length;
        }
        requireValue(offset === size && crypto.createHash('sha256').update(bytes).digest('hex') === sha256, 409);
        return await parse(bytes);
    } finally {
        active--;
    }
}

module.exports = { documentText };
