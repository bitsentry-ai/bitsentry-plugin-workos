import type { WorkosActionSpec } from "../types";

import { DIRECTORY_SYNC_ACTIONS } from "./directory-sync";
import { ESCAPE_HATCH_ACTIONS } from "./escape-hatch";
import { MEMBERSHIP_ACTIONS } from "./memberships";
import { ORGANIZATION_ACTIONS } from "./organizations";
import { SSO_AND_AUDIT_ACTIONS } from "./sso-and-audit";
import { USER_ACTIONS } from "./users";

export const ALL_ACTION_SPECS: readonly WorkosActionSpec[] = [
  ...ORGANIZATION_ACTIONS,
  ...USER_ACTIONS,
  ...MEMBERSHIP_ACTIONS,
  ...DIRECTORY_SYNC_ACTIONS,
  ...SSO_AND_AUDIT_ACTIONS,
  ...ESCAPE_HATCH_ACTIONS,
];
