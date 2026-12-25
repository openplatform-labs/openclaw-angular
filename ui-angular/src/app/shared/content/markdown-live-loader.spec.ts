import { expect, it } from "vitest";
import { loadStreamingMarkdown } from "./markdown-live-loader";

it("loads the streaming renderer once and then answers synchronously", async () => {
  expect(loadStreamingMarkdown.peek()).toBeUndefined();
  const first = loadStreamingMarkdown.preload();
  expect(loadStreamingMarkdown()).toBe(first);
  const renderer = await first;
  expect(loadStreamingMarkdown.peek()).toBe(renderer);
  const [stable, tail] = renderer.toStreamingMarkdownDomParts(
    'Done\n\n**Open <img src="x" onerror="alert(1)">',
    {},
    "loader",
  );
  const html = [stable, tail].map((part) => (typeof part === "string" ? part : part.html)).join("");
  expect(html).toContain("<p>Done</p>");
  expect(html).toContain("<strong>Open");
  expect(html).not.toMatch(/<img[^>]*onerror/u);
});
