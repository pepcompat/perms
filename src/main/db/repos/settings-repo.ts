import { getDb } from '../index'
import { upsertSecret, deleteSecret, revealSecret } from '../../secrets/safe-store'
import type { AiProvider, AiMode, AppSettings, AiSettings } from '@shared/types'
import { DEFAULT_GUARD_POLICY, type GuardPolicy } from '@shared/ai-guard'
import { AI_PROVIDERS } from '@shared/ai-providers'

const DEFAULT_MODELS = Object.fromEntries(
  AI_PROVIDERS.map((p) => [p.id, p.defaultModel])
) as Record<AiProvider, string>

const PROVIDERS: AiProvider[] = AI_PROVIDERS.map((p) => p.id)

function getRaw(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined
  return row?.value ?? null
}

function setRaw(key: string, value: string): void {
  getDb()
    .prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
    .run(key, value)
}

function deleteRaw(key: string): void {
  getDb().prepare('DELETE FROM settings WHERE key = ?').run(key)
}

function apiKeySecretKey(provider: AiProvider): string {
  return `ai.${provider}.secretId`
}

function cliEnabledKey(provider: AiProvider): string {
  return `ai.${provider}.cliEnabled`
}

export function isCliEnabled(provider: AiProvider): boolean {
  return getRaw(cliEnabledKey(provider)) === '1'
}

export function setCliEnabled(provider: AiProvider, enabled: boolean): void {
  if (enabled) setRaw(cliEnabledKey(provider), '1')
  else deleteRaw(cliEnabledKey(provider))
}

function modelKey(provider: AiProvider): string {
  return `ai.${provider}.model`
}

export function getAiSettings(): AiSettings {
  const models = { ...DEFAULT_MODELS }
  const configured = {} as Record<AiProvider, boolean>
  for (const p of PROVIDERS) {
    const m = getRaw(modelKey(p))
    if (m) models[p] = m
    // provider แบบ CLI (subscription) ไม่มี key — "ตั้งค่าแล้ว" = ผู้ใช้เปิดใช้เองใน Settings
    configured[p] = AI_PROVIDERS.find((x) => x.id === p)?.kind === 'cli'
      ? getRaw(cliEnabledKey(p)) === '1'
      : !!getRaw(apiKeySecretKey(p))
  }
  // ค่าเริ่มต้นต้องเป็นเจ้าที่ใช้ได้จริง — ไม่งั้นช่องใน Settings ว่างและ agent เรียกเจ้าที่ยังไม่ได้ตั้งค่า
  const saved = (getRaw('ai.defaultProvider') as AiProvider) ?? 'anthropic'
  return {
    defaultProvider: configured[saved] ? saved : (PROVIDERS.find((p) => configured[p]) ?? saved),
    defaultMode: (getRaw('ai.defaultMode') as AiMode) ?? 'approve',
    models,
    configured
  }
}

export function getAppSettings(): AppSettings {
  return {
    ai: getAiSettings(),
    theme: getRaw('theme') ?? 'dark',
    // optimistic — ตรวจจริง (และเข้าถึง Keychain) เฉพาะตอนบันทึก/ใช้ secret จริง
    // เพื่อไม่ให้ macOS เด้งขอ Keychain ตั้งแต่เปิดแอป
    encryptionAvailable: true
  }
}

export function setAiKey(provider: AiProvider, apiKey: string): void {
  const existing = getRaw(apiKeySecretKey(provider))
  const secretId = upsertSecret(existing, 'api_key', apiKey)
  setRaw(apiKeySecretKey(provider), secretId)
}

export function clearAiKey(provider: AiProvider): void {
  const existing = getRaw(apiKeySecretKey(provider))
  if (existing) deleteSecret(existing)
  deleteRaw(apiKeySecretKey(provider))
}

/** คืน API key ดิบ สำหรับใช้ภายใน main เท่านั้น */
export function revealAiKey(provider: AiProvider): string | null {
  const secretId = getRaw(apiKeySecretKey(provider))
  return revealSecret(secretId)
}

/** นโยบายกรองคำสั่งของ AI — เก็บเป็น JSON ก้อนเดียว */
export function getGuardPolicy(): GuardPolicy {
  const raw = getRaw('ai.guardPolicy')
  if (!raw) return { ...DEFAULT_GUARD_POLICY }
  try {
    const parsed = JSON.parse(raw) as Partial<GuardPolicy>
    return {
      denyPatterns: Array.isArray(parsed.denyPatterns) ? parsed.denyPatterns : [],
      requireApprovalForAll: !!parsed.requireApprovalForAll,
      maxCallsPerRun:
        typeof parsed.maxCallsPerRun === 'number' && parsed.maxCallsPerRun >= 0
          ? parsed.maxCallsPerRun
          : DEFAULT_GUARD_POLICY.maxCallsPerRun
    }
  } catch {
    // ค่าที่เก็บไว้เสีย — ถอยไปใช้ค่าเริ่มต้นที่ปลอดภัย ดีกว่าปล่อยให้ guard หายไปทั้งตัว
    return { ...DEFAULT_GUARD_POLICY }
  }
}

export function setGuardPolicy(policy: GuardPolicy): void {
  setRaw('ai.guardPolicy', JSON.stringify(policy))
}

export function updateAiSettings(patch: {
  defaultProvider?: AiProvider
  defaultMode?: AiMode
  models?: Partial<Record<AiProvider, string>>
}): void {
  if (patch.defaultProvider) setRaw('ai.defaultProvider', patch.defaultProvider)
  if (patch.defaultMode) setRaw('ai.defaultMode', patch.defaultMode)
  if (patch.models) {
    for (const p of PROVIDERS) {
      const m = patch.models[p]
      if (m) setRaw(modelKey(p), m)
    }
  }
}

export function setTheme(theme: string): void {
  setRaw('theme', theme)
}
