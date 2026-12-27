import { stageOrigins } from "../../../infra/src/stage";

// Nothing has a default, so no run reaches a stage that nobody named.
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

function deployedStage(): "staging" | "production" {
  const stage = required("STAGE");
  if (stage !== "staging" && stage !== "production")
    throw new Error(`STAGE must be staging or production, not ${stage}`);
  return stage;
}

export const STAGE = deployedStage();
export const ORIGINS = stageOrigins(STAGE, {
  public: required("SITE_URL"),
  members: required("MEMBERS_URL"),
  admin: required("ADMIN_URL"),
});
