import {
  CONFIRM_DELETE_FIELD,
  PAGINATION_FIELDS,
  readOptionalString,
  readPagination,
  readPathParam,
  requireConfirm,
  stringField,
} from "../input";
import type { WorkosActionSpec } from "../types";

export const DIRECTORY_SYNC_ACTIONS: readonly WorkosActionSpec[] = [
  {
    id: "list_directories",
    title: "List directories",
    description: "List Directory Sync directories.",
    riskLevel: "read",
    fields: [
      stringField("organization_id", "Organization ID", {
        placeholder: "org_...",
      }),
      stringField("search", "Search", {
        description: "Filter directories by name.",
      }),
      ...PAGINATION_FIELDS,
    ],
    prepare(input) {
      return {
        method: "GET",
        path: "/directories",
        query: {
          organization_id: readOptionalString(input, "organization_id"),
          search: readOptionalString(input, "search"),
          ...readPagination(input),
        },
      };
    },
  },
  {
    id: "get_directory",
    title: "Get directory",
    description: "Fetch a Directory Sync directory by ID.",
    riskLevel: "read",
    fields: [
      stringField("id", "Directory ID", {
        required: true,
        placeholder: "directory_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "GET",
        path: `/directories/${id}`,
      };
    },
  },
  {
    id: "delete_directory",
    title: "Delete directory",
    description: "Permanently delete a Directory Sync directory.",
    riskLevel: "write",
    fields: [
      stringField("id", "Directory ID", {
        required: true,
        placeholder: "directory_...",
      }),
      CONFIRM_DELETE_FIELD,
    ],
    prepare(input) {
      requireConfirm(input, "delete a directory");
      const id = readPathParam(input, "id");
      return {
        method: "DELETE",
        path: `/directories/${id}`,
      };
    },
  },
  {
    id: "list_directory_users",
    title: "List directory users",
    description: "List users synced into a specific directory.",
    riskLevel: "read",
    fields: [
      stringField("directory_id", "Directory ID", {
        required: true,
        placeholder: "directory_...",
      }),
      stringField("group", "Directory group ID", {
        placeholder: "directory_group_...",
      }),
      stringField("idp_id", "Identity provider user ID"),
      stringField("email", "Email"),
      ...PAGINATION_FIELDS,
    ],
    prepare(input) {
      const directoryId = readPathParam(input, "directory_id");
      return {
        method: "GET",
        path: `/directories/${directoryId}/users`,
        query: {
          group: readOptionalString(input, "group"),
          idp_id: readOptionalString(input, "idp_id"),
          email: readOptionalString(input, "email"),
          ...readPagination(input),
        },
      };
    },
  },
  {
    id: "get_directory_user",
    title: "Get directory user",
    description: "Fetch a single user from a directory.",
    riskLevel: "read",
    fields: [
      stringField("directory_id", "Directory ID", {
        required: true,
        placeholder: "directory_...",
      }),
      stringField("user_id", "Directory user ID", {
        required: true,
        placeholder: "directory_user_...",
      }),
    ],
    prepare(input) {
      const directoryId = readPathParam(input, "directory_id");
      const userId = readPathParam(input, "user_id");
      return {
        method: "GET",
        path: `/directories/${directoryId}/users/${userId}`,
      };
    },
  },
  {
    id: "list_directory_groups",
    title: "List directory groups",
    description: "List groups synced into a specific directory.",
    riskLevel: "read",
    fields: [
      stringField("directory_id", "Directory ID", {
        required: true,
        placeholder: "directory_...",
      }),
      stringField("user", "Directory user ID", {
        placeholder: "directory_user_...",
      }),
      ...PAGINATION_FIELDS,
    ],
    prepare(input) {
      const directoryId = readPathParam(input, "directory_id");
      return {
        method: "GET",
        path: `/directories/${directoryId}/groups`,
        query: {
          user: readOptionalString(input, "user"),
          ...readPagination(input),
        },
      };
    },
  },
  {
    id: "get_directory_group",
    title: "Get directory group",
    description: "Fetch a single group from a directory.",
    riskLevel: "read",
    fields: [
      stringField("directory_id", "Directory ID", {
        required: true,
        placeholder: "directory_...",
      }),
      stringField("group_id", "Directory group ID", {
        required: true,
        placeholder: "directory_group_...",
      }),
    ],
    prepare(input) {
      const directoryId = readPathParam(input, "directory_id");
      const groupId = readPathParam(input, "group_id");
      return {
        method: "GET",
        path: `/directories/${directoryId}/groups/${groupId}`,
      };
    },
  },
];
