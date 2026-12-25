import type { SessionDiffFile } from "@openclaw/gateway-protocol";
import { describe, expect, it } from "vitest";
import { type ReviewNode, reviewTree } from "./review-tree";

const files = (...paths: string[]): SessionDiffFile[] =>
  paths.map((path) => ({ path, status: "modified", additions: 1, deletions: 0 }));

type Outline = string | readonly [folder: string, content: Outline[]];
const outline = (nodes: readonly ReviewNode[]): Outline[] =>
  nodes.map((node) => (node.kind === "file" ? node.name : [node.name, outline(node.children)]));

describe("the tree of changed files", () => {
  it("puts folders first and joins folders that hold only one folder", () => {
    const paths = ["zoo.ts", "src/app/chat/b.ts", "src/app/chat/a.ts", "docs/guide/start.md"];
    expect(outline(reviewTree(files(...paths), ""))).toEqual([
      ["docs/guide", ["start.md"]],
      ["src/app/chat", ["a.ts", "b.ts"]],
      "zoo.ts",
    ]);
  });

  it("does not join a folder that also holds a file", () => {
    expect(outline(reviewTree(files("src/index.ts", "src/app/main.ts"), ""))).toEqual([
      ["src", [["app", ["main.ts"]], "index.ts"]],
    ]);
  });

  it("finds a letter that a path writes in another way", () => {
    const composed = "src/Caf\u00e9.ts";
    const tree = reviewTree(files(composed, "src/other.ts"), "CAFE\u0301");
    expect(outline(tree)).toEqual([["src", ["Caf\u00e9.ts"]]]);
  });

  it("keeps names of the prototype of an object", () => {
    expect(outline(reviewTree(files("__proto__/constructor", "toString"), ""))).toEqual([
      ["__proto__", ["constructor"]],
      "toString",
    ]);
  });
});
