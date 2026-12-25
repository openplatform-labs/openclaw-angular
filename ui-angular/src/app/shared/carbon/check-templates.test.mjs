import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { checkTemplates } from "./check-templates.mjs";

function check(template, file = "part.ts") {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "check-templates-"));
  try {
    const target = path.join(folder, file);
    const isHtml = file.endsWith(".html");
    const metadata = isHtml ? `templateUrl: "./${file}"` : `template: \`${template}\``;
    fs.writeFileSync(path.join(folder, "part.ts"), `@Component({ ${metadata} }) class Part {}`);
    if (isHtml) fs.writeFileSync(target, template);
    return checkTemplates([path.join(folder, "part.ts")]).map((line) =>
      line.slice(line.lastIndexOf(path.basename(target))),
    );
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
}

test("finds attributes that a Carbon element does not know, also inside blocks", () => {
  assert.deepEqual(
    check('<cds-button knd="ghost" />\n@if (a) { <cds-text-input helper-text="x" /> }'),
    [
      "part.ts:1 <cds-button knd>: it has no such property",
      "part.ts:2 <cds-text-input helper-text>: write helperText",
    ],
  );
  assert.deepEqual(check('<cds-text-input [attr.helper-text]="x" />', "part.html"), [
    "part.html:1 <cds-text-input helper-text>: write helperText",
  ]);
});

test("accepts inputs, HTML attributes and other elements", () => {
  const template =
    '<cds-button kind="ghost" tooltipText="Add" class="a" slot="b" data-modal-close ' +
    'aria-label="c" [attr.aria-busy]="d" spellcheck="false" #button (click)="e()" /><p knd="x"></p>';
  assert.deepEqual(check(template), []);
});

test("our own templates have none", () => {
  assert.deepEqual(checkTemplates(), []);
});
