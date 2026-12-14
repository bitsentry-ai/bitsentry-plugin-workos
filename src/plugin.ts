import type {
  DesktopCodePlugin,
  DesktopCodePluginAction,
} from "@bitsentry/plugin-sdk";

import { ALL_ACTION_SPECS } from "./actions/index";
import { executeWorkosRequest } from "./client";
import type { WorkosActionContext } from "./types";

const ACTIONS: DesktopCodePluginAction[] = ALL_ACTION_SPECS.map((spec) => ({
  id: spec.id,
  title: spec.title,
  description: spec.description,
  riskLevel: spec.riskLevel,
  fields: spec.fields,
  execute: (context: WorkosActionContext) =>
    executeWorkosRequest(context, spec),
}));

/** BitSentry Desktop code plugin for the WorkOS management API. */
const plugin: DesktopCodePlugin = {
  type: "data_source",
  id: "workos",
  name: "WorkOS",
  version: "0.1.0",
  description:
    "Manage WorkOS organizations, users, memberships, invitations, SSO, Directory Sync, Audit Logs, and Admin Portal links.",
  auth: {
    fields: [
      {
        key: "apiKey",
        label: "WorkOS API key",
        placeholder: "sk_...",
        type: "string",
        required: true,
        secret: true,
      },
    ],
  },
  actions: ACTIONS,
};

export { plugin };
export default plugin;
