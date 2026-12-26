// Metro selects the broken default import in tslib 1.14's ESM wrapper
// for pdf-lib 1.17. Its published CommonJS entry uses named helpers.
import { PDFDocument, PDFFont, rgb } from "pdf-lib/cjs";
import fontkit from "@pdf-lib/fontkit";

const margin = 52;
const width = 595;
const height = 842;
const ink = rgb(0.08, 0.13, 0.23);
const blue = rgb(0.06, 0.26, 0.54);

function linesOf(text: string, font: PDFFont, size: number) {
    const lines: string[] = [];
    const max = width - 2 * margin;
    const fits = (value: string) => font.widthOfTextAtSize(value, size) <= max;
    for (const paragraph of text.split(/\r?\n/)) {
        let line = "";
        for (const word of paragraph.trim().split(/\s+/)) {
            const next = line ? line + " " + word : word;
            if (fits(next)) {
                line = next;
                continue;
            }
            if (line) lines.push(line);
            line = "";
            for (const char of word) {
                if (!fits(line + char)) {
                    lines.push(line);
                    line = "";
                }
                line += char;
            }
        }
        lines.push(line);
    }
    return lines;
}

// Keep schoolwork as selectable text. A bundled font avoids a network
// dependency and preserves accents in both supported languages.
export async function makeWorksheet(fontBytes: Uint8Array, label: string, title: string, content: string) {
    const document = await PDFDocument.create();
    document.registerFontkit(fontkit);
    const font = await document.embedFont(fontBytes, { subset: true });
    const supported = new Set(font.getCharacterSet());
    const clean = (text: string) => text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
    const body = clean(content);
    const heading = clean(title);

    // Warn the user rather than exporting a sheet with missing symbols.
    for (const symbol of label + heading + body) {
        if (symbol !== "\n" && !supported.has(symbol.codePointAt(0)!)) throw new Error("Missing glyph");
    }
    document.setTitle(heading);
    document.setCreator("School Manager");
    let page = document.addPage([width, height]);
    let y = height - margin;
    const write = (value: string, size: number, step: number) => {
        for (const line of linesOf(value, font, size)) {
            if (y - step < margin + 15) {
                page = document.addPage([width, height]);
                y = height - margin;
            }
            page.drawText(line, { x: margin, y: y -= step, font, size, color: size >= 18 ? blue : ink });
        }
    };
    write(label, 11, 17);
    write(heading, 21, 31);
    y -= 13;
    write(body, 12, 19);
    document.getPages().forEach((sheet, i) => {
        sheet.drawLine({ start: { x: margin, y: 48 }, end: { x: width - margin, y: 48 }, thickness: 0.6, color: blue });
        sheet.drawText("School Manager", { x: margin, y: 30, font, size: 10, color: blue });
        sheet.drawText((i + 1) + " / " + document.getPageCount(), { x: width - 100, y: 30, font, size: 10, color: ink });
    });
    return new Uint8Array(await document.save()).buffer;
}
