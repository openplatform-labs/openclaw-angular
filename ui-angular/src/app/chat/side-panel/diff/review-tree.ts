import type { SessionDiffFile } from "@openclaw/gateway-protocol";

export type ReviewFileNode = {
  readonly kind: "file";
  readonly key: string;
  readonly name: string;
  readonly path: string;
  readonly file: SessionDiffFile;
};
export type ReviewDirectoryNode = {
  readonly kind: "directory";
  readonly key: string;
  readonly name: string;
  readonly path: string;
  readonly children: readonly ReviewNode[];
};
export type ReviewNode = ReviewFileNode | ReviewDirectoryNode;

type Directory = Omit<ReviewDirectoryNode, "children"> & {
  readonly children: (Directory | ReviewFileNode)[];
};

/** Paths and queries can write the same letter in two ways. */
export const normalizeForSearch = (text: string): string => text.toLowerCase().normalize("NFC");

/** One row for folders that hold nothing but one folder. Folders come first. */
function compact(nodes: readonly (Directory | ReviewFileNode)[]): ReviewNode[] {
  return nodes
    .map((first): ReviewNode => {
      if (first.kind === "file") {
        return first;
      }
      let node = first;
      let only = node.children[0];
      while (node.children.length === 1 && only?.kind === "directory") {
        node = { ...only, name: `${node.name}/${only.name}` };
        only = node.children[0];
      }
      return { ...node, children: compact(node.children) };
    })
    .toSorted(
      (left, right) =>
        Number(left.kind === "file") - Number(right.kind === "file") ||
        left.name.localeCompare(right.name),
    );
}

/** The changed files whose path contains the query, in their folders. */
export function reviewTree(files: readonly SessionDiffFile[], query: string): ReviewNode[] {
  const root: Directory = {
    kind: "directory",
    key: "directory:",
    name: "",
    path: "",
    children: [],
  };
  const directories = new Map<string, Directory>([["", root]]);
  const filter = normalizeForSearch(query.trim());
  for (const file of files) {
    if (filter && !normalizeForSearch(file.path).includes(filter)) {
      continue;
    }
    const parts = file.path.replace(/\/$/, "").split("/");
    let parent = root;
    for (const [index, name] of parts.slice(0, -1).entries()) {
      const path = parts.slice(0, index + 1).join("/");
      const key = `directory:${path}`;
      let directory = directories.get(key);
      if (!directory) {
        directory = { kind: "directory", key, name, path, children: [] };
        directories.set(key, directory);
        parent.children.push(directory);
      }
      parent = directory;
    }
    parent.children.push({
      kind: "file",
      key: `file:${file.path}`,
      name: parts.at(-1) ?? file.path,
      path: file.path,
      file,
    });
  }
  return compact(root.children);
}
