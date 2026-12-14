import type {
  DesktopPluginCodeActionContext,
  DesktopPluginFieldDefinition,
} from "@bitsentry/plugin-sdk";

export type WorkosOperationContext = {
  signal?: AbortSignal;
  deadlineAt?: number;
};

export type WorkosActionContext = DesktopPluginCodeActionContext & {
  operation?: WorkosOperationContext;
};

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type QueryPrimitive = string | number | boolean;

type QueryValue = QueryPrimitive | readonly QueryPrimitive[];

export type QueryParams = Record<string, QueryValue | undefined>;

export interface PreparedRequest {
  method: HttpMethod;
  path: string;
  query?: QueryParams;
  body?: unknown;
  idempotencyKey?: string;
}

export interface WorkosActionSpec {
  id: string;
  title: string;
  description: string;
  riskLevel: "read" | "write";
  fields: DesktopPluginFieldDefinition[];
  prepare: (input: Record<string, unknown>) => PreparedRequest;
}
