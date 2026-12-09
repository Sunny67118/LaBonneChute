import "server-only";
import { BRAND_LOGO_PNG_BASE64, BRAND_LOGO_RATIO } from "./brand-logo";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

/** Petit moteur de mise en page PDF (pdf-lib, polices standard, sans dépendance native). */

const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const MAP: Record<string, string> = { "₂": "2", "≥": ">=", "≤": "<=", "↔": "<->", "→": "->", "≈": "~", " ": " ", " ": " ", "✓": "v" };

export function pdfSafe(s: string) {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (MAP[ch] != null) out += MAP[ch];
    else if (ch === "\n" || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRA.includes(ch)) out += ch;
    else out += "?";
  }
  return out;
}

const GREEN = rgb(0.12, 0.54, 0.3);
const DARK = rgb(0.14, 0.16, 0.18);
const GREY = rgb(0.42, 0.45, 0.48);

export class PdfBuilder {
  doc!: PDFDocument;
  page!: PDFPage;
  font!: PDFFont;
  bold!: PDFFont;
  y = 0;
  readonly margin = 50;
  readonly width = 595.28;
  readonly height = 841.89;
  private footerText = "";
  private logo?: Awaited<ReturnType<PDFDocument["embedPng"]>>;

  static async create(footer: string) {
    const b = new PdfBuilder();
    b.doc = await PDFDocument.create();
    b.font = await b.doc.embedFont(StandardFonts.Helvetica);
    b.bold = await b.doc.embedFont(StandardFonts.HelveticaBold);
    b.footerText = footer;
    b.logo = await b.doc.embedPng(Buffer.from(BRAND_LOGO_PNG_BASE64, "base64"));
    b.newPage();
    return b;
  }

  newPage() {
    this.page = this.doc.addPage([this.width, this.height]);
    this.page.drawRectangle({ x: 0, y: this.height - 8, width: this.width, height: 8, color: GREEN });
    // Logo officiel, proportions conservées (hauteur 30 pt), zone de protection d'au moins 8 pt.
    const h = 30;
    if (this.logo) this.page.drawImage(this.logo, { x: this.margin, y: this.height - 52, width: h / BRAND_LOGO_RATIO, height: h });
    this.page.drawText(pdfSafe("Vos chutes valent plus."), { x: this.margin + h / BRAND_LOGO_RATIO + 12, y: this.height - 40, size: 9, font: this.font, color: GREY });
    this.page.drawText(pdfSafe(this.footerText), { x: this.margin, y: 25, size: 7, font: this.font, color: GREY });
    this.y = this.height - 75;
  }

  ensure(h: number) {
    if (this.y - h < 50) this.newPage();
  }

  title(t: string, size = 18) {
    this.ensure(size + 12);
    this.page.drawText(pdfSafe(t), { x: this.margin, y: this.y, size, font: this.bold, color: DARK });
    this.y -= size + 10;
  }

  subtitle(t: string) {
    this.ensure(22);
    this.y -= 4;
    this.page.drawText(pdfSafe(t), { x: this.margin, y: this.y, size: 11.5, font: this.bold, color: GREEN });
    this.y -= 16;
  }

  text(t: string, opts: { size?: number; bold?: boolean; color?: "grey" | "dark" } = {}) {
    const size = opts.size ?? 9.5;
    const font = opts.bold ? this.bold : this.font;
    const maxW = this.width - this.margin * 2;
    for (const para of pdfSafe(t).split("\n")) {
      const words = para.split(" ");
      let line = "";
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (font.widthOfTextAtSize(test, size) > maxW && line) {
          this.ensure(size + 4);
          this.page.drawText(line, { x: this.margin, y: this.y, size, font, color: opts.color === "grey" ? GREY : DARK });
          this.y -= size + 4;
          line = w;
        } else line = test;
      }
      this.ensure(size + 4);
      this.page.drawText(line, { x: this.margin, y: this.y, size, font, color: opts.color === "grey" ? GREY : DARK });
      this.y -= size + 4;
    }
  }

  kv(rows: [string, string][], labelWidth = 170) {
    for (const [k, v] of rows) {
      this.ensure(15);
      this.page.drawText(pdfSafe(k), { x: this.margin, y: this.y, size: 9, font: this.bold, color: GREY });
      const val = pdfSafe(v);
      const maxW = this.width - this.margin * 2 - labelWidth;
      let line = "";
      const lines: string[] = [];
      for (const w of val.split(" ")) {
        const t = line ? `${line} ${w}` : w;
        if (this.font.widthOfTextAtSize(t, 9.5) > maxW && line) {
          lines.push(line);
          line = w;
        } else line = t;
      }
      lines.push(line);
      for (const l of lines) {
        this.ensure(13);
        this.page.drawText(l, { x: this.margin + labelWidth, y: this.y, size: 9.5, font: this.font, color: DARK });
        this.y -= 13;
      }
      this.y -= 2;
    }
  }

  table(headers: string[], rows: string[][], widths: number[]) {
    const draw = (cells: string[], bold: boolean) => {
      this.ensure(14);
      let x = this.margin;
      cells.forEach((c, i) => {
        let s = pdfSafe(c);
        const f = bold ? this.bold : this.font;
        while (s.length > 1 && f.widthOfTextAtSize(s, 8) > widths[i] - 4) s = s.slice(0, -2) + "…";
        this.page.drawText(s, { x, y: this.y, size: 8, font: f, color: DARK });
        x += widths[i];
      });
      this.y -= 13;
    };
    draw(headers, true);
    this.page.drawLine({ start: { x: this.margin, y: this.y + 9 }, end: { x: this.width - this.margin, y: this.y + 9 }, thickness: 0.5, color: GREY });
    for (const r of rows) draw(r, false);
  }

  box(t: string) {
    const lines = Math.ceil(pdfSafe(t).length / 95) + 1;
    const h = lines * 12 + 10;
    this.ensure(h + 6);
    this.page.drawRectangle({ x: this.margin - 4, y: this.y - h + 12, width: this.width - this.margin * 2 + 8, height: h, color: rgb(0.99, 0.95, 0.9), borderColor: rgb(0.91, 0.35, 0.05), borderWidth: 0.6 });
    this.text(t, { size: 8.5 });
    this.y -= 8;
  }

  gap(h = 8) {
    this.y -= h;
  }

  async bytes() {
    this.doc.setProducer("La Bonne Chute");
    this.doc.setCreator("La Bonne Chute");
    return Buffer.from(await this.doc.save());
  }
}
