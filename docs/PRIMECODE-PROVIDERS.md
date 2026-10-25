# PRIMECODE Provider Guide (OpenCode-style quick start)

This fork of ZCode keeps the full upstream provider engine
(`packages/provider`, `packages/provider-node`). The model is the same one
OpenCode popularized: **you only supply an API token and (optionally) a base
URL — everything else is pre-setup.**

The provider schema lives in
`packages/provider/src/config/provider-data-schema.ts`.

## The three pre-setup layers

1. **Templates** — bundled provider definitions (`providerTemplateDataSchema`)
   ship with known providers pre-filled: display name, logo, group
   (`standard-personal`, `zai-family`, ...), built-in model IDs and ordering.
2. **API wire format** — one of three pre-configured protocols per provider
   (`providerApiTypeDataSchema`):
   - `anthropic-messages`
   - `openai-chat-completions`
   - `openai-responses`
   Endpoint paths, headers and body shapes are handled by the engine — you
   never write them by hand.
3. **Access** — the only thing you provide:
   - `type: "api-key"` with your `apiKey` (or `"zhipu-account"` for Z.AI login)
   - optional `baseUrl` override for self-hosted/proxy endpoints
   - optional custom `headers`

## Adding a custom OpenAI-compatible provider

A personal provider entry follows `providerConfigDataSchema`:

```json
{
  "access": { "type": "api-key", "apiKey": "sk-..." },
  "api": {
    "type": "openai-chat-completions",
    "baseUrl": "https://api.openai.com/v1"
  },
  "personalModelIds": ["gpt-5.1", "gpt-4.1"]
}
```

Anthropic-style endpoint:

```json
{
  "access": { "type": "api-key", "apiKey": "sk-ant-..." },
  "api": { "type": "anthropic-messages", "baseUrl": "https://api.anthropic.com" },
  "personalModelIds": ["claude-opus-4-5", "claude-sonnet-4-5"]
}
```

Local models (Ollama serves an OpenAI-compatible API; no token needed for
many setups, supply a placeholder if the schema requires it):

```json
{
  "access": { "type": "api-key", "apiKey": "ollama" },
  "api": { "type": "openai-chat-completions", "baseUrl": "http://localhost:11434/v1" },
  "personalModelIds": ["qwen2.5-coder:7b", "deepseek-coder-v2:16b"]
}
```

## Where configuration lives

- **In the app (recommended)**: Settings > Providers > Add provider — the
  fork ships an OpenCode-style preset group, "Quick setup (token only)":
  OpenAI, Anthropic, Google AI, DeepSeek, Groq, Mistral AI, OpenRouter,
  Together AI, xAI, Ollama (local) and LM Studio (local). Pick a card, paste
  your API token, done — wire format (`anthropic-messages` /
  `openai-chat-completions`), base URL, model list, context windows and
  reasoning maps are all pre-configured by the fork's static preset layer in
  `packages/provider/src/config/primecode-preset-templates.ts` (wired into
  `ProviderConfigService`, so both the picker and template creation see it).
  Presets never touch cloud or Zhipu providers: template ids use the
  `prime-` prefix and model rules are `template-model` rules scoped to those
  ids only. The UI writes personal provider entries for you (see
  `packages/ui/src/settings/`, backed by
  `packages/provider-node/src/personal-provider-config-repository.ts`).
- **On disk**: provider definitions are file-based, decoded by
  `packages/provider-node/src/zcode-file-codec.ts`. The built-in provider
  config file location can be overridden with the
  `ZCODE_BUILTIN_PROVIDER_CONFIG_FILE` environment variable.
- **CLI**: `~/zcode/cli/config.json` (created by the CLI's `createConfig`).

## Routing models to features

Model selection per task is handled by the effective model selection layer
(`packages/provider/src/effective-model-selection.ts` and
`model-selection-config.ts`): pick a strong model for agent work and a cheaper
one for chat by configuring model rules instead of swapping credentials.

## Notes

- All keys are stored locally on your machine; nothing is transmitted except
  calls to the endpoints you configure.
- The upstream license (Apache-2.0) and this fork's branding changes are
  described in README.md and NOTICE.md.
