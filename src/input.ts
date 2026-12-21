import type {
  DesktopCodePluginAction,
  DesktopPluginFieldDefinition,
} from "@bitsentry/plugin-sdk";
import {
  isPlainRecord,
  readOptionalString,
} from "@bitsentry/plugin-sdk/parsers";
import {
  RESERVED_OBJECT_KEYS,
  pluginField,
  type PluginFieldOptions,
} from "@bitsentry/plugin-sdk/runtime";

type Input = Record<string, unknown>;

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

type HttpMethod = (typeof HTTP_METHODS)[number];

interface PreparedRequest {
  method: HttpMethod;
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
  idempotencyKey?: string;
}

export type WorkosActionSpec = Omit<DesktopCodePluginAction, "execute"> & {
  prepare: (input: Input) => PreparedRequest;
};

interface Param {
  field: DesktopPluginFieldDefinition;
  max?: number;
  allowed?: readonly string[];
  parse?: (raw: unknown) => unknown;
}

type FieldOpts = Omit<PluginFieldOptions, "type" | "enumValues"> & {
  label?: string;
  enumValues?: readonly string[];
};

type ParamArg = string | FieldOpts;

const MAX_JSON_DEPTH = 32;
const ORDER_VALUES = ["asc", "desc"] as const;
const DOMAIN_DATA_STATES = ["verified", "pending"] as const;
const FORBIDDEN_PASSWORD_FIELDS = [
  "password",
  "password_hash",
  "password_hash_type",
] as const;

function humanize(key: string): string {
  const text = key
    .replaceAll("_", " ")
    .replace(/\bid(s?)\b/g, "ID$1")
    .replace(/\burl\b/g, "URL");
  return `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`;
}

export function isQueryPrimitive(
  value: unknown,
): value is string | number | boolean {
  return (
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function isJsonCollection(
  value: object,
  seen: Set<object>,
  validated: Map<object, number>,
  depth: number,
): boolean {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (!isJsonSerializable(item, seen, validated, depth + 1)) {
        return false;
      }
    }
    return true;
  }
  return (
    isPlainRecord(value) &&
    Object.entries(value).every(
      ([key, entry]) =>
        !RESERVED_OBJECT_KEYS.has(key) &&
        isJsonSerializable(entry, seen, validated, depth + 1),
    )
  );
}

export function isJsonSerializable(
  value: unknown,
  seen = new Set<object>(),
  validated = new Map<object, number>(),
  depth = 0,
): boolean {
  if (depth > MAX_JSON_DEPTH) {
    return false;
  }
  if (value === null || isQueryPrimitive(value)) {
    return true;
  }
  if (typeof value !== "object" || seen.has(value)) {
    return false;
  }
  const knownDepth = validated.get(value);
  if (knownDepth !== undefined && knownDepth >= depth) {
    return true;
  }
  seen.add(value);
  try {
    const ok = isJsonCollection(value, seen, validated, depth);
    if (ok) {
      validated.set(value, depth);
    }
    return ok;
  } finally {
    seen.delete(value);
  }
}

function requireText(input: Input, key: string): string {
  const text = readOptionalString(input[key]);
  if (text === undefined) {
    throw new Error(`${key} must be a non-empty string`);
  }
  return text;
}

export function readString(input: Input, key: string): string | undefined {
  return input[key] === undefined ? undefined : requireText(input, key);
}

export function requireEnum<T extends string>(
  input: Input,
  key: string,
  allowed: readonly T[],
): T {
  const matched = allowed.find((item) => item === input[key]);
  if (matched === undefined) {
    throw new Error(`${key} must be one of: ${allowed.join(", ")}`);
  }
  return matched;
}

export function readStringArray(
  input: Input,
  key: string,
  required = false,
  allowed?: readonly string[],
): string[] | undefined {
  const value = input[key];
  if (value === undefined && !required) {
    return undefined;
  }
  if (value !== undefined && !Array.isArray(value)) {
    throw new Error(`${key} must be an array of non-empty strings`);
  }
  const items = Array.from(value ?? [], (item: unknown) => {
    const text = readOptionalString(item);
    if (text === undefined) {
      throw new Error(`${key} must contain only non-empty strings`);
    }
    return text;
  });
  if (required && items.length === 0) {
    throw new Error(`${key} must be a non-empty array of strings`);
  }
  if (allowed !== undefined && items.some((item) => !allowed.includes(item))) {
    throw new Error(`${key} entries must be one of: ${allowed.join(", ")}`);
  }
  return items;
}

function readPathParam(input: Input, key: string): string {
  const value = requireText(input, key);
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

function readParam(param: Param, input: Input): unknown {
  const { field, max = Number.MAX_SAFE_INTEGER, allowed, parse } = param;
  const { key, type, required, enumValues } = field;
  if (type === "string_array") {
    return readStringArray(input, key, required, allowed);
  }
  const raw = input[key];
  if (raw === undefined && !required) {
    return undefined;
  }
  if (type === "string") {
    if (enumValues !== undefined) {
      return requireEnum(input, key, enumValues);
    }
    return requireText(input, key);
  }
  if (type === "boolean") {
    if (typeof raw !== "boolean") {
      throw new Error(`${key} must be a boolean`);
    }
    return raw;
  }
  if (type === "number") {
    if (
      typeof raw !== "number" ||
      !Number.isSafeInteger(raw) ||
      raw < 1 ||
      raw > max
    ) {
      throw new Error(`${key} must be an integer between 1 and ${String(max)}`);
    }
    return raw;
  }
  if (parse !== undefined) {
    return parse(raw);
  }
  if (!isPlainRecord(raw) || !isJsonSerializable(raw)) {
    throw new Error(`${key} must be a JSON object`);
  }
  return raw;
}

function makeField(
  key: string,
  type: PluginFieldOptions["type"],
  arg: ParamArg = {},
): DesktopPluginFieldDefinition {
  const opts: FieldOpts = typeof arg === "string" ? { description: arg } : arg;
  const { label, enumValues, ...rest } = opts;
  return pluginField(key, label ?? humanize(key), {
    ...rest,
    type,
    ...(enumValues === undefined ? {} : { enumValues: [...enumValues] }),
  });
}

export function str(key: string, arg: ParamArg = {}): Param {
  return { field: makeField(key, "string", arg) };
}

export function req(key: string, placeholder?: string, label?: string): Param {
  return str(key, { required: true, placeholder, label });
}

export function bool(key: string): Param {
  return { field: makeField(key, "boolean") };
}

export function int(key: string, max: number, description: string): Param {
  return { field: makeField(key, "number", description), max };
}

export function strs(
  key: string,
  arg: ParamArg = {},
  allowed?: readonly string[],
): Param {
  return { field: makeField(key, "string_array", arg), allowed };
}

export function jsonObject(key: string, arg: ParamArg = {}): Param {
  return { field: makeField(key, "json", arg) };
}

function makeMetadata(allowNull: boolean): Param {
  const createHint = "Optional JSON object of string key/value pairs.";
  const updateHint =
    "Optional JSON object of string values (use null to remove a key).";
  const allowedType = allowNull ? "string or null" : "string";
  return {
    field: makeField("metadata", "json", allowNull ? updateHint : createHint),
    parse(raw) {
      if (!isPlainRecord(raw)) {
        throw new Error("metadata must be a JSON object of string values");
      }
      for (const [entryKey, entryValue] of Object.entries(raw)) {
        if (RESERVED_OBJECT_KEYS.has(entryKey)) {
          throw new Error(`metadata.${entryKey} is not allowed`);
        }
        if (
          typeof entryValue !== "string" &&
          !(allowNull && entryValue === null)
        ) {
          throw new Error(`metadata.${entryKey} must be a ${allowedType}`);
        }
      }
      return { ...raw };
    },
  };
}

export const METADATA_CREATE = makeMetadata(false);
export const METADATA_UPDATE = makeMetadata(true);

export const DOMAIN_DATA: Param = {
  field: makeField(
    "domain_data",
    "json",
    'Optional array of objects with domain and state ("verified" or "pending").',
  ),
  parse(raw) {
    if (!Array.isArray(raw)) {
      throw new Error(
        "domain_data must be an array of { domain, state } objects",
      );
    }
    return Array.from(raw, (entry: unknown) => {
      if (!isPlainRecord(entry)) {
        throw new Error(
          "domain_data entries must be objects with domain and state",
        );
      }
      return {
        domain: requireText(entry, "domain"),
        state: requireEnum(entry, "state", DOMAIN_DATA_STATES),
      };
    });
  },
};

export const IDEMPOTENCY_KEY: Param = str(
  "idempotency_key",
  "Optional unique string sent in the Idempotency-Key header to prevent duplicate writes on retry.",
);

const CONFIRM_DELETE_FIELD = pluginField("confirm", "Confirm deletion", {
  type: "boolean",
  required: true,
  description: "Must be true to permanently delete this resource.",
});

export const PAGINATION: readonly Param[] = [
  int("limit", 100, "Maximum number of records to return (1 to 100)."),
  str("before", {
    label: "Before cursor",
    description: "Object ID defining the previous page boundary.",
  }),
  str("after", {
    label: "After cursor",
    description: "Object ID defining the next page boundary.",
  }),
  str("order", {
    description: "Sort order by creation time.",
    enumValues: ORDER_VALUES,
  }),
];

interface ActionOptions {
  title?: string;
  confirm?: string;
  noPasswords?: true;
  requireAny?: string;
  noBody?: true;
  check?: (input: Input) => void;
}

/** Turns a declarative action definition into a WorkOS action spec. */
export function action(
  actionId: string,
  route: `${HttpMethod} /${string}`,
  description: string,
  rawParams: readonly (Param | string)[],
  options: ActionOptions = {},
): WorkosActionSpec {
  const method = HTTP_METHODS.find((m) => route.startsWith(`${m} /`));
  if (method === undefined) {
    throw new Error(`${actionId} has an invalid route`);
  }
  if (method === "DELETE" && options.confirm === undefined) {
    throw new Error(`${actionId} must require confirm for DELETE`);
  }
  const params = rawParams.map((entry) =>
    typeof entry === "string" ? str(entry) : entry,
  );
  const template = route.slice(method.length + 1);
  const pathKeys = new Set<string>();
  for (const [, key] of template.matchAll(/\{(\w+)\}/g)) {
    const declared = params.find((entry) => entry.field.key === key);
    if (declared?.field.type !== "string" || !declared.field.required) {
      throw new Error(`${actionId} route misses required path param ${key}`);
    }
    pathKeys.add(key);
  }
  const fields: DesktopPluginFieldDefinition[] = [];
  const valueParams: Param[] = [];
  let hasIdempotency = false;
  for (const entry of params) {
    fields.push(entry.field);
    if (entry.field.key === "idempotency_key") {
      hasIdempotency = true;
    } else if (!pathKeys.has(entry.field.key)) {
      valueParams.push(entry);
    }
  }
  if (options.confirm !== undefined) {
    fields.push(CONFIRM_DELETE_FIELD);
  }
  return {
    id: actionId,
    title: options.title ?? humanize(actionId),
    description,
    riskLevel: method === "GET" ? "read" : "write",
    fields,
    prepare(input) {
      if (options.confirm !== undefined) {
        requireConfirm(input, options.confirm);
      }
      if (options.noPasswords === true) {
        assertNoPasswordFields(input);
      }
      const path = template.replaceAll(/\{(\w+)\}/g, (_match, key: string) =>
        readPathParam(input, key),
      );
      options.check?.(input);
      const values: Record<string, unknown> = {};
      for (const param of valueParams) {
        const value = readParam(param, input);
        if (value !== undefined) {
          values[param.field.key] = value;
        }
      }
      if (
        options.requireAny !== undefined &&
        Object.keys(values).length === 0
      ) {
        throw new Error(options.requireAny);
      }
      const request: PreparedRequest = { method, path };
      if (method === "GET") {
        if (valueParams.length > 0) {
          request.query = values;
        }
      } else if (method !== "DELETE" && options.noBody !== true) {
        request.body = values;
      }
      if (hasIdempotency) {
        const key = readString(input, "idempotency_key");
        if (key !== undefined) {
          request.idempotencyKey = key;
        }
      }
      return request;
    },
  };
}
