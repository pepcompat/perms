import { useEffect } from 'react'
import { create } from 'zustand'
import type { AiCliModel, AiProvider } from '@shared/types'
import { providerMeta } from '@shared/ai-providers'
import { MODEL_PRESETS } from '../lib/models'

const useStore = create<{ models: Partial<Record<AiProvider, AiCliModel[]>> }>(() => ({ models: {} }))
const loading = new Set<AiProvider>()

/** รายชื่อโมเดลของ provider — แบบ subscription ถามสดจาก CLI, แบบ API key ใช้ลิสต์ในแอป */
export function useModels(provider: AiProvider): AiCliModel[] {
  const live = useStore((s) => s.models[provider])
  const isCli = providerMeta(provider).kind === 'cli'
  useEffect(() => {
    if (!isCli || live || loading.has(provider)) return
    loading.add(provider)
    void window.api.ai
      .cliModels(provider)
      .then((m) => useStore.setState((s) => ({ models: { ...s.models, [provider]: m } })))
      .catch(() => {})
      .finally(() => loading.delete(provider))
  }, [isCli, live, provider])
  return live ?? MODEL_PRESETS[provider].map((id) => ({ id, label: id }))
}

/** ลืมลิสต์เดิม (เช่นเพิ่ง login/อัปเดต CLI) → ถามใหม่รอบหน้า */
export function forgetModels(provider: AiProvider): void {
  useStore.setState((s) => ({ models: { ...s.models, [provider]: undefined } }))
}
