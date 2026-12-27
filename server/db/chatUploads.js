// SPDX-License-Identifier: AGPL-3.0-only
const multer = require('multer');
const { fromBuffer } = require('yauzl');
const { fileType } = require('./resourceFiles');
const { RequestError, requireValue, text } = require('./records');

const maxFiles = 8;
const mb = 1024 * 1024;
const maxBytes = Math.min(25, Math.max(1, Number(process.env.CHAT_UPLOAD_LIMIT) || 25)) * mb;
const tooLarge = 'These attachments exceed the upload limit.';
const unsupported = 'Choose a supported photo, video, audio recording or document.';

function capabilities() {
    return { maxFiles, maxBytes: process.env.CHAT_UPLOADS === 'true' ? maxBytes : 0 };
}

// Limit the whole album, including requests without Content-Length. Multer's
// standard memory store only limits each file, so eight files could otherwise
// hold eight times the advertised amount of RAM during a slow transfer.
const storage = {
    _handleFile(req, file, done) {
        const parts = [];
        let size = 0;
        file.stream.on('data', chunk => {
            req.chatBytes += chunk.length;
            size += chunk.length;
            if (req.chatBytes <= maxBytes) parts.push(chunk);
        });
        file.stream.on('end', () => {
            if (req.chatBytes > maxBytes) return done(new RequestError(413, tooLarge));
            done(null, { buffer: Buffer.concat(parts, size), size });
        });
    },
    _removeFile(req, file, done) {
        delete file.buffer;
        done(null);
    },
};

const parse = multer({
    storage, limits: { fileSize: maxBytes + 1, files: maxFiles, fields: 1, parts: maxFiles + 2, fieldSize: 32_768 },
}).array('file', maxFiles);

const receiving = new Set();

function receive(req, res, next) {
    if (!req.is('multipart/form-data')) return next();
    const owner = req.provider?.principal.id;
    if (!owner || req.user.parent || !capabilities().maxBytes) {
        return res.status(403).json({ code: 'UPLOADS_DISABLED', error: 'Sharing attachments is disabled.' });
    }
    if (Number(req.headers['content-length']) > maxBytes + 65_536) {
        return res.status(413).json({ code: 'MEDIA_SIZE', error: tooLarge });
    }
    if (receiving.has(owner) || receiving.size >= 3) {
        res.set('Retry-After', '5');
        return res.status(429).json({ error: 'Please retry later.' });
    }
    req.chatBytes = 0;
    receiving.add(owner);
    res.once('close', () => receiving.delete(owner));
    parse(req, res, error => {
        if (error) return res.status(413).json({ code: 'MEDIA_SIZE', error: tooLarge });
        try {
            req.body = JSON.parse(req.body.post);
            if (!req.body || typeof req.body !== 'object' || !req.files.length) throw new TypeError();
        } catch {
            return res.status(400).json({ error: 'Invalid message.' });
        }
        next();
    });
}

const office = {
    docx: ['word/document.xml', 'wordprocessingml.document'],
    xlsx: ['xl/workbook.xml', 'spreadsheetml.sheet'],
    pptx: ['ppt/presentation.xml', 'presentationml.presentation'],
};

// Check the central directory without ever extracting untrusted archives.
// Ordinary ZIPs, encrypted documents, macros and embedded programs are excluded.
function officeType(bytes, [main, type]) {
    return new Promise(resolve => {
        fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
            if (error) return resolve(null);
            const names = new Set();
            let expanded = 0;
            const rejectFile = () => { zip.close(); resolve(null); };
            zip.once('error', rejectFile);
            zip.once('end', () => {
                zip.close();
                const valid = names.has('[Content_Types].xml') && names.has(main) && names.has('_rels/.rels');
                resolve(valid ? 'application/vnd.openxmlformats-officedocument.' + type : null);
            });
            if (zip.entryCount > 3000) return rejectFile();
            zip.on('entry', entry => {
                const name = entry.fileName;
                expanded += entry.uncompressedSize;
                if (expanded > 128 * mb || names.has(name) || entry.isEncrypted() ||
                    /(?:vbaProject|activeX|embeddings|\.exe$|\.js$|\.vbs$|\.html?$)/i.test(name)) return rejectFile();
                names.add(name);
                zip.readEntry();
            });
            zip.readEntry();
        });
    });
}

async function mediaType(bytes, ext) {
    const basic = fileType(bytes);
    if (basic === 'image/png' && ext === 'png') return basic;
    if (basic === 'image/jpeg' && ['jpg', 'jpeg'].includes(ext)) return basic;
    if (basic === 'application/pdf' && ext === 'pdf') return basic;
    if (Object.hasOwn(office, ext)) return officeType(bytes, office[ext]);

    const tag = bytes.subarray(0, 4).toString('latin1');
    const format = bytes.subarray(8, 12).toString('latin1');
    if (tag === 'RIFF' && format === 'WEBP' && ext === 'webp') return 'image/webp';
    if (tag === 'RIFF' && format === 'WAVE' && ext === 'wav') return 'audio/wav';
    if (['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString()) && ext === 'gif') return 'image/gif';
    if (bytes.length >= 16 && bytes.toString('latin1', 4, 8) === 'ftyp') {
        if (['M4A ', 'mp41', 'mp42', 'iso5', 'iso6', 'isom'].includes(format) && ext === 'm4a') return 'audio/mp4';
        if (['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'avc1', 'hvc1', 'mp41', 'mp42', 'M4V ', 'MSNV'].includes(format)
            && ['mp4', 'm4v'].includes(ext)) return 'video/mp4';
        if (format === 'qt  ' && ext === 'mov') return 'video/quicktime';
    }
    if (ext === 'webm' && bytes.subarray(0, 4).toString('hex') === '1a45dfa3') {
        const header = bytes.subarray(0, 65_536);
        if (!header.includes('webm')) return null;
        if (['V_VP8', 'V_VP9', 'V_AV1'].some(codec => header.includes(codec))) return 'video/webm';
        if (header.includes('A_OPUS') || header.includes('A_VORBIS')) return 'audio/webm';
    }
    if (tag === 'OggS' && ext === 'ogg' && bytes.subarray(0, 128).includes('OpusHead')) return 'audio/ogg';
    if (ext === 'mp3' && (tag.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 0xe6) === 0xe2))) return 'audio/mpeg';
    if (['txt', 'md', 'csv'].includes(ext) && bytes.length <= mb && !bytes.includes(0)
        && Buffer.from(bytes.toString('utf8')).equals(bytes)) return 'text/plain';
    return null;
}

async function describeFiles(files, descriptions = []) {
    requireValue(Array.isArray(descriptions) && descriptions.length <= files.length);
    const media = [];
    for (const [index, file] of files.entries()) {
        // FormData encodes filenames in UTF-8. Busboy reads them as Latin-1.
        const name = Buffer.from(file.originalname, 'latin1').toString('utf8').normalize('NFC').trim();
        requireValue(name.length <= 120 && /^[^./\\][^/\\]*\.[a-z0-9]+$/i.test(name) &&
            !/[\p{Cc}\p{Cf}\uFFFD<>:"|?*]/u.test(name), 400, unsupported, 'MEDIA_TYPE');
        const ext = name.split('.').pop().toLowerCase();
        const mimetype = file.size && await mediaType(file.buffer, ext);
        requireValue(mimetype, 400, unsupported, 'MEDIA_TYPE');
        media.push({ mimetype, name, size: file.size, alt: text(descriptions[index], 400, true) });
    }
    return media;
}

module.exports = { capabilities, receive, describeFiles, mediaType };
