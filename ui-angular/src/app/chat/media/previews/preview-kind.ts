/** The media type of a Content-Type value, without its parameters. */
export function mediaType(value: string): string {
  return value.split(";", 1)[0]?.trim().toLowerCase() ?? "";
}

export function isHtmlDocument(mimeType: string, filename: string): boolean {
  return mediaType(mimeType) === "text/html" || /\.html?$/i.test(filename);
}

export type TextPreviewKind = "html" | "csv" | "markdown";

/** A stated type wins over the file name. Null shows plain text only. */
export function textPreviewKind(mimeType: string, filename: string): TextPreviewKind | null {
  if (isHtmlDocument(mimeType, filename)) {
    return "html";
  }
  const type = mediaType(mimeType);
  if (type === "text/csv") {
    return "csv";
  }
  if (type === "text/markdown" || type === "text/x-markdown") {
    return "markdown";
  }
  if (/\.csv$/i.test(filename)) {
    return "csv";
  }
  return /\.(?:md|markdown)$/i.test(filename) ? "markdown" : null;
}
