import { describe, it, expect, vi } from 'vitest'
vi.mock('./cli-status', () => ({}))
import { parseClaudeModels, parseCodexModels } from './cli-models'

describe('รายชื่อโมเดลจาก CLI', () => {
  it('codex: เอาเฉพาะตัวที่ให้ผู้ใช้เลือก เรียงตาม priority', () => {
    const json = JSON.stringify({
      models: [
        { slug: 'b', display_name: 'B', visibility: 'list', priority: 3 },
        { slug: 'hidden', visibility: 'hide', priority: 1 },
        { slug: 'a', display_name: 'A', description: 'd', visibility: 'list', priority: 2 }
      ]
    })
    expect(parseCodexModels(json).map((m) => m.id)).toEqual(['a', 'b'])
  })

  it('claude: ตัดราคาต่อ token ออกจากคำอธิบาย', () => {
    expect(
      parseClaudeModels([{ value: 'opus', displayName: 'Opus', description: 'Opus 5.5 · Best for tasks · $4/$20 per Mtok' }])
    ).toEqual([{ id: 'opus', label: 'Opus', description: 'Opus 5.5 · Best for tasks' }])
  })
})
