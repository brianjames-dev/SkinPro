import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import crypto from "crypto";
import { stripHighlightTokens } from "@/lib/highlightText";
import { loadSkinproPaths } from "@/lib/skinproPaths";
import { safeClientName } from "@/lib/clientAssets";
import { ensureDir, uniqueFilePath } from "@/lib/fileUtils";

type StepItem = {
  product?: string | null;
  product2?: string | null;
  directions?: string | null;
};

type StepsDict = {
  start_date?: string;
  [key: string]: unknown;
};

type ColumnData = {
  header: string;
  header2: string;
  steps: {
    product: string;
    directions: string;
  }[];
};

type GenerateArgs = {
  clientId: number;
  clientName: string;
  steps: StepsDict;
  outputPath?: string;
};

const DEFAULT_TITLE = "DAILY CORRECTIVE SKINCARE ROUTINE";
const DEBUG_PAGE_CUTOFF = false;
const FOOTER_HEIGHT = 24;
const MIN_HYPHEN_PART = 3;
const PRODUCT_DESCRIPTION_GAP = 0.25;
const PRODUCT_LINE_SPACING = 1.1;
const FONT_HEADER = "Helvetica-Bold";
const FONT_LABEL = "Helvetica-Bold";
const FONT_BODY = "Helvetica";
const FONT_BODY_BOLD = "Helvetica-Bold";
const FONT_DISCLAIMER = "Helvetica-Oblique";
const ROW_TINT_COLOR = "#d9d9d9";
const ROW_TINT_OPACITY = 0.35;
const GRID_VERTICAL_COLOR = "#3b3a3c";
const GRID_VERTICAL_WIDTH = 0.5;
const GRID_HORIZONTAL_COLOR = "#c9c4cf";
const GRID_HORIZONTAL_WIDTH = 0.4;
const STEP_BADGE_HEIGHT = 16;
const STEP_BADGE_RADIUS = 8;
const STEP_BADGE_PADDING_X = 5;
const STEP_BADGE_COLOR = "#2e2a22";
const STEP_BADGE_TEXT_SIZE = 7;
const STEP_BADGE_PADDING_Y = 3;
const HEADER_PRIMARY_SIZE = 11;
const HEADER_SECONDARY_SIZE = 9;
const HEADER_SECONDARY_COLOR = "#6f6a75";
const HEADER_LINE_HEIGHT = 12;
const HEADER_BOX_TOP_OFFSET = 5;
const DISCLAIMER_COLOR = "#5b575f";
const HIGHLIGHT_COLOR = "#fff3a8";
const PRODUCT_UNDERLINE_COLOR = "#6d6875";
const PRODUCT_UNDERLINE_WIDTH = 0.5;
const HEADER_GRADIENT_TOP_OPACITY = 0.08;
const HEADER_GRADIENT_FADE = 1;
const DATE_VALUE_GAP = 3;
const HEADER_TABLE_GAP = -4;
const TABLE_TOP_LINE_GAP = 0;
const HEADER_ROW_GAP = 10;
const MIN_CELL_LINES = 4;
const CELL_PADDING = 10;
const CELL_CENTER_OFFSET = 1;

const DISCLAIMER =
  "*CORIUM CORRECTIVE 360° CANNOT BE COMBINED WITH ANY OTHER SKIN CARE PRODUCTS";

const LOGO_PATHS = [
  process.env.SKINPRO_LOGO_PATH,
  path.resolve(process.cwd(), "flower_logo_text.png"),
  path.resolve(process.cwd(), "SkincareByAmelia.png")
].filter(Boolean) as string[];

const WATERMARK_LOGO_PATHS = [
  process.env.SKINPRO_WATERMARK_LOGO_PATH,
  path.resolve(process.cwd(), "flower_icon_bg.png"),
  path.resolve(process.cwd(), "SkincareLogo.png")
].filter(Boolean) as string[];

function resolveLogoPath(): string | null {
  for (const candidate of LOGO_PATHS) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolveWatermarkLogoPath(): string | null {
  for (const candidate of WATERMARK_LOGO_PATHS) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function extractColumns(steps: StepsDict): ColumnData[] {
  let maxCol = 0;
  for (let i = 1; i <= 4; i += 1) {
    const headerKey = `Col${i}_Header`;
    const colKey = `Col${i}`;
    if (steps[headerKey] || steps[colKey]) {
      maxCol = i;
    }
  }

  if (maxCol === 0) {
    maxCol = 2;
  }

  const columns: ColumnData[] = [];
  for (let i = 1; i <= maxCol; i += 1) {
    const headerKey = `Col${i}_Header`;
    const colKey = `Col${i}`;
    const headerRaw =
      typeof steps[headerKey] === "string" ? (steps[headerKey] as string) : "";
    const header2Raw =
      typeof steps[`Col${i}_Header2`] === "string"
        ? (steps[`Col${i}_Header2`] as string)
        : "";
    const header = headerRaw.trim() || `Column ${i}`;

    const rawSteps = Array.isArray(steps[colKey])
      ? (steps[colKey] as StepItem[])
      : [];

    columns.push({
      header,
      header2: header2Raw.trim(),
      steps: rawSteps.map((step) => {
        const primary = step.product ?? "";
        const secondary = step.product2 ?? "";
        const product = primary || secondary;
        return {
          product,
          directions: step.directions ?? ""
        };
      })
    });
  }

  return columns;
}

function tokenizeHighlight(text: string): { text: string; highlight: boolean }[] {
  const tokens = text.split(/(\[\[highlight\]\]|\[\[\/highlight\]\])/);
  const segments: { text: string; highlight: boolean }[] = [];
  let isHighlight = false;

  for (const token of tokens) {
    if (token === "[[highlight]]") {
      isHighlight = true;
      continue;
    }
    if (token === "[[/highlight]]") {
      isHighlight = false;
      continue;
    }
    if (token) {
      segments.push({ text: token, highlight: isHighlight });
    }
  }

  return segments;
}

function stripLeadingWhitespace(
  line: { text: string; highlight: boolean }[]
): { text: string; highlight: boolean }[] {
  let index = 0;
  while (index < line.length) {
    const trimmed = line[index].text.replace(/^\s+/, "");
    if (trimmed) {
      if (trimmed !== line[index].text) {
        line[index] = { ...line[index], text: trimmed };
      }
      break;
    }
    index += 1;
  }
  return line.slice(index);
}

function findSplitIndex(
  doc: PDFKit.PDFDocument,
  word: string,
  availableWidth: number,
  availableChars: number
) {
  const minSplit = MIN_HYPHEN_PART;
  const maxSplit = word.length - MIN_HYPHEN_PART;
  if (maxSplit < minSplit) {
    return 0;
  }
  const maxLen = Math.min(
    maxSplit,
    Number.isFinite(availableChars) ? Math.max(0, availableChars - 1) : maxSplit
  );
  if (maxLen < minSplit) {
    return 0;
  }
  let best = 0;
  for (let i = minSplit; i <= maxLen; i += 1) {
    const candidate = `${word.slice(0, i)}-`;
    if (doc.widthOfString(candidate) <= availableWidth) {
      best = i;
    } else {
      break;
    }
  }
  return best;
}

type TextSegment = { text: string; highlight: boolean };
type TextLine = TextSegment[];

function uppercaseHighlightedText(text: string) {
  return tokenizeHighlight(text).map((segment) => segment.highlight
    ? `[[highlight]]${segment.text.toUpperCase()}[[/highlight]]`
    : segment.text.toUpperCase()).join("");
}

function productLabel(product: string) {
  return stripHighlightTokens(product).trim() ? `${product.trim()}:` : "";
}

/** Measure exactly the styled segments we draw, including inserted word breaks. */
function wrapHighlightedText(
  doc: PDFKit.PDFDocument,
  text: string,
  maxWidth: number,
  fontSize: number,
  font = FONT_BODY
): TextLine[] {
  doc.font(font).fontSize(fontSize);
  const lines: TextLine[] = [];
  let line: TextLine = [];
  let width = 0;
  const pushLine = () => {
    const cleaned = stripLeadingWhitespace(line);
    while (cleaned.length && !cleaned[cleaned.length - 1].text.trim()) cleaned.pop();
    if (cleaned.length) lines.push(cleaned);
    line = [];
    width = 0;
  };
  const append = (text: string, highlight: boolean) => {
    // Do not merge segments: PDFKit does not kern across separately drawn segments.
    line.push({ text, highlight });
    width += doc.widthOfString(text);
  };
  for (const segment of tokenizeHighlight(text)) {
    const parts = segment.text.replace(/\r\n?/g, "\n").split("\n");
    parts.forEach((part, index) => {
      for (const token of part.split(/(\s+)/).filter(Boolean)) {
        if (/^\s+$/.test(token)) {
          if (line.length && width + doc.widthOfString(" ") <= maxWidth) append(" ", segment.highlight);
          else if (line.length) pushLine();
          continue;
        }
        let remaining = token;
        while (remaining) {
          const available = maxWidth - width;
          if (doc.widthOfString(remaining) <= available) {
            append(remaining, segment.highlight);
            break;
          }
          // Prefer wrapping a whole word before introducing a hyphen.
          if (line.length && doc.widthOfString(remaining) <= maxWidth) {
            pushLine();
            continue;
          }
          const split = findSplitIndex(doc, remaining, available, Infinity);
          if (split) {
            append(`${remaining.slice(0, split)}-`, segment.highlight);
            remaining = remaining.slice(split);
            pushLine();
          } else if (line.length) {
            pushLine();
          } else {
            // A short unsplittable word is kept intact and checked by preflight.
            append(remaining, segment.highlight);
            remaining = "";
          }
        }
      }
      if (index < parts.length - 1) pushLine();
    });
  }
  pushLine();
  return lines;
}

function drawTextLine(
  doc: PDFKit.PDFDocument,
  line: TextLine,
  x: number,
  y: number,
  fontSize: number,
  lineHeight: number,
  font = FONT_BODY,
  color = "#1b1b1b"
) {
  doc.font(font).fontSize(fontSize);
  let cursor = x;
  for (const segment of line) {
    const width = doc.widthOfString(segment.text);
    if (segment.highlight) {
      doc.save().fillColor(HIGHLIGHT_COLOR).rect(cursor, y - 1, width, lineHeight).fill().restore();
    }
    doc.fillColor(color).text(segment.text, cursor, y, { lineBreak: false });
    cursor += width;
  }
  return cursor - x;
}

function drawProductBlock(args: {
  doc: PDFKit.PDFDocument;
  x: number;
  y: number;
  product: string;
  directions: string;
  maxWidth: number;
  fontSize: number;
  lineHeight: number;
  dryRun?: boolean;
}) {
  const { doc, x, y, product, directions, maxWidth, fontSize, lineHeight, dryRun } = args;
  let lineOffset = 0;
  if (productLabel(product)) {
    const productLines = wrapHighlightedText(doc, productLabel(product), maxWidth, fontSize, FONT_BODY_BOLD);
    productLines.forEach((line) => {
      const lineY = y + lineOffset * lineHeight;
      if (!dryRun) {
        const labelWidth = drawTextLine(doc, line, x, lineY, fontSize, lineHeight, FONT_BODY_BOLD);
        doc.save().strokeColor(PRODUCT_UNDERLINE_COLOR).lineWidth(PRODUCT_UNDERLINE_WIDTH);
        doc.moveTo(x, lineY + fontSize - 1).lineTo(x + labelWidth, lineY + fontSize - 1).stroke();
        doc.restore();
      }
      lineOffset += PRODUCT_LINE_SPACING;
    });
    lineOffset += PRODUCT_DESCRIPTION_GAP;
  }
  const lines = wrapHighlightedText(doc, directions, maxWidth, fontSize);
  if (!dryRun) {
    lines.forEach((line, index) => {
      drawTextLine(doc, line, x, y + (lineOffset + index) * lineHeight, fontSize, lineHeight);
    });
  }
  return lineOffset + lines.length;
}

function drawHeader(
  doc: PDFKit.PDFDocument,
  args: { clientName: string; startDate: string }
) {
  const { clientName, startDate } = args;
  const pageWidth = doc.page.width;

  const leftMargin = 24;
  const headerTop = 24;
  const logoOffsetY = -10;
  const logoWidth = 94;
  const logoHeight = 94;
  const logoX = leftMargin + 4;
  const logoY = headerTop + logoOffsetY;

  const logoPath = resolveLogoPath();
  if (logoPath) {
    doc.image(logoPath, logoX, logoY, { width: logoWidth, height: logoHeight });
  }

  const textLeftX = leftMargin + logoWidth + 20;
  const titleY = headerTop + 7;
  const infoY = titleY + 28;
  const disclaimerY = infoY + 22;
  const dividerY = headerTop + logoHeight + 8;

  doc.font(FONT_HEADER).fontSize(20);
  doc.text(DEFAULT_TITLE, textLeftX, titleY, { lineBreak: false });

  doc.font(FONT_LABEL).fontSize(12);
  doc.text("NAME:", textLeftX, infoY, { lineBreak: false });

  const nameX = textLeftX + doc.widthOfString("NAME: ");
  doc.font(FONT_BODY).fontSize(12);
  doc.text(clientName, nameX, infoY, { lineBreak: false });

  const dateLabel = "START DATE: ";
  const dateX = nameX + doc.widthOfString(clientName) + 80;
  doc.font(FONT_LABEL).fontSize(12);
  doc.text(dateLabel, dateX, infoY, { lineBreak: false });

  doc.font(FONT_BODY).fontSize(12);
  doc.text(startDate, dateX + doc.widthOfString(dateLabel) + DATE_VALUE_GAP, infoY, {
    lineBreak: false
  });

  doc.font(FONT_DISCLAIMER).fontSize(8.5);
  doc.fillColor(DISCLAIMER_COLOR);
  doc.text(DISCLAIMER, textLeftX, disclaimerY, { lineBreak: false });
  doc.fillColor("#000000");

  doc.lineWidth(0.4);

  return { dividerY };
}

function drawWatermark(doc: PDFKit.PDFDocument) {
  const logoPath = resolveWatermarkLogoPath();
  if (!logoPath) {
    return;
  }

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;

  const watermarkWidth = 500;
  const watermarkHeight = 500;
  const watermarkX = (pageWidth - watermarkWidth) / 2;
  const watermarkY = pageHeight - watermarkHeight - 110;

  doc.save();
  doc.opacity(0.08);
  doc.image(logoPath, watermarkX, watermarkY, {
    width: watermarkWidth,
    height: watermarkHeight
  });
  doc.restore();
}

type TableLayout = {
  headerY: number;
  rowTop: number;
  headerLineHeight: number;
  maxHeaderLines: number;
  headerLines: { line: TextLine; field: "header" | "header2"; fontSize: number }[][];
  fontSize: number;
  lineHeight: number;
  textOffsetX: number;
  textOffsetY: number;
  wrapWidth: number;
  leftMargin: number;
  stepLabelWidth: number;
  columnCount: number;
  columnXs: number[];
  columnWidth: number;
  columnGap: number;
  tableLeft: number;
  tableRight: number;
};

function getTableLayout(
  doc: PDFKit.PDFDocument,
  columns: ColumnData[],
  tableTop: number
): TableLayout {
  const pageWidth = doc.page.width;
  const leftMargin = 4;
  const rightMargin = 24;
  const stepLabelWidth = 42;
  const tableLeft = leftMargin + stepLabelWidth;
  const columnCount = columns.length;
  const columnGap = 0;
  const tableWidth = pageWidth - tableLeft - rightMargin;
  const columnWidth = (tableWidth - columnGap * (columnCount - 1)) / columnCount;

  const columnXs = Array.from({ length: columnCount }, (_, index) => {
    return tableLeft + index * (columnWidth + columnGap);
  });

  const headerY = tableTop;
  const headerLineHeight = HEADER_LINE_HEIGHT;
  const headerLines = columns.map((column) =>
    (["header", "header2"] as const).flatMap((field) => {
      const fontSize = field === "header" ? HEADER_PRIMARY_SIZE : HEADER_SECONDARY_SIZE;
      const uppercase = uppercaseHighlightedText(column[field]);
      return wrapHighlightedText(doc, uppercase, columnWidth - 12, fontSize)
        .map((line) => ({ line, field, fontSize }));
    })
  );
  const maxHeaderLines = Math.max(...headerLines.map((lines) => lines.length), 1);
  const rowTop = headerY + maxHeaderLines * headerLineHeight + HEADER_ROW_GAP;
  const fontSize = 10;
  const lineHeight = 10;
  const textOffsetX = 6;
  const textOffsetY = -4;
  const wrapWidth = columnWidth - 14;
  const tableRight = tableLeft + columnCount * (columnWidth + columnGap) - columnGap;

  return {
    headerY,
    rowTop,
    headerLineHeight,
    maxHeaderLines,
    headerLines,
    fontSize,
    lineHeight,
    textOffsetX,
    textOffsetY,
    wrapWidth,
    leftMargin,
    stepLabelWidth,
    columnCount,
    columnXs,
    columnWidth,
    columnGap,
    tableLeft,
    tableRight
  };
}

function measureRowHeights(
  doc: PDFKit.PDFDocument,
  columns: ColumnData[],
  layout: TableLayout
) {
  const maxSteps = Math.max(...columns.map((column) => column.steps.length), 0);
  const rowHeights: number[] = [];

  for (let i = 0; i < maxSteps; i += 1) {
    const heights = columns.map((column, index) => {
      const step = column.steps[i] ?? { product: "", directions: "" };
      return drawProductBlock({
        doc,
        x: layout.columnXs[index] + layout.textOffsetX,
        y: 0,
        product: step.product ?? "",
        directions: step.directions ?? "",
        maxWidth: layout.wrapWidth,
        fontSize: layout.fontSize,
        lineHeight: layout.lineHeight,
        dryRun: true
      });
    });

    const height =
      Math.max(Math.max(...heights, MIN_CELL_LINES), MIN_CELL_LINES) *
        layout.lineHeight +
      CELL_PADDING;
    rowHeights.push(height);
  }

  return rowHeights;
}

function getPageBreaks(
  rowHeights: number[],
  layout: TableLayout,
  pageHeight: number,
  footerHeight: number
) {
  const breaks: { startRow: number; endRow: number }[] = [];
  const pageBottom = pageHeight - footerHeight;
  let startRow = 0;

  while (startRow < rowHeights.length) {
    let currentY = layout.rowTop;
    let endRow = startRow;

    while (
      endRow < rowHeights.length &&
      currentY + rowHeights[endRow] <= pageBottom
    ) {
      currentY += rowHeights[endRow];
      endRow += 1;
    }

    if (endRow === startRow) {
      endRow = Math.min(startRow + 1, rowHeights.length);
    }

    breaks.push({ startRow, endRow });
    startRow = endRow;
  }

  return breaks;
}

function drawTablePage(
  doc: PDFKit.PDFDocument,
  columns: ColumnData[],
  layout: TableLayout,
  rowHeights: number[],
  startRow: number,
  endRow: number,
  footerHeight: number
) {
  if (DEBUG_PAGE_CUTOFF) {
    doc.save();
    doc.strokeColor("#ff4d4f").lineWidth(0.6);
    doc.rect(0, doc.page.height - footerHeight, doc.page.width, footerHeight).stroke();
    doc.restore();
  }

  const headerBoxTop = layout.headerY - HEADER_BOX_TOP_OFFSET;
  const headerBoxHeight =
    layout.maxHeaderLines * layout.headerLineHeight + HEADER_BOX_TOP_OFFSET;
  const topLineY =
    layout.headerY + layout.maxHeaderLines * layout.headerLineHeight + TABLE_TOP_LINE_GAP;
  const rowContentOffset = layout.rowTop - topLineY;

  // Header background intentionally left transparent.

  doc.save();
  doc.strokeColor(GRID_VERTICAL_COLOR).lineWidth(GRID_VERTICAL_WIDTH);
  doc
    .moveTo(layout.tableLeft, headerBoxTop)
    .lineTo(layout.tableRight, headerBoxTop)
    .stroke();
  doc.restore();

  layout.headerLines.forEach((lines, index) => {
    lines.forEach(({ line, field, fontSize }, lineIndex) => {
      doc.font(FONT_BODY).fontSize(fontSize);
      const headerWidth = line.reduce((width, segment) => width + doc.widthOfString(segment.text), 0);
      const headerX = layout.columnXs[index] + (layout.columnWidth - headerWidth) / 2;
      drawTextLine(doc, line, headerX, layout.headerY + lineIndex * layout.headerLineHeight,
        fontSize, layout.headerLineHeight, FONT_BODY, field === "header2" ? HEADER_SECONDARY_COLOR : "#000000");
    });
  });
  doc.fillColor("#000000");

  drawWatermark(doc);

  let rowY = layout.rowTop;
  for (let i = startRow; i < endRow; i += 1) {
    const cellHeight = rowHeights[i];

    const shadeCell = (colIndex: number, rowIndex: number) => {
      if (layout.columnCount === 2) {
        return rowIndex % 2 === 0 ? colIndex === 1 : colIndex === 0;
      }
      return (colIndex % 2 === 0 && rowIndex % 2 === 1) ||
        (colIndex % 2 === 1 && rowIndex % 2 === 0);
    };

    doc.save();
    doc.fillColor(ROW_TINT_COLOR);
    doc.opacity(ROW_TINT_OPACITY);
    columns.forEach((_, colIndex) => {
      if (shadeCell(colIndex, i)) {
        doc
          .rect(
            layout.columnXs[colIndex],
            rowY - rowContentOffset,
            layout.columnWidth,
            cellHeight
          )
          .fill();
      }
    });
    doc.restore();

    const badgeLabel = `${i + 1}`;
    const badgeDiameter = STEP_BADGE_HEIGHT;
    const badgeRadius = badgeDiameter / 2;
    const badgeCenterX = layout.tableLeft - 4 - badgeRadius;
    const badgeCenterY = rowY + cellHeight / 2 - 10;
    doc.save();
    doc.fillColor(STEP_BADGE_COLOR);
    doc.circle(badgeCenterX, badgeCenterY, badgeRadius).fill();
    doc.fillColor("#ffffff");
    doc.font(FONT_BODY_BOLD).fontSize(STEP_BADGE_TEXT_SIZE);
    const textWidth = doc.widthOfString(badgeLabel);
    doc.text(
      badgeLabel,
      badgeCenterX - textWidth / 2,
      badgeCenterY - STEP_BADGE_TEXT_SIZE / 2 + 1,
      { lineBreak: false }
    );
    doc.restore();

    columns.forEach((column, colIndex) => {
      const step = column.steps[i] ?? { product: "", directions: "" };
      const contentLines = drawProductBlock({
        doc,
        x: layout.columnXs[colIndex] + layout.textOffsetX,
        y: 0,
        product: step.product ?? "",
        directions: step.directions ?? "",
        maxWidth: layout.wrapWidth,
        fontSize: layout.fontSize,
        lineHeight: layout.lineHeight,
        dryRun: true
      });
      const contentHeight = contentLines * layout.lineHeight;
      const rowTopLineY = topLineY + (rowY - layout.rowTop);
      const contentStart =
        rowTopLineY + (cellHeight - contentHeight) / 2 + CELL_CENTER_OFFSET;
      drawProductBlock({
        doc,
        x: layout.columnXs[colIndex] + layout.textOffsetX,
        y: contentStart,
        product: step.product ?? "",
        directions: step.directions ?? "",
        maxWidth: layout.wrapWidth,
        fontSize: layout.fontSize,
        lineHeight: layout.lineHeight,
        dryRun: false
      });
    });

    rowY += cellHeight;
  }

  const tableBottom =
    topLineY +
    rowHeights
      .slice(startRow, endRow)
      .reduce((sum, height) => sum + height, 0);

  // Vertical lines
  doc.save();
  doc.strokeColor(GRID_VERTICAL_COLOR).lineWidth(GRID_VERTICAL_WIDTH);
  for (let i = 0; i <= layout.columnCount; i += 1) {
    const lineX =
      i === 0
        ? layout.tableLeft
        : i === layout.columnCount
        ? layout.tableRight
        : layout.columnXs[i];
    doc.moveTo(lineX, headerBoxTop).lineTo(lineX, tableBottom).stroke();
  }
  doc.restore();

  // Horizontal lines
  let lineY = topLineY;
  doc.save();
  doc.strokeColor(GRID_VERTICAL_COLOR).lineWidth(GRID_VERTICAL_WIDTH);
  doc
    .moveTo(layout.tableLeft, lineY)
    .lineTo(layout.tableRight, lineY)
    .stroke();
  doc.restore();

  doc.save();
  doc.strokeColor(GRID_HORIZONTAL_COLOR).lineWidth(GRID_HORIZONTAL_WIDTH);
  rowHeights.slice(startRow, endRow).forEach((height) => {
    lineY += height;
    doc
      .moveTo(layout.tableLeft, lineY)
      .lineTo(layout.tableRight, lineY)
      .stroke();
  });
  doc.restore();

  return;
}

export type PrescriptionLayoutIssue = {
  /** Column and optional row use the 1-based labels shown in the editor. */
  column: number;
  row?: number;
  field: "header" | "header2" | "product" | "directions";
  message: string;
};

export class PrescriptionLayoutError extends Error {
  readonly issues: PrescriptionLayoutIssue[];
  constructor(issues: PrescriptionLayoutIssue[]) {
    super("Some prescription text does not fit. Correct the listed fields before saving.");
    this.name = "PrescriptionLayoutError";
    this.issues = issues;
  }
}

// Built-in Helvetica uses WinAnsi. Reject characters it cannot draw instead of
// silently publishing blank/garbled glyphs. Ordinary Unicode whitespace is normalized.
const WIN_ANSI_EXTRA = new Set(Array.from("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ"));
function unsupportedCharacters(text: string) {
  return Array.from(new Set(Array.from(stripHighlightTokens(text)).filter((character) => {
    const code = character.codePointAt(0)!;
    return !/\s/.test(character) && !(code >= 32 && code <= 126) &&
      !(code >= 160 && code <= 255) && !WIN_ANSI_EXTRA.has(character);
  })));
}

function validateLayout(doc: PDFKit.PDFDocument, columns: ColumnData[], layout: TableLayout, rowHeights: number[]) {
  const issues: PrescriptionLayoutIssue[] = [];
  const availableHeight = doc.page.height - FOOTER_HEIGHT - layout.rowTop;
  const checkText = (text: string, issue: Omit<PrescriptionLayoutIssue, "message">,
    maxWidth: number, fontSize: number, font = FONT_BODY) => {
    const unsupported = unsupportedCharacters(text);
    if (unsupported.length) {
      issues.push({ ...issue, message: `The PDF font cannot display ${unsupported.slice(0, 5).join(" ")}. Replace these characters.` });
    }
    const lines = wrapHighlightedText(doc, text, maxWidth, fontSize, font);
    if (lines.some((line) => line.reduce((width, segment) => width + doc.widthOfString(segment.text), 0) > maxWidth + 0.01)) {
      issues.push({ ...issue, message: "This text is wider than its column. Add a space or shorten it." });
    }
    return lines.length;
  };
  columns.forEach((column, index) => {
    for (const field of ["header", "header2"] as const) {
      const fontSize = field === "header" ? HEADER_PRIMARY_SIZE : HEADER_SECONDARY_SIZE;
      const text = uppercaseHighlightedText(column[field]);
      checkText(text, { column: index + 1, field }, layout.columnWidth - 12, fontSize);
      if (availableHeight < MIN_CELL_LINES * layout.lineHeight + CELL_PADDING &&
        layout.headerLines[index].length === layout.maxHeaderLines && stripHighlightTokens(column[field]).trim()) {
        issues.push({ column: index + 1, field, message: "The column headings leave too little room for a step. Shorten the headings." });
      }
    }
    column.steps.forEach((step, row) => {
      const productCount = checkText(productLabel(step.product), { column: index + 1, row: row + 1, field: "product" }, layout.wrapWidth, layout.fontSize, FONT_BODY_BOLD);
      const directionCount = checkText(step.directions, { column: index + 1, row: row + 1, field: "directions" }, layout.wrapWidth, layout.fontSize);
      const productLines = productCount ? productCount * PRODUCT_LINE_SPACING + PRODUCT_DESCRIPTION_GAP : 0;
      const height = Math.max(productLines + directionCount, MIN_CELL_LINES) * layout.lineHeight + CELL_PADDING;
      if (rowHeights[row] > availableHeight && height > availableHeight && availableHeight >= MIN_CELL_LINES * layout.lineHeight + CELL_PADDING) {
        if (productLines >= directionCount) issues.push({ column: index + 1, row: row + 1, field: "product", message: "This step is too tall for one page. Shorten the product name or split the step." });
        if (directionCount) issues.push({ column: index + 1, row: row + 1, field: "directions", message: "This step is too tall for one page. Shorten the directions or split them into another step." });
      }
    });
  });
  if (issues.length) throw new PrescriptionLayoutError(issues);
}

/** Render and validate entirely in memory. No existing file can be changed on failure. */
export async function buildPrescriptionPdf(args: Pick<GenerateArgs, "clientName" | "steps">) {
  const { clientName, steps } = args;
  const columns = extractColumns(steps);
  if (columns.length < 2 || columns.length > 4) throw new Error("Unsupported column count");
  const doc = new PDFDocument({ size: "LETTER", margin: 0 });
  const buffers: Buffer[] = [];
  const completed = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => buffers.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.on("error", reject);
  });
  // Attach a handler before measuring so failed preflight cannot leave an unhandled stream rejection.
  void completed.catch(() => {});
  try {
    const tableTop = 24 + 94 + 8 + HEADER_TABLE_GAP;
    const layout = getTableLayout(doc, columns, tableTop);
    const rowHeights = measureRowHeights(doc, columns, layout);
    validateLayout(doc, columns, layout, rowHeights);
    const pageBreaks = getPageBreaks(rowHeights, layout, doc.page.height, FOOTER_HEIGHT);
    const pages = pageBreaks.length ? pageBreaks : [{ startRow: 0, endRow: 0 }];
    pages.forEach((page, index) => {
      if (index) doc.addPage({ size: "LETTER", margin: 0 });
      drawHeader(doc, { clientName, startDate: steps.start_date || "" });
      drawTablePage(doc, columns, layout, rowHeights, page.startRow, page.endRow, FOOTER_HEIGHT);
    });
    doc.end();
    return { buffer: await completed, pageCount: pages.length };
  } catch (error) {
    (doc as unknown as { destroy(): void }).destroy();
    throw error;
  }
}

export async function generatePrescriptionPdf(args: GenerateArgs) {
  const { clientId, clientName, steps, outputPath } = args;
  const { buffer, pageCount } = await buildPrescriptionPdf({ clientName, steps });
  const columnCount = extractColumns(steps).length;
  const startDate = steps.start_date || "";
  const safeDate = startDate.replace(/\//g, "-");
  const paths = loadSkinproPaths();
  const clientDir = path.join(paths.prescriptionsDir, `${safeClientName(clientName)}_${clientId}`);
  const directory = outputPath ? path.dirname(outputPath) : clientDir;
  ensureDir(directory);
  const filePath = outputPath ?? uniqueFilePath(clientDir, `${safeDate}_${columnCount}-col`, ".pdf");
  const temporaryPath = path.join(directory, `.${path.basename(filePath)}.${crypto.randomUUID()}.tmp`);
  try {
    await fs.promises.writeFile(temporaryPath, buffer, { flag: "wx" });
    await fs.promises.rename(temporaryPath, filePath);
  } finally {
    await fs.promises.rm(temporaryPath, { force: true });
  }
  return { filePath, formType: `${columnCount}-column`, startDate, pageCount };
}
