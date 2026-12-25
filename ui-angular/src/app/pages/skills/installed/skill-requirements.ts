import type { SkillStatusEntry } from "@ui/api/types.ts";

export type SkillInstallOption = SkillStatusEntry["install"][number];

type ProgramRow = { kind: "bin"; name: string; missing: boolean; install: boolean };
type FactRow = { kind: "env" | "config" | "os"; name: string; missing: boolean };
export type SkillRequirement = ProgramRow | { kind: "key"; name: string } | FactRow;

/** The first installer that brings a program which is missing. */
export function skillInstaller(skill: SkillStatusEntry): SkillInstallOption | undefined {
  const missing = new Set([...skill.missing.bins, ...skill.missing.anyBins]);
  return skill.install.find((option) => option.bins.some((bin) => missing.has(bin)));
}

/** What a skill needs: programs, its key, variables, configuration, and the operating system. */
export function skillRequirements(
  skill: SkillStatusEntry,
  installer = skillInstaller(skill),
): SkillRequirement[] {
  const rows: SkillRequirement[] = [];
  const declared = (key: keyof SkillStatusEntry["requirements"]) => [
    ...new Set([...skill.requirements[key], ...skill.missing[key]]),
  ];
  // One button is enough: the installer brings all its programs.
  let offered = false;
  const program = (names: string[], missing: boolean): ProgramRow => {
    const install =
      !offered && missing && names.some((name) => installer?.bins.includes(name) === true);
    offered ||= install;
    return { kind: "bin", name: names.join(" / "), missing, install };
  };

  for (const bin of declared("bins")) {
    rows.push(program([bin], skill.missing.bins.includes(bin)));
  }
  const alternatives = declared("anyBins");
  if (alternatives.length > 0) {
    rows.push(program(alternatives, skill.missing.anyBins.length > 0));
  }
  if (skill.primaryEnv) {
    rows.push({ kind: "key", name: skill.primaryEnv });
  }
  for (const name of declared("env")) {
    if (name !== skill.primaryEnv) {
      rows.push({ kind: "env", name, missing: skill.missing.env.includes(name) });
    }
  }
  for (const name of declared("config")) {
    rows.push({ kind: "config", name, missing: skill.missing.config.includes(name) });
  }
  const systems = declared("os");
  if (systems.length > 0) {
    rows.push({ kind: "os", name: systems.join(", "), missing: skill.missing.os.length > 0 });
  }
  return rows;
}
