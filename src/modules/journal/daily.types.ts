// Public save payload shape. Version is a JavaScript-safe integer at the API boundary.

export type SaveEntryInput = {
  relapseLevel: "safe" | "trigger" | "warning" | "relapse";
  journal: string;
  usedTools: string[];
  version: number;
};
