const CSV_PREVIEW_MAX_CELLS = 10_000;

/** The records of a CSV file, or null when it is malformed or too large to show as a table. */
export function parseCsvRows(text: string): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  let recordStart = 0;
  let cellCount = 0;
  const source = text.startsWith("\uFEFF") ? text.slice(1) : text;
  for (let index = 0; index < source.length; index += 1) {
    const char = source.charAt(index);
    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = false;
        closedQuote = true;
      }
    } else if (char === '"') {
      if (field || closedQuote) {
        return null;
      }
      quoted = true;
    } else if (char === "," || char === "\n" || char === "\r") {
      cellCount += 1;
      if (cellCount > CSV_PREVIEW_MAX_CELLS) {
        return null;
      }
      row.push(field);
      field = "";
      closedQuote = false;
      if (char === ",") {
        continue;
      }
      if (char === "\r" && source[index + 1] === "\n") {
        index += 1;
      }
      rows.push(row);
      row = [];
      recordStart = index + 1;
    } else {
      if (closedQuote) {
        return null;
      }
      field += char;
    }
  }
  if (quoted) {
    return null;
  }
  if (recordStart < source.length) {
    if (cellCount === CSV_PREVIEW_MAX_CELLS) {
      return null;
    }
    row.push(field);
    rows.push(row);
  }
  return rows;
}
