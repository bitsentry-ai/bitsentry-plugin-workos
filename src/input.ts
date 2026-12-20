import type { DesktopPluginFieldDefinition } from "@bitsentry/plugin-sdk";
import { isPlainRecord } from "@bitsentry/plugin-sdk/parsers";
import {
  pluginField,
  type PluginFieldOptions,
} from "@bitsentry/plugin-sdk/runtime";

type Input = Record<string, unknown>;

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

type HttpMethod = (typeof HTTP_METHODS)[number];

export interface PreparedRequest {
  method: HttpMethod;
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
  idempotencyKey?: string;
}

export interface WorkosActionSpec {
  id: string;
  title: string;
  description: string;
  riskLevel: "read" | "write";
  fields: DesktopPluginFieldDefinition[];
  prepare: (input: Input) => PreparedRequest;
}

interface Param {
  field: DesktopPluginFieldDefinition;
  read: (input: Input) => unknown;
  at?: "path" | "header";
}

type ParamOptions = Omit<PluginFieldOptions, "type" | "enumValues"> & {
  enumValues?: readonly string[];
};

const METADATA_CREATE_HINT = "Optional JSON object of string key/value pairs.";
const METADATA_UPDATE_HINT =
  "Optional JSON object of string values (use null to remove a key).";
const ORDER_VALUES = ["asc", "desc"] as const;
const DOMAIN_DATA_STATES = ["verified", "pending"] as const;
const FORBIDDEN_PASSWORD_FIELDS = [
  "password",
  "password_hash",
  "password_hash_type",
] as const;

export function isQueryPrimitive(
  value: unknown,
): value is string | number | boolean {
  return (
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

export function isJsonSerializable(value: unknown): boolean {
  if (value === null || isQueryPrimitive(value)) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every((item) => isJsonSerializable(item));
  }
  return (
    isPlainRecord(value) &&
    Object.values(value).every((item) => isJsonSerializable(item))
  );
}

export function readString(input: Input, key: string, required: true): string;
export function readString(
  input: Input,
  key: string,
  required?: boolean,
): string | undefined;
export function readString(
  input: Input,
  key: string,
  required = false,
): string | undefined {
  const value = input[key];
  if (value === undefined && !required) {
    return undefined;
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${key} must be a non-empty string`);
  }
  return value.trim();
}

export function readEnum<T extends string>(
  input: Input,
  key: string,
  allowed: readonly T[],
  required: true,
): T;
export function readEnum<T extends string>(
  input: Input,
  key: string,
  allowed: readonly T[],
  required?: boolean,
): T | undefined;
export function readEnum<T extends string>(
  input: Input,
  key: string,
  allowed: readonly T[],
  required = false,
): T | undefined {
  const value = input[key];
  if (value === undefined && !required) {
    return undefined;
  }
  const matched = allowed.find((item) => item === value);
  if (matched === undefined) {
    throw new Error(`${key} must be one of: ${allowed.join(", ")}`);
  }
  return matched;
}

export function readStringArray(
  input: Input,
  key: string,
  options: { required?: boolean; allowed?: readonly string[] } = {},
): string[] | undefined {
  const value = input[key];
  const required = options.required === true;
  if (value === undefined && !required) {
    return undefined;
  }
  if (value !== undefined && !Array.isArray(value)) {
    throw new Error(`${key} must be an array of non-empty strings`);
  }
  const items = Array.from(value ?? [], (item: unknown) => {
    if (typeof item !== "string" || item.trim().length === 0) {
      throw new Error(`${key} must contain only non-empty strings`);
    }
    return item.trim();
  });
  if (required && items.length === 0) {
    throw new Error(`${key} must be a non-empty array of strings`);
  }
  const { allowed } = options;
  if (allowed !== undefined && items.some((item) => !allowed.includes(item))) {
    throw new Error(`${key} entries must be one of: ${allowed.join(", ")}`);
  }
  return items;
}

function readPathParam(input: Input, key: string): string {
  const value = readString(input, key, true);
  if (value === "." || value === "..") {
    throw new Error(`${key} must not be "." or ".."`);
  }
  return encodeURIComponent(value);
}

export function requireConfirm(input: Input, actionLabel: string): void {
  if (input.confirm !== true) {
    throw new Error(`confirm must be true to ${actionLabel}`);
  }
}

/** Refuses plaintext or hashed passwords so they never travel through runbook inputs. */
export function assertNoPasswordFields(input: Input): void {
  for (const key of FORBIDDEN_PASSWORD_FIELDS) {
    if (input[key] !== undefined) {
      throw new Error(
        `${key} is not supported; never pass passwords through runbooks`,
      );
    }
  }
}

export function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    throw new Error("path has invalid percent-encoding");
  }
}

const WHITESPACE_OR_CONTROL_PATTERN = /[\s\p{Cc}]/u;

export function readApiPath(input: Input): string {
  const raw = input.path;
  if (typeof raw !== "string" || raw.length === 0) {
    throw new Error('path must be a non-empty string starting with "/"');
  }
  if (!raw.startsWith("/")) {
    throw new Error('path must start with a single "/"');
  }
  if (raw.includes("//") || raw.includes("://") || raw.includes("\\")) {
    throw new Error('path must be a relative path without "//" or a scheme');
  }
  if (raw.includes("?") || raw.includes("#")) {
    throw new Error(
      'path must not contain "?" or "#"; pass query parameters in the query field',
    );
  }
  if (WHITESPACE_OR_CONTROL_PATTERN.test(raw)) {
    throw new Error("path must not contain whitespace or control characters");
  }
  const decoded = decodePath(raw);
  if (decoded.includes("//") || decoded.includes("\\")) {
    throw new Error('path must not contain "//" or "\\" once decoded');
  }
  if (
    decoded.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error('path must not contain "." or ".." segments');
  }
  return raw;
}

export function readQueryJson(
  input: Input,
): Record<string, unknown> | undefined {
  const raw = input.query;
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainRecord(raw)) {
    throw new Error("query must be a JSON object");
  }
  for (const [key, value] of Object.entries(raw)) {
    const valid =
      value === undefined ||
      isQueryPrimitive(value) ||
      (Array.isArray(value) && value.every((item) => isQueryPrimitive(item)));
    if (!valid) {
      throw new Error(
        `query.${key} must be a string, number, boolean, or array of those`,
      );
    }
  }
  return raw;
}

function param(
  key: string,
  label: string,
  type: PluginFieldOptions["type"],
  read: Param["read"],
  options: ParamOptions & { at?: Param["at"] } = {},
): Param {
  const { at, enumValues, ...fieldOptions } = options;
  const field = pluginField(key, label, {
    ...fieldOptions,
    type,
    ...(enumValues === undefined ? {} : { enumValues: [...enumValues] }),
  });
  return { field, read, at };
}

export function str(
  key: string,
  label: string,
  options: ParamOptions & { at?: Param["at"] } = {},
): Param {
  const { enumValues, required } = options;
  const readValue = (input: Input) => readString(input, key, required);
  const readChoice = (input: Input) =>
    readEnum(input, key, enumValues ?? [], required);
  const read = enumValues === undefined ? readValue : readChoice;
  return param(key, label, "string", read, options);
}

export function id(key: string, label: string, placeholder?: string): Param {
  return str(key, label, { required: true, at: "path", placeholder });
}

export function bool(key: string, label: string): Param {
  return param(key, label, "boolean", (input) => {
    const value = input[key];
    if (value !== undefined && typeof value !== "boolean") {
      throw new Error(`${key} must be a boolean`);
    }
    return value;
  });
}

export function int(
  key: string,
  label: string,
  max: number,
  description: string,
): Param {
  return param(
    key,
    label,
    "number",
    (input) => {
      const value = input[key];
      const valid =
        value === undefined ||
        (typeof value === "number" &&
          Number.isSafeInteger(value) &&
          value >= 1 &&
          value <= max);
      if (!valid) {
        throw new Error(
          `${key} must be an integer between 1 and ${String(max)}`,
        );
      }
      return value;
    },
    { description },
  );
}

export function strs(
  key: string,
  label: string,
  options: ParamOptions & { allowed?: readonly string[] } = {},
): Param {
  const { allowed, ...fieldOptions } = options;
  return param(
    key,
    label,
    "string_array",
    (input) =>
      readStringArray(input, key, { required: options.required, allowed }),
    fieldOptions,
  );
}

export function jsonObject(
  key: string,
  label: string,
  options: ParamOptions = {},
): Param {
  return param(
    key,
    label,
    "json",
    (input) => {
      const value = input[key];
      if (value === undefined && options.required !== true) {
        return undefined;
      }
      if (!isPlainRecord(value) || !isJsonSerializable(value)) {
        throw new Error(`${key} must be a JSON object`);
      }
      return value;
    },
    options,
  );
}

export function metadata(allowNullValues: boolean): Param {
  const hint = allowNullValues ? METADATA_UPDATE_HINT : METADATA_CREATE_HINT;
  return param(
    "metadata",
    "Metadata",
    "json",
    (input) => {
      const value = input.metadata;
      if (value === undefined) {
        return undefined;
      }
      if (!isPlainRecord(value)) {
        throw new Error("metadata must be a JSON object of string values");
      }
      const allowedType = allowNullValues ? "string or null" : "string";
      for (const [entryKey, entryValue] of Object.entries(value)) {
        if (
          typeof entryValue !== "string" &&
          !(allowNullValues && entryValue === null)
        ) {
          throw new Error(`metadata.${entryKey} must be a ${allowedType}`);
        }
      }
      return { ...value };
    },
    { description: hint },
  );
}

export const DOMAIN_DATA: Param = param(
  "domain_data",
  "Domain data",
  "json",
  (input) => {
    const value = input.domain_data;
    if (value === undefined) {
      return undefined;
    }
    if (!Array.isArray(value)) {
      throw new Error(
        "domain_data must be an array of { domain, state } objects",
      );
    }
    return Array.from(value, (entry: unknown) => {
      if (!isPlainRecord(entry)) {
        throw new Error(
          "domain_data entries must be objects with domain and state",
        );
      }
      return {
        domain: readString(entry, "domain", true),
        state: readEnum(entry, "state", DOMAIN_DATA_STATES, true),
      };
    });
  },
  {
    description:
      'Optional array of objects with domain and state ("verified" or "pending").',
  },
);

export const IDEMPOTENCY_KEY: Param = str(
  "idempotency_key",
  "Idempotency key",
  {
    at: "header",
    description:
      "Optional unique string sent in the Idempotency-Key header to prevent duplicate writes on retry.",
  },
);

const CONFIRM_DELETE_FIELD = pluginField("confirm", "Confirm deletion", {
  type: "boolean",
  required: true,
  description: "Must be true to permanently delete this resource.",
});

export const PAGINATION: readonly Param[] = [
  int("limit", "Limit", 100, "Maximum number of records to return (1 to 100)."),
  str("before", "Before cursor", {
    description: "Object ID defining the previous page boundary.",
  }),
  str("after", "After cursor", {
    description: "Object ID defining the next page boundary.",
  }),
  str("order", "Order", {
    description: "Sort order by creation time.",
    enumValues: ORDER_VALUES,
  }),
];

export interface ActionDef {
  id: string;
  title: string;
  description: string;
  route: `${HttpMethod} /${string}`;
  params?: readonly Param[];
  confirm?: string;
  noPasswords?: true;
  requireAny?: string;
  noBody?: true;
  check?: (input: Input) => void;
}

function prepareRequest(
  def: ActionDef,
  method: HttpMethod,
  template: string,
  input: Input,
): PreparedRequest {
  const params = def.params ?? [];
  if (def.confirm !== undefined) {
    requireConfirm(input, def.confirm);
  }
  if (def.noPasswords === true) {
    assertNoPasswordFields(input);
  }
  const path = template.replaceAll(/\{(\w+)\}/g, (_match, key: string) =>
    readPathParam(input, key),
  );
  def.check?.(input);
  const values: Record<string, unknown> = {};
  let idempotencyKey: string | undefined;
  for (const { field, read, at } of params) {
    if (at === "header") {
      idempotencyKey = readString(input, field.key);
    } else if (at === undefined) {
      const value = read(input);
      if (value !== undefined) {
        values[field.key] = value;
      }
    }
  }
  if (def.requireAny !== undefined && Object.keys(values).length === 0) {
    throw new Error(def.requireAny);
  }
  const request: PreparedRequest = { method, path };
  if (method === "GET") {
    request.query = values;
  } else if (method !== "DELETE" && def.noBody !== true) {
    request.body = values;
  }
  if (idempotencyKey !== undefined) {
    request.idempotencyKey = idempotencyKey;
  }
  return request;
}

/** Turns a declarative action definition into a WorkOS action spec. */
export function defineAction(def: ActionDef): WorkosActionSpec {
  const method = HTTP_METHODS.find((m) => def.route.startsWith(`${m} /`));
  if (method === undefined) {
    throw new Error(`${def.id} has an invalid route`);
  }
  const template = def.route.slice(method.length + 1);
  const fields = (def.params ?? []).map((entry) => entry.field);
  if (def.confirm !== undefined) {
    fields.push(CONFIRM_DELETE_FIELD);
  }
  return {
    id: def.id,
    title: def.title,
    description: def.description,
    riskLevel: method === "GET" ? "read" : "write",
    fields,
    prepare: (input) => prepareRequest(def, method, template, input),
  };
}
