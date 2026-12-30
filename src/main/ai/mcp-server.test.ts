import { describe, it, expect } from 'vitest'
import { registerMcpRun } from './mcp-server'

const tools = [{ name: 'run_command', description: 'x', parameters: { type: 'object', properties: {} } }]
const call = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run_command', arguments: { command: 'ls' } } }

function post(url: string, token: string | null, signal?: AbortSignal): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    signal,
    headers: { accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(call)
  })
}

describe('MCP server ของ Perms', () => {
  it('ไม่มี token / token ผิด → ไม่รัน และ token ไม่อยู่ใน url (url ไปโผล่ใน argv ของ CLI)', async () => {
    let ran = 0
    const run = await registerMcpRun(tools, async () => `ran ${++ran}`)
    expect(run.url).not.toContain(run.token)
    expect((await post(run.url, null)).status).toBe(404)
    expect((await post(run.url, 'x'.repeat(run.token.length))).status).toBe(404)
    expect(ran).toBe(0)
    expect(await (await post(run.url, run.token)).text()).toContain('ran 1')
    run.dispose()
    expect((await post(run.url, run.token)).status).toBe(404)
  })

  it('CLI ตัดสายระหว่างรอ → handler ได้ signal ให้ยกเลิก', async () => {
    let aborted = false
    let started = (): void => {}
    const begin = new Promise<void>((r) => (started = r))
    const run = await registerMcpRun(tools, (_n, _a, signal) => {
      started()
      return new Promise((resolve) => signal.addEventListener('abort', () => ((aborted = true), resolve('x'))))
    })
    const ac = new AbortController()
    const res = post(run.url, run.token, ac.signal).then((r) => r.text()).catch(() => null)
    await begin
    ac.abort()
    await res
    await expect.poll(() => aborted).toBe(true)
    run.dispose()
  })
})
