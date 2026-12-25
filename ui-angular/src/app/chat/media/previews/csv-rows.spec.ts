import { expect, it } from "vitest";
import { parseCsvRows } from "./csv-rows";

it("reads quoted fields, line breaks in fields and a byte order mark", () => {
  expect(
    parseCsvRows(
      '\uFEFFRank,PR,Recommended next action\r\n1,188791,"Inspect the shard, then ""rerun"".\nReview #178405."\r\n2,190002,\r\n',
    ),
  ).toEqual([
    ["Rank", "PR", "Recommended next action"],
    ["1", "188791", 'Inspect the shard, then "rerun".\nReview #178405.'],
    ["2", "190002", ""],
  ]);
});

it.each(['name\r\n""', 'name\r\n""\r\n'])("keeps one empty record in %j", (text) => {
  expect(parseCsvRows(text)).toEqual([["name"], [""]]);
});

it.each([
  { reason: "over the cell budget", text: `name\n${"x,".repeat(9_999)}x` },
  { reason: "with a quote in an unquoted field", text: 'part,qty\r\n12",2\r\nbolt,3' },
  { reason: "with an unterminated quoted field", text: 'part,qty\r\n"12,2' },
  { reason: "with text after a closing quote", text: 'part,qty\r\n"12"x,2' },
])("refuses a file $reason", ({ text }) => {
  expect(parseCsvRows(text)).toBeNull();
});

it("accepts exactly the cell budget", () => {
  expect(parseCsvRows(`${"x,".repeat(9_999)}x`)?.[0]).toHaveLength(10_000);
});
