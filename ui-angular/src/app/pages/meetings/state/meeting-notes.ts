import type { TranscriptsGetResult } from "@openclaw/gateway-protocol";
import MarkdownIt from "markdown-it";

const parser = new MarkdownIt("commonmark");

/** The notes without the title, which the page shows, and without the speech, which has its own tab. */
export function meetingNotes({ session, summary }: TranscriptsGetResult): string {
  if (!summary) return "";
  const title = `# ${session.title || session.sessionId}\n`;
  const { markdown } = summary;
  return withoutTranscript(markdown.startsWith(title) ? markdown.slice(title.length) : markdown);
}

function withoutTranscript(markdown: string): string {
  const lines = markdown.split(/\r\n?|\n/u);
  const tokens = parser.parse(markdown, {});
  const notes: string[] = [];
  let keptFrom = 0;
  let transcript = false;
  for (const [index, token] of tokens.entries()) {
    const heading = token.type === "heading_open" && token.level === 0;
    if (!heading || (token.tag !== "h1" && token.tag !== "h2") || !token.map) continue;
    const [line] = token.map;
    if (transcript) {
      keptFrom = line;
      transcript = false;
    }
    if (token.tag === "h2" && tokens[index + 1]?.content.trim() === "Transcript") {
      notes.push(lines.slice(keptFrom, line).join("\n"));
      transcript = true;
    }
  }
  if (!transcript) notes.push(lines.slice(keptFrom).join("\n"));
  return notes.join("\n");
}
