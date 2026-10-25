/**
 * PRIMECODE fork addition: OpenCode-style provider preset layer.
 *
 * This module augments the ZCode Built-in provider config layer with a
 * static, source-shipped catalog of preset provider templates so the
 * Settings > Providers picker always offers known providers with everything
 * pre-setup — wire format, base URL, model list and reasoning maps — and the
 * user only pastes an API token.
 *
 * Design constraints (do not violate):
 * - Template ids use the "prime-" prefix: they can never collide with
 *   cloud-provided template ids, and `ProviderTemplateMap.overlay` lets any
 *   future cloud template with the same id win.
 * - Model rules are exclusively `template-model` rules keyed by our own
 *   template ids: they can only ever apply to providers created from these
 *   presets, so cloud/zhipu providers are untouched.
 * - Preset rules are PREPENDED to the builtin rule list: cloud rules keep
 *   precedence over the preset defaults for any overlapping match.
 */

import {
  ApiKeyAccessConfig,
  ModelConfig,
  ModelConfigRules,
  ProviderApiConfig,
  ProviderConfig,
  ProviderTemplate,
  ProviderTemplateMap,
  type ModelConfigRule,
} from "./index.js";
// Type-only cycle: config-service imports this module's runtime values, this
// module only needs the layer snapshot shape. Erased at compile time.
import type { ProviderConfigLayerSnapshot } from "../config-service.js";
import type { ProviderSource } from "../sources.js";
import type { ProviderTemplateId } from "./ids.js";

/** One preset model row: everything needed to synthesize a complete rule. */
interface PresetModelSpec {
  readonly modelId: string;
  readonly contextWindow: number;
  readonly maxOutputTokens: number;
  readonly supportsImage?: boolean;
  readonly supportsPdf?: boolean;
}

interface PresetProviderSpec {
  readonly templateId: ProviderTemplateId;
  readonly label: string;
  readonly apiType: "openai-chat-completions" | "anthropic-messages";
  readonly baseUrl: string;
  readonly apiKeyManagementUrl?: string;
  /** Builtin icon key from the UI logo asset map; omit when unknown. */
  readonly logoKey?: string;
  readonly models: readonly PresetModelSpec[];
}

const OPENAI_REASONING_MAP = "{'reasoning': {'effort': reasoningLevel}}";
const ANTHROPIC_REASONING_MAP =
  "{'thinking': {'type': reasoningLevel == 'off' ? 'disabled' : 'enabled'}}";
const MAX_OUTPUT_TOKENS_MAP = "{'max_output_tokens': maxOutputTokens}";
const REASONING_VALUES = ["off", "low", "medium", "high"] as const;

const PRESET_PROVIDERS: readonly PresetProviderSpec[] = [
  {
    templateId: "prime-openai",
    label: "OpenAI",
    apiType: "openai-chat-completions",
    baseUrl: "https://api.openai.com/v1",
    apiKeyManagementUrl: "https://platform.openai.com/api-keys",
    logoKey: "openai",
    models: [
      { modelId: "gpt-5.1", contextWindow: 400_000, maxOutputTokens: 128_000, supportsImage: true },
      { modelId: "gpt-5", contextWindow: 400_000, maxOutputTokens: 128_000, supportsImage: true },
      { modelId: "gpt-4.1", contextWindow: 1_047_576, maxOutputTokens: 32_768, supportsImage: true },
      { modelId: "gpt-4o", contextWindow: 128_000, maxOutputTokens: 16_384, supportsImage: true },
      { modelId: "o4-mini", contextWindow: 200_000, maxOutputTokens: 100_000, supportsImage: true },
    ],
  },
  {
    templateId: "prime-anthropic",
    label: "Anthropic",
    apiType: "anthropic-messages",
    baseUrl: "https://api.anthropic.com",
    apiKeyManagementUrl: "https://console.anthropic.com/settings/keys",
    logoKey: "anthropic",
    models: [
      { modelId: "claude-opus-4-5", contextWindow: 200_000, maxOutputTokens: 64_000, supportsImage: true, supportsPdf: true },
      { modelId: "claude-sonnet-4-5", contextWindow: 200_000, maxOutputTokens: 64_000, supportsImage: true, supportsPdf: true },
      { modelId: "claude-haiku-4-5", contextWindow: 200_000, maxOutputTokens: 64_000, supportsImage: true, supportsPdf: true },
    ],
  },
  {
    templateId: "prime-google",
    label: "Google AI",
    apiType: "openai-chat-completions",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiKeyManagementUrl: "https://aistudio.google.com/apikey",
    models: [
      { modelId: "gemini-2.5-pro", contextWindow: 1_048_576, maxOutputTokens: 65_536, supportsImage: true, supportsPdf: true },
      { modelId: "gemini-2.5-flash", contextWindow: 1_048_576, maxOutputTokens: 65_536, supportsImage: true, supportsPdf: true },
    ],
  },
  {
    templateId: "prime-deepseek",
    label: "DeepSeek",
    apiType: "openai-chat-completions",
    baseUrl: "https://api.deepseek.com/v1",
    apiKeyManagementUrl: "https://platform.deepseek.com/api_keys",
    logoKey: "deepseek",
    models: [
      { modelId: "deepseek-chat", contextWindow: 128_000, maxOutputTokens: 8_192 },
      { modelId: "deepseek-reasoner", contextWindow: 128_000, maxOutputTokens: 65_536 },
    ],
  },
  {
    templateId: "prime-groq",
    label: "Groq",
    apiType: "openai-chat-completions",
    baseUrl: "https://api.groq.com/openai/v1",
    apiKeyManagementUrl: "https://console.groq.com/keys",
    models: [
      { modelId: "llama-3.3-70b-versatile", contextWindow: 131_072, maxOutputTokens: 32_768 },
      { modelId: "llama-3.1-8b-instant", contextWindow: 131_072, maxOutputTokens: 131_072 },
      { modelId: "qwen-2.5-32b", contextWindow: 131_072, maxOutputTokens: 32_768 },
    ],
  },
  {
    templateId: "prime-mistral",
    label: "Mistral AI",
    apiType: "openai-chat-completions",
    baseUrl: "https://api.mistral.ai/v1",
    apiKeyManagementUrl: "https://console.mistral.ai/api-keys",
    models: [
      { modelId: "mistral-large-latest", contextWindow: 131_072, maxOutputTokens: 32_768 },
      { modelId: "mistral-small-latest", contextWindow: 131_072, maxOutputTokens: 32_768 },
      { modelId: "codestral-latest", contextWindow: 256_000, maxOutputTokens: 8_192 },
    ],
  },
  {
    templateId: "prime-openrouter",
    label: "OpenRouter",
    apiType: "openai-chat-completions",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKeyManagementUrl: "https://openrouter.ai/keys",
    logoKey: "openrouter",
    models: [
      { modelId: "openai/gpt-4o", contextWindow: 128_000, maxOutputTokens: 16_384, supportsImage: true },
      { modelId: "anthropic/claude-sonnet-4.5", contextWindow: 200_000, maxOutputTokens: 64_000, supportsImage: true },
      { modelId: "google/gemini-2.5-pro", contextWindow: 1_048_576, maxOutputTokens: 65_536, supportsImage: true },
      { modelId: "deepseek/deepseek-chat", contextWindow: 128_000, maxOutputTokens: 8_192 },
    ],
  },
  {
    templateId: "prime-together",
    label: "Together AI",
    apiType: "openai-chat-completions",
    baseUrl: "https://api.together.xyz/v1",
    apiKeyManagementUrl: "https://api.together.xyz/settings/api-keys",
    models: [
      { modelId: "meta-llama/Llama-3.3-70B-Instruct-Turbo", contextWindow: 131_072, maxOutputTokens: 32_768 },
      { modelId: "Qwen/Qwen2.5-72B-Instruct-Turbo", contextWindow: 131_072, maxOutputTokens: 32_768 },
    ],
  },
  {
    templateId: "prime-xai",
    label: "xAI",
    apiType: "openai-chat-completions",
    baseUrl: "https://api.x.ai/v1",
    apiKeyManagementUrl: "https://console.x.ai",
    logoKey: "xai",
    models: [
      { modelId: "grok-4", contextWindow: 256_000, maxOutputTokens: 32_768 },
      { modelId: "grok-3", contextWindow: 131_072, maxOutputTokens: 32_768 },
      { modelId: "grok-3-mini", contextWindow: 131_072, maxOutputTokens: 32_768 },
    ],
  },
  {
    templateId: "prime-ollama",
    label: "Ollama (local)",
    apiType: "openai-chat-completions",
    baseUrl: "http://localhost:11434/v1",
    models: [
      { modelId: "qwen2.5-coder:7b", contextWindow: 32_768, maxOutputTokens: 8_192 },
      { modelId: "deepseek-coder-v2:16b", contextWindow: 128_000, maxOutputTokens: 8_192 },
      { modelId: "llama3.2", contextWindow: 128_000, maxOutputTokens: 8_192 },
    ],
  },
  {
    templateId: "prime-lmstudio",
    label: "LM Studio (local)",
    apiType: "openai-chat-completions",
    baseUrl: "http://localhost:1234/v1",
    models: [{ modelId: "local-model", contextWindow: 32_768, maxOutputTokens: 8_192 }],
  },
];

/** Complete, schema-valid model config for a preset model. */
function presetModelConfig(spec: PresetModelSpec, apiType: PresetProviderSpec["apiType"]): ModelConfig {
  return ModelConfig.fromData({
    enabled: true,
    properties: {
      requiresMfjsToolSchema: false,
      contextWindow: spec.contextWindow,
      inputFormat: {
        supportsText: true,
        supportsImage: spec.supportsImage ?? false,
        supportsVideo: false,
        supportsAudio: false,
        supportsPdf: spec.supportsPdf ?? false,
      },
      outputFormat: { supportsText: true },
      supportsToolCall: true,
      supportsJsonSchemaOutput: false,
      supportsNativeWebSearch: false,
      supportsMidConversationSystem: true,
    },
    optionSpecs: {
      reasoningLevel: {
        values: [...REASONING_VALUES],
        map: apiType === "anthropic-messages" ? ANTHROPIC_REASONING_MAP : OPENAI_REASONING_MAP,
      },
      maxOutputTokens: {
        max: spec.maxOutputTokens,
        map: MAX_OUTPUT_TOKENS_MAP,
      },
    },
  });
}

function presetTemplate(spec: PresetProviderSpec): ProviderTemplate {
  return new ProviderTemplate({
    templateId: spec.templateId,
    templateNameMap: { "en-US": spec.label, "zh-CN": spec.label },
    config: new ProviderConfig({
      group: "standard-personal",
      ...(spec.logoKey ? { logo: { type: "builtin" as const, key: spec.logoKey } } : {}),
      access: new ApiKeyAccessConfig({
        type: "api-key",
        ...(spec.apiKeyManagementUrl ? { apiKeyManagementUrl: spec.apiKeyManagementUrl } : {}),
      }),
      api: new ProviderApiConfig({ type: spec.apiType, baseUrl: spec.baseUrl }),
      builtinModelIds: spec.models.map((model) => model.modelId),
      visibility: "visible",
    }),
  });
}

/**
 * Fork preset templates. Overlay order contract:
 * `PRIMECODE_PRESET_TEMPLATES.overlay(cloud)` keeps cloud templates dominant
 * on the (theoretically impossible) id collision.
 */
export const PRIMECODE_PRESET_TEMPLATES: ProviderTemplateMap = new ProviderTemplateMap(
  PRESET_PROVIDERS.map(
    (spec) => [spec.templateId, presetTemplate(spec)] as const,
  ),
);

/**
 * Fork preset model rules: one complete `template-model` rule per
 * (preset template, model) pair. Keyed by our own template ids, so these
 * rules never affect providers created from other templates.
 */
export const PRIMECODE_PRESET_MODEL_RULES: ModelConfigRules = new ModelConfigRules(
  PRESET_PROVIDERS.flatMap((spec): ModelConfigRule[] =>
    spec.models.map((model) => ({
      type: "template-model",
      templateId: spec.templateId,
      modelId: model.modelId,
      config: presetModelConfig(model, spec.apiType),
    })),
  ),
);

/**
 * Wrap a ZCode Built-in provider config source so every reader of the layer
 * (settings view, template creation, baselines) sees the fork presets merged
 * in. Cloud content keeps precedence over preset defaults.
 */
export function augmentSourceWithPrimecodePresets(
  inner: ProviderSource<ProviderConfigLayerSnapshot>,
): ProviderSource<ProviderConfigLayerSnapshot> {
  return {
    async read(): Promise<ProviderConfigLayerSnapshot> {
      const snapshot = await inner.read();
      return {
        ...snapshot,
        providerTemplates: PRIMECODE_PRESET_TEMPLATES.overlay(
          snapshot.providerTemplates ?? ProviderTemplateMap.empty(),
        ),
        models: new ModelConfigRules([...PRIMECODE_PRESET_MODEL_RULES.rules(), ...snapshot.models.rules()]),
      };
    },
    onDidChange(listener: (reason: string) => void): () => void {
      return inner.onDidChange(listener);
    },
  };
}
