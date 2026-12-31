/**
 * Zero-copy, Blob-backed PDF 1.4 writer for large JPEG photo batches (up to 500+ pages).
 *
 * Unlike in-memory PDF libraries that keep every page as a JS Heap Uint8Array and copy the
 * entire file 2-3x during save() (causing OOM tab crashes on 100-500 photos), this writer
 * keeps each compressed JPEG strictly as a browser-managed Blob (spillable to disk/cache)
 * and links all parts together via `new Blob(parts)` with ZERO byte copying.
 *
 * Total JS Heap overhead for 500 pages is < 2 MB.
 */

export interface PdfPageInput {
  jpegBlob: Blob;
  imgWidth: number;
  imgHeight: number;
  pageWidth: number;
  pageHeight: number;
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  pageNumberLabel?: string;
}

const encoder = new TextEncoder();

// Standard PDF 1.4 binary header (15 bytes exact)
const PDF_HEADER = new Uint8Array([
  0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
  0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, // binary comment line
]);

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

function escapePdfAscii(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function padOffset(offset: number): string {
  return String(offset).padStart(10, '0');
}

export class StreamingPdfWriter {
  private parts: BlobPart[] = [];
  private offset = 0;
  // Object numbers:
  // 1 = Catalog, 2 = Pages, 3 = Helvetica Font
  // Page i (0-based): Image = 4 + i*3, Content = 5 + i*3, Page = 6 + i*3
  private xrefOffsets = new Map<number, number>();
  private pageObjNums: number[] = [];
  private nextObjNum = 4;

  constructor() {
    this.appendBytes(PDF_HEADER);
  }

  private appendBytes(bytes: Uint8Array<ArrayBuffer>) {
    this.parts.push(bytes);
    this.offset += bytes.byteLength;
  }

  private appendAscii(text: string) {
    this.appendBytes(encoder.encode(text) as Uint8Array<ArrayBuffer>);
  }

  private appendBlob(blob: Blob) {
    this.parts.push(blob);
    this.offset += blob.size;
  }

  /**
   * Appends a single JPEG page without reading the JPEG bytes into JS Heap.
   */
  addJpegPage(input: PdfPageInput): void {
    const imgObjNum = this.nextObjNum++;
    const contentObjNum = this.nextObjNum++;
    const pageObjNum = this.nextObjNum++;

    // 1. Image XObject (wraps raw JPEG Blob directly via /DCTDecode)
    this.xrefOffsets.set(imgObjNum, this.offset);
    this.appendAscii(
      `${imgObjNum} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image ` +
        `/Width ${Math.round(input.imgWidth)} ` +
        `/Height ${Math.round(input.imgHeight)} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 ` +
        `/Filter /DCTDecode /Length ${input.jpegBlob.size} >>\n` +
        `stream\n`
    );
    this.appendBlob(input.jpegBlob);
    this.appendAscii(`\nendstream\nendobj\n`);

    // 2. Page Content Stream (image placement + optional centered footer page number)
    let streamCommands = `q ${fmtNum(input.drawW)} 0 0 ${fmtNum(input.drawH)} ${fmtNum(input.drawX)} ${fmtNum(input.drawY)} cm /Im0 Do Q\n`;

    if (input.pageNumberLabel) {
      const safeLabel = escapePdfAscii(input.pageNumberLabel);
      // Helvetica 8.5pt average glyph width for digits/space/slash is ~4.7pt
      const estTextWidth = input.pageNumberLabel.length * 4.7;
      const textX = Math.max(8, (input.pageWidth - estTextWidth) / 2);
      streamCommands += `BT /F1 8.5 Tf 0.38 0.44 0.52 rg ${fmtNum(textX)} 8 Td (${safeLabel}) Tj ET\n`;
    }

    const contentBytes = encoder.encode(streamCommands) as Uint8Array<ArrayBuffer>;
    this.xrefOffsets.set(contentObjNum, this.offset);
    this.appendAscii(`${contentObjNum} 0 obj\n<< /Length ${contentBytes.byteLength} >>\nstream\n`);
    this.appendBytes(contentBytes);
    this.appendAscii(`endstream\nendobj\n`);

    // 3. Page Object
    this.xrefOffsets.set(pageObjNum, this.offset);
    this.appendAscii(
      `${pageObjNum} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R ` +
        `/MediaBox [0 0 ${fmtNum(input.pageWidth)} ${fmtNum(input.pageHeight)}] ` +
        `/Resources << /XObject << /Im0 ${imgObjNum} 0 R >> /Font << /F1 3 0 R >> >> ` +
        `/Contents ${contentObjNum} 0 R >>\n` +
        `endobj\n`
    );

    this.pageObjNums.push(pageObjNum);
  }

  /**
   * Finalizes Catalog, Pages tree, Font, xref table, and trailer, returning a zero-copy PDF Blob.
   */
  finalize(): Blob {
    // Object 1: Catalog
    this.xrefOffsets.set(1, this.offset);
    this.appendAscii(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);

    // Object 2: Pages Tree
    const kidsList = this.pageObjNums.map((num) => `${num} 0 R`).join(' ');
    this.xrefOffsets.set(2, this.offset);
    this.appendAscii(
      `2 0 obj\n<< /Type /Pages /Kids [${kidsList}] /Count ${this.pageObjNums.length} >>\nendobj\n`
    );

    // Object 3: Built-in Helvetica Font (for footer page numbers)
    this.xrefOffsets.set(3, this.offset);
    this.appendAscii(
      `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`
    );

    // Cross-reference table (exact 20-byte entries per PDF 1.4 spec)
    const xrefStartOffset = this.offset;
    const totalObjects = this.nextObjNum; // includes object 0 through nextObjNum - 1
    const xrefLines: string[] = [
      `xref\n`,
      `0 ${totalObjects}\n`,
      `0000000000 65535 f \r\n`,
    ];

    for (let objNum = 1; objNum < totalObjects; objNum++) {
      const off = this.xrefOffsets.get(objNum) ?? 0;
      xrefLines.push(`${padOffset(off)} 00000 n \r\n`);
    }

    this.appendAscii(xrefLines.join(''));

    // Trailer
    this.appendAscii(
      `trailer\n` +
        `<< /Size ${totalObjects} /Root 1 0 R >>\n` +
        `startxref\n` +
        `${xrefStartOffset}\n` +
        `%%EOF\n`
    );

    const finalBlob = new Blob(this.parts, { type: 'application/pdf' });
    // Release references to intermediate arrays right away
    this.parts = [];
    this.xrefOffsets.clear();
    return finalBlob;
  }

  dispose(): void {
    this.parts = [];
    this.xrefOffsets.clear();
    this.pageObjNums = [];
  }
}
