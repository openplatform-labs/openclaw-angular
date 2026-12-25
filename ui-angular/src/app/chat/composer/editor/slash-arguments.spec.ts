import { SLASH_COMMANDS } from "@ui/lib/chat/commands.ts";
import { expect, it } from "vitest";
import { resolveSlashArgumentOptions, slashArgumentHint } from "./slash-arguments";

const props = { sessions: null, modelCatalog: [], modelSwitching: false };

it("hints at the argument until something is written there", () => {
  const withArguments = SLASH_COMMANDS.filter((command) =>
    slashArgumentHint(`/${command.name} `, props),
  );
  expect(withArguments.length).toBeGreaterThan(0);
  for (const { name } of withArguments) {
    expect(slashArgumentHint(`/${name} x`, props)).toBeUndefined();
    expect(slashArgumentHint(`Say /${name} `, props)).toBeUndefined();
  }
  expect(slashArgumentHint("/unknown-command ", props)).toBeUndefined();
});

it("offers the fixed options of a command", () => {
  const command = SLASH_COMMANDS.find(({ argOptions }) => argOptions?.length);
  expect(command && resolveSlashArgumentOptions(command, props)?.length).toBeGreaterThan(0);
});
