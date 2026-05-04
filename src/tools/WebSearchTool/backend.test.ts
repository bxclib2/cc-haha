import { describe, expect, test } from 'bun:test'
import {
  isLikelyClaudeModel,
  isThirdPartyAnthropicCompatibleEndpoint,
  isWebSearchEnabledForModel,
  resolveWebSearchProvider,
  shouldFallbackFromNativeError,
} from './backend.js'

const BASE_URL_SAVED = process.env.ANTHROPIC_BASE_URL

function withBaseUrl(url: string | undefined, fn: () => void) {
  const prev = process.env.ANTHROPIC_BASE_URL
  try {
    if (url === undefined) {
      delete process.env.ANTHROPIC_BASE_URL
    } else {
      process.env.ANTHROPIC_BASE_URL = url
    }
    fn()
  } finally {
    process.env.ANTHROPIC_BASE_URL = prev
  }
}

describe('isLikelyClaudeModel', () => {
  test('detects Claude models by model name', () => {
    expect(isLikelyClaudeModel('claude-sonnet-4-5')).toBe(true)
    expect(isLikelyClaudeModel('anthropic/claude-3-7-sonnet')).toBe(true)
    expect(isLikelyClaudeModel('anthropic.claude-opus-4-1')).toBe(true)
    expect(isLikelyClaudeModel('MiniMax-M2.7-highspeed')).toBe(false)
  })
})

describe('isThirdPartyAnthropicCompatibleEndpoint', () => {
  test('detects third-party endpoints', () => {
    withBaseUrl('https://api.deepseek.com/anthropic', () => {
      expect(isThirdPartyAnthropicCompatibleEndpoint()).toBe(true)
    })
  })

  test('rejects first-party Anthropic endpoints', () => {
    withBaseUrl('https://api.anthropic.com', () => {
      expect(isThirdPartyAnthropicCompatibleEndpoint()).toBe(false)
    })
    withBaseUrl('https://api-staging.anthropic.com', () => {
      expect(isThirdPartyAnthropicCompatibleEndpoint()).toBe(false)
    })
  })

  test('returns false when ANTHROPIC_BASE_URL is unset', () => {
    withBaseUrl(undefined, () => {
      expect(isThirdPartyAnthropicCompatibleEndpoint()).toBe(false)
    })
  })
})

describe('resolveWebSearchProvider', () => {
  test('auto mode with Claude model uses native Anthropic web search', () => {
    withBaseUrl(BASE_URL_SAVED, () => {
      expect(
        resolveWebSearchProvider('anthropic/claude-3-7-sonnet', {
          mode: 'auto',
          tavilyApiKey: 'tvly-key',
          braveApiKey: 'brave-key',
        }).provider,
      ).toBe('anthropic')
    })
  })

  test('auto mode with DeepSeek model on third-party endpoint uses native Anthropic web search', () => {
    withBaseUrl('https://api.deepseek.com/anthropic', () => {
      expect(
        resolveWebSearchProvider('deepseek-v4-pro', {
          mode: 'auto',
        }).provider,
      ).toBe('anthropic')
    })
  })

  test('auto mode with non-Claude model on first-party endpoint falls back to external providers', () => {
    withBaseUrl(undefined, () => {
      expect(
        resolveWebSearchProvider('gpt-5.4', {
          mode: 'auto',
          tavilyApiKey: 'tvly-key',
          braveApiKey: 'brave-key',
        }).provider,
      ).toBe('tavily')

      expect(
        resolveWebSearchProvider('gpt-5.4', {
          mode: 'auto',
          braveApiKey: 'brave-key',
        }).provider,
      ).toBe('brave')
    })
  })

  test('auto mode without native or external falls to disabled', () => {
    withBaseUrl(undefined, () => {
      expect(resolveWebSearchProvider('qwen3-coder', { mode: 'auto' }).provider).toBe(
        'disabled',
      )
    })
  })

  test('explicit provider modes require their API key', () => {
    withBaseUrl(undefined, () => {
      expect(resolveWebSearchProvider('gpt-5.4', { mode: 'tavily' }).provider).toBe(
        'disabled',
      )
      expect(
        resolveWebSearchProvider('gpt-5.4', {
          mode: 'brave',
          braveApiKey: 'brave-key',
        }).provider,
      ).toBe('brave')
    })
  })
})

describe('isWebSearchEnabledForModel', () => {
  test('Claude model is always enabled in auto mode', () => {
    withBaseUrl(BASE_URL_SAVED, () => {
      expect(isWebSearchEnabledForModel('claude-sonnet-4-5', { mode: 'auto' })).toBe(
        true,
      )
    })
  })

  test('non-Claude model enabled with fallback key', () => {
    withBaseUrl(undefined, () => {
      expect(
        isWebSearchEnabledForModel('qwen3-coder', {
          mode: 'auto',
          tavilyApiKey: 'tvly-key',
        }),
      ).toBe(true)
    })
  })

  test('non-Claude model without fallback is disabled on first-party endpoint', () => {
    withBaseUrl(undefined, () => {
      expect(isWebSearchEnabledForModel('qwen3-coder', { mode: 'auto' })).toBe(false)
    })
  })

  test('non-Claude model enabled on third-party endpoint even without fallback key', () => {
    withBaseUrl('https://api.deepseek.com/anthropic', () => {
      expect(isWebSearchEnabledForModel('deepseek-v4-pro', { mode: 'auto' })).toBe(true)
    })
  })
})

describe('shouldFallbackFromNativeError', () => {
  test('returns true for schema mismatch errors', () => {
    expect(
      shouldFallbackFromNativeError(
        new Error('422 Extra inputs are not permitted: web_search_20250305'),
      ),
    ).toBe(true)
    expect(shouldFallbackFromNativeError(new Error('network timeout'))).toBe(false)
  })
})
