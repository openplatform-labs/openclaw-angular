import { describe, expect, it } from "vitest";
import { diffCounts, diffLines, instructionsBody, instructionsDescription } from "./instructions";

const block = (facts: string) => `---\n${facts}\n---\n# Procedure\n`;

describe("instructionsBody", () => {
  it.each([
    ["without facts", "# Procedure\n", "# Procedure\n"],
    ["after the facts", block("name: orchard"), "# Procedure\n"],
    ["after an empty block", "---\n---\nText", "Text"],
    ["with line ends of Windows", "---\r\nname: x\r\n---\r\nText", "Text"],
    ["with a block that never ends", "---\nname: x\n", "---\nname: x\n"],
    ["with a rule further down", "Text\n---\nMore", "Text\n---\nMore"],
  ])("finds the text %s", (_label, content, body) => {
    expect(instructionsBody(content)).toBe(body);
  });
});

describe("instructionsDescription", () => {
  it.each([
    ["plain", "description: Tend fruit trees", "Tend fruit trees"],
    ["plain with a comment", "description: Tend trees # daily", "Tend trees"],
    ["plain on more lines", "description: Tend\n  fruit\n  trees\nname: x", "Tend fruit trees"],
    ["with a colon", "description: Use when: always", "Use when: always"],
    ["in double quotes", 'description: "Tend \\"old\\" trees: daily"', 'Tend "old" trees: daily'],
    ["in single quotes", "description: 'It''s # ripe' # note", "It's # ripe"],
    [
      "folded",
      "description: >\n  Archived release\n  notes\n\n  More\nname: x",
      "Archived release notes\nMore",
    ],
    ["folded and stripped", "description: >-\n  Archived\n  notes", "Archived notes"],
    ["literal", "description: |\n  One\n    Two\n", "One\n  Two"],
    ["with a quoted key", '"description": Tend trees', "Tend trees"],
  ])("reads one that is %s", (_label, facts, expected) => {
    expect(instructionsDescription(block(facts))).toBe(expected);
  });

  it.each([
    ["no facts", "# Procedure"],
    ["no description", block("name: orchard")],
    ["one inside another value", block("metadata:\n  description: Inner")],
    ["an empty one", block("description:\nname: x")],
    ["null", block("description: null")],
    ["a list", block("description: [a, b]")],
  ])("has nothing for %s", (_label, content) => {
    expect(instructionsDescription(content)).toBeUndefined();
  });
});

describe("diffLines", () => {
  it("keeps the lines around a change", () => {
    expect(diffLines("a\nb\nc", "a\nx\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "remove", text: "b" },
      { kind: "add", text: "x" },
      { kind: "same", text: "c" },
    ]);
    expect(diffCounts("a\nb\nc", "a\nx\ny\nc")).toEqual({ add: 2, remove: 1 });
  });

  it("gives up on texts that are too long, but not on a long text with a short change", () => {
    const text = (mark: string) =>
      Array.from({ length: 1500 }, (_, line) => mark + line).join("\n");
    expect(diffLines(text("a"), text("b"))).toBeNull();
    expect(diffCounts(text("a"), text("b"))).toBeNull();
    expect(diffCounts(text("a"), `${text("a")}\nmore`)).toEqual({ add: 1, remove: 0 });
  });
});
