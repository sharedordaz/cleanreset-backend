export type SaveEntryInput = {
  relapseLevel: "safe" | "trigger" | "warning" | "relapse";
  journal: string;
  usedTools: string[];
  version: number;
};
