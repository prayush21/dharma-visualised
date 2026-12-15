/**
 * The one place the pipeline talks to Claude. Everything else depends on the
 * small `Drafter` interface, so tests run offline with a scripted fake.
 *
 * Credentials: the SDK reads ANTHROPIC_API_KEY, or a profile from
 * `ant auth login`. Nothing is ever written to disk or committed.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod/v4";

export const DEFAULT_MODEL = "claude-opus-5-5";

export interface DraftRequest<T> {
  /** Short label for logs, e.g. "moments:karna". */
  label: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
}

export interface DraftUsage {
  label: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface Drafter {
  complete<T>(req: DraftRequest<T>): Promise<T>;
  usage: DraftUsage[];
}

export class DraftRefusedError extends Error {}

export interface ClaudeDrafterOptions {
  model?: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  maxTokens?: number;
  client?: Anthropic;
}

/**
 * Claude with structured output. Streams (prompts carry long passages and
 * replies can be long), then validates the JSON against the zod schema.
 * Server-side refusal fallbacks are on: if the model declines a request, the
 * API retries it on a fallback model inside the same call.
 */
export class ClaudeDrafter implements Drafter {
  usage: DraftUsage[] = [];
  private client: Anthropic;
  private model: string;
  private effort: NonNullable<ClaudeDrafterOptions["effort"]>;
  private maxTokens: number;

  constructor(opts: ClaudeDrafterOptions = {}) {
    this.client = opts.client ?? new Anthropic();
    this.model = opts.model ?? DEFAULT_MODEL;
    this.effort = opts.effort ?? "high";
    this.maxTokens = opts.maxTokens ?? 64000;
  }

  async complete<T>(req: DraftRequest<T>): Promise<T> {
    const stream = this.client.beta.messages.stream({
      model: this.model,
      max_tokens: this.maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: this.effort, format: zodOutputFormat(req.schema) },
      system: req.system,
      messages: [{ role: "user", content: req.user }],
    });
    const msg = await stream.finalMessage();
    this.usage.push({
      label: req.label,
      model: msg.model,
      inputTokens: msg.usage.input_tokens,
      outputTokens: msg.usage.output_tokens,
    });
    if (msg.stop_reason === "refusal") throw new DraftRefusedError(`${req.label}: the model declined this request`);
    if (msg.stop_reason === "max_tokens") throw new Error(`${req.label}: reply hit max_tokens (${this.maxTokens}); draft fewer items per run`);
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`${req.label}: reply was not valid JSON`);
    }
    const parsed = req.schema.safeParse(json);
    if (!parsed.success) throw new Error(`${req.label}: reply did not match the schema: ${parsed.error.message}`);
    return parsed.data;
  }
}

/** A scripted drafter for tests and --dry-run: returns queued replies in order and records prompts. */
export class ScriptedDrafter implements Drafter {
  usage: DraftUsage[] = [];
  prompts: { label: string; system: string; user: string }[] = [];
  constructor(private replies: unknown[]) {}
  async complete<T>(req: DraftRequest<T>): Promise<T> {
    this.prompts.push({ label: req.label, system: req.system, user: req.user });
    if (!this.replies.length) throw new Error(`no scripted reply left for ${req.label}`);
    return req.schema.parse(this.replies.shift());
  }
}
