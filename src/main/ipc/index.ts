import { ipcMain, shell, app, dialog, BrowserWindow } from 'electron'
import { nanoid } from 'nanoid'
import { basename } from 'path'
import { IPC } from '@shared/ipc-channels'
import type {
  ServerInput,
  OpenSessionInput,
  AiChatInput,
  AiProvider,
  AiMode,
  RunbookStep,
  KnowledgeInput,
  SftpProgress
} from '@shared/types'

import {
  listServers,
  getServer,
  createServer,
  updateServer,
  deleteServer
} from '../db/repos/servers-repo'
import {
  listSessions,
  listCommands,
  recentCommands,
  commandStats,
  recordCommand
} from '../db/repos/sessions-repo'
import { listRunbooks, saveRunbook, deleteRunbook } from '../db/repos/runbooks-repo'
import {
  listKnowledge,
  saveKnowledge,
  deleteKnowledge,
  searchKnowledge
} from '../db/repos/knowledge-repo'
import {
  getAppSettings,
  setAiKey,
  clearAiKey,
  updateAiSettings,
  setCliEnabled
} from '../db/repos/settings-repo'
import { listMessages, clearMessages } from '../db/repos/ai-repo'
import { cliStatus } from '../ai/cli-status'
import { cliModels } from '../ai/cli-models'
import { testConnection } from '../ssh/connect'
import { listPrivateKeys, pickKeyFile } from '../ssh/keys'
import {
  openSession,
  writeSession,
  resizeSession,
  closeSession,
  listLiveSessions,
  replaySession
} from '../terminal/session-manager'
import {
  sftpHome,
  sftpList,
  sftpMkdir,
  sftpDelete,
  sftpRename,
  sftpDownload,
  sftpUpload,
  sftpReadFile,
  sftpWriteFile,
  sftpArchive,
  sftpExtract,
  sftpRemoveRemote,
  remoteJoin
} from '../terminal/sftp'
import { dockerList, dockerAction, dockerLogs, dockerLogsStream } from '../docker'
import { runChat, forgetConversation, resolveApproval, cancelRequest } from '../ai/agent'
import {
  enqueue as transferEnqueue,
  listTransfers,
  cancelTransfer,
  retryTransfer,
  clearFinished
} from '../terminal/transfer-queue'
import { listSnapshots, getSnapshot, deleteSnapshot } from '../db/repos/snapshots-repo'
import { listKnownHosts, forgetHostKey } from '../db/repos/known-hosts-repo'
import { resolveHostKeyPrompt } from '../ssh/host-key-guard'
import { openLocalTunnel, openRemoteTunnel, closeTunnel, listTunnels } from '../ssh/tunnel'
import {
  hasSystemd,
  systemdList,
  systemdAction,
  systemdStatus,
  journalLogs,
  type SystemdAction
} from '../systemd'
import { getGuardPolicy, setGuardPolicy } from '../db/repos/settings-repo'
import { sampleServerStats } from '../server-stats'
import { getGitInfo } from '../git-info'
import type { GuardPolicy } from '@shared/ai-guard'

export function registerIpc(): void {
  // ---- servers ----
  ipcMain.handle(IPC.serversList, () => listServers())
  ipcMain.handle(IPC.serversGet, (_e, id: string) => getServer(id))
  ipcMain.handle(IPC.serversCreate, (_e, input: ServerInput) => createServer(input))
  ipcMain.handle(IPC.serversUpdate, (_e, id: string, input: ServerInput) =>
    updateServer(id, input)
  )
  ipcMain.handle(IPC.serversDelete, (_e, id: string) => deleteServer(id))
  ipcMain.handle(IPC.serversTest, (_e, id: string) => testConnection(id))
  // เปิด URL ด้วย default browser (เฉพาะ http/https — กัน scheme อันตรายจาก output)
  ipcMain.on(IPC.shellOpenExternal, (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
  })
  ipcMain.handle(IPC.appVersion, () => app.getVersion())

  // ---- คิวรับส่งไฟล์ (resume + checksum + retry) ----
  ipcMain.handle(
    IPC.transferEnqueue,
    (_e, input: { sessionId: string; kind: 'upload' | 'download'; remotePath: string; localPath: string }) =>
      transferEnqueue(input)
  )
  ipcMain.handle(IPC.transferList, () => listTransfers())
  ipcMain.handle(IPC.transferCancel, (_e, id: string) => cancelTransfer(id))
  ipcMain.handle(IPC.transferRetry, (_e, id: string) => retryTransfer(id))
  ipcMain.handle(IPC.transferClear, () => clearFinished())

  // ---- snapshot ไฟล์ ----
  ipcMain.handle(IPC.snapshotList, (_e, serverId: string | null, path: string) =>
    listSnapshots(serverId, path)
  )
  ipcMain.handle(IPC.snapshotGet, (_e, id: string) => getSnapshot(id))
  ipcMain.handle(IPC.snapshotDelete, (_e, id: string) => deleteSnapshot(id))

  // ---- host key ----
  ipcMain.handle(IPC.hostKeysList, () => listKnownHosts())
  ipcMain.handle(IPC.hostKeysForget, (_e, id: string) => forgetHostKey(id))
  ipcMain.on(IPC.hostKeyRespond, (_e, id: string, accepted: boolean) =>
    resolveHostKeyPrompt(id, accepted)
  )

  // ---- อุโมงค์ SSH ----
  ipcMain.handle(
    IPC.tunnelOpen,
    (
      _e,
      input: {
        sessionId: string
        type: 'local' | 'remote'
        listenPort: number
        destHost: string
        destPort: number
      }
    ) => (input.type === 'local' ? openLocalTunnel(input) : openRemoteTunnel(input))
  )
  ipcMain.handle(IPC.tunnelClose, (_e, id: string) => closeTunnel(id))
  ipcMain.handle(IPC.tunnelList, (_e, sessionId?: string) => listTunnels(sessionId))

  // ---- systemd / journal ----
  ipcMain.handle(IPC.systemdHas, (_e, sessionId: string) => hasSystemd(sessionId))
  ipcMain.handle(IPC.systemdList, (_e, sessionId: string) => systemdList(sessionId))
  ipcMain.handle(IPC.systemdAction, (_e, sessionId: string, unit: string, action: SystemdAction) =>
    systemdAction(sessionId, unit, action)
  )
  ipcMain.handle(IPC.systemdStatus, (_e, sessionId: string, unit: string) =>
    systemdStatus(sessionId, unit)
  )
  ipcMain.handle(IPC.systemdLogs, (_e, sessionId: string, unit: string, lines?: number) =>
    journalLogs(sessionId, unit, lines)
  )

  // ---- นโยบายกรองคำสั่ง AI ----
  ipcMain.handle(IPC.guardGet, () => getGuardPolicy())
  ipcMain.handle(IPC.guardSet, (_e, policy: GuardPolicy) => setGuardPolicy(policy))

  // ---- สถานะทรัพยากรเซิร์ฟเวอร์ ----
  ipcMain.handle(IPC.statsSample, (_e, sessionId: string) => sampleServerStats(sessionId))
  ipcMain.handle(IPC.gitInfo, (_e, sessionId: string, cwd: string) => getGitInfo(sessionId, cwd))

  // ---- docker live log stream ----
  const logStreams = new Map<string, () => void>()
  ipcMain.handle(IPC.dockerLogsStart, (_e, sessionId: string, id: string) => {
    const streamId = nanoid()
    const ch = IPC.dockerLogsDataPrefix + streamId
    const stop = dockerLogsStream(sessionId, id, (chunk) => {
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send(ch, chunk)
    })
    logStreams.set(streamId, stop)
    return streamId
  })
  ipcMain.handle(IPC.dockerLogsStop, (_e, streamId: string) => {
    logStreams.get(streamId)?.()
    logStreams.delete(streamId)
  })

  ipcMain.handle(IPC.sshListKeys, () => listPrivateKeys())
  ipcMain.handle(IPC.sshPickKey, () => pickKeyFile())

  // ---- sftp ----
  const emitSftp = (p: SftpProgress): void => {
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send(IPC.sftpProgress, p)
  }
  const activeWindow = (): BrowserWindow | undefined =>
    BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]

  ipcMain.handle(IPC.sftpHome, (_e, sessionId: string) => sftpHome(sessionId))
  ipcMain.handle(IPC.sftpList, (_e, sessionId: string, path: string) => sftpList(sessionId, path))
  ipcMain.handle(IPC.sftpMkdir, (_e, sessionId: string, path: string) => sftpMkdir(sessionId, path))
  ipcMain.handle(IPC.sftpDelete, (_e, sessionId: string, path: string, isDir: boolean) =>
    sftpDelete(sessionId, path, isDir)
  )
  ipcMain.handle(IPC.sftpRename, (_e, sessionId: string, from: string, to: string) =>
    sftpRename(sessionId, from, to)
  )
  ipcMain.handle(IPC.sftpRead, (_e, sessionId: string, path: string) =>
    sftpReadFile(sessionId, path)
  )
  ipcMain.handle(
    IPC.sftpWrite,
    (_e, sessionId: string, path: string, content: string, mode: number, expectedMtime: number | null) =>
      sftpWriteFile(sessionId, path, content, mode, expectedMtime)
  )

  // บีบอัดในที่เดิม (ปุ่ม zip)
  ipcMain.handle(
    IPC.sftpArchive,
    (_e, sessionId: string, dir: string, names: string[], base: string) =>
      sftpArchive(sessionId, dir, names, dir, base)
  )
  ipcMain.handle(IPC.sftpExtract, (_e, sessionId: string, dir: string, name: string) =>
    sftpExtract(sessionId, dir, name)
  )

  // ดาวน์โหลดหลายไฟล์/ทั้งโฟลเดอร์ → บีบอัดที่ /tmp แล้วโหลด แล้วลบไฟล์ชั่วคราว
  ipcMain.handle(
    IPC.sftpDownloadArchive,
    async (_e, sessionId: string, dir: string, names: string[]) => {
      const win = activeWindow()
      if (!win) return { ok: false, error: 'no window' }
      const base = `perms-${nanoid(6)}`
      let archive: { path: string; name: string }
      try {
        archive = await sftpArchive(sessionId, dir, names, '/tmp', base)
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
      const ext = archive.name.slice(base.length)
      const suggested = (names.length === 1 ? names[0] : basename(dir) || 'download') + ext
      const res = await dialog.showSaveDialog(win, { defaultPath: suggested })
      if (res.canceled || !res.filePath) {
        await sftpRemoveRemote(sessionId, archive.path)
        return { canceled: true }
      }
      const transferId = nanoid()
      try {
        await sftpDownload(sessionId, archive.path, res.filePath, (transferred, total) =>
          emitSftp({ transferId, name: suggested, direction: 'down', transferred, total })
        )
        emitSftp({ transferId, name: suggested, direction: 'down', transferred: 1, total: 1, done: true })
        return { ok: true, savedTo: res.filePath }
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err)
        emitSftp({ transferId, name: suggested, direction: 'down', transferred: 0, total: 1, done: true, error })
        return { ok: false, error }
      } finally {
        await sftpRemoveRemote(sessionId, archive.path)
      }
    }
  )

  // ---- docker ----
  ipcMain.handle(IPC.dockerList, (_e, sessionId: string) => dockerList(sessionId))
  ipcMain.handle(IPC.dockerAction, (_e, sessionId: string, action: string, id: string) =>
    dockerAction(sessionId, action, id)
  )
  ipcMain.handle(IPC.dockerLogs, (_e, sessionId: string, id: string) => dockerLogs(sessionId, id))

  ipcMain.handle(
    IPC.sftpDownload,
    async (_e, sessionId: string, remotePath: string, name: string) => {
      const win = activeWindow()
      if (!win) return { ok: false, error: 'no window' }
      const res = await dialog.showSaveDialog(win, { defaultPath: name })
      if (res.canceled || !res.filePath) return { canceled: true }
      // เข้าคิวแทนการโหลดตรง ๆ — คิวจัดการ resume, ตรวจ checksum และลองใหม่เองเมื่อเน็ตสะดุด
      try {
        await transferEnqueue({
          sessionId,
          kind: 'download',
          remotePath,
          localPath: res.filePath
        })
        return { ok: true, savedTo: res.filePath, queued: true }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }
  )

  ipcMain.handle(IPC.sftpUpload, async (_e, sessionId: string, remoteDir: string) => {
    const win = activeWindow()
    if (!win) return { ok: false, error: 'no window' }
    const res = await dialog.showOpenDialog(win, {
      properties: ['openFile', 'multiSelections']
    })
    if (res.canceled || res.filePaths.length === 0) return { canceled: true }
    let count = 0
    for (const local of res.filePaths) {
      try {
        await transferEnqueue({
          sessionId,
          kind: 'upload',
          localPath: local,
          remotePath: remoteJoin(remoteDir, basename(local))
        })
        count++
      } catch {
        /* ไฟล์นี้เข้าคิวไม่ได้ — ข้ามไป ตัวอื่นยังไปต่อได้ */
      }
    }
    return { ok: true, count, queued: true }
  })

  // ---- terminal ----
  ipcMain.handle(IPC.terminalOpen, (_e, input: OpenSessionInput) => openSession(input))
  ipcMain.handle(IPC.terminalList, () => listLiveSessions())
  ipcMain.handle(IPC.terminalReplay, (_e, id: string) => replaySession(id))
  ipcMain.on(IPC.terminalWrite, (_e, id: string, data: string) => writeSession(id, data))
  ipcMain.on(IPC.terminalResize, (_e, id: string, cols: number, rows: number) =>
    resizeSession(id, cols, rows)
  )
  ipcMain.on(IPC.terminalClose, (_e, id: string) => closeSession(id))

  // ---- sessions / history ----
  ipcMain.handle(IPC.sessionsList, () => listSessions())
  ipcMain.handle(IPC.sessionCommands, (_e, sessionId: string) => listCommands(sessionId))
  ipcMain.handle(IPC.sessionRecentCommands, () => recentCommands())
  ipcMain.handle(IPC.sessionCommandStats, (_e, serverId: string | null) => commandStats(serverId))
  ipcMain.on(IPC.sessionRecordCommand, (_e, sessionId: string, command: string) => {
    try {
      if (command.trim()) recordCommand(sessionId, command.trim(), 'user')
    } catch {
      /* session อาจปิดไปแล้ว — ไม่ต้องล้มแอป */
    }
  })

  // ---- ai ----
  ipcMain.handle(IPC.aiChat, (_e, input: AiChatInput) => {
    // ใช้ requestId จาก renderer ถ้ามี (renderer subscribe ก่อนแล้ว → ไม่พลาด event แรก)
    const requestId = input.requestId || nanoid()
    // ไม่ await — สตรีมผ่าน event channel แทน
    void runChat(requestId, input)
    return requestId
  })
  ipcMain.on(IPC.aiApprove, (_e, callId: string, approved: boolean) =>
    resolveApproval(callId, approved)
  )
  ipcMain.on(IPC.aiCancel, (_e, requestId: string) => cancelRequest(requestId))
  ipcMain.handle(IPC.aiHistory, (_e, sessionId: string | null) => listMessages(sessionId))
  ipcMain.handle(IPC.aiClear, (_e, sessionId: string | null) => {
    forgetConversation(sessionId) // หยุดรอบที่ค้าง + ลืม session ฝั่ง CLI ก่อน ไม่งั้นของเก่ากลับมา
    clearMessages(sessionId)
  })
  ipcMain.handle(IPC.aiCliModels, (_e, provider: AiProvider) => cliModels(provider))
  ipcMain.handle(IPC.aiCliStatus, (_e, provider: AiProvider) => cliStatus(provider))
  ipcMain.handle(IPC.aiCliEnable, (_e, provider: AiProvider, enabled: boolean) => {
    setCliEnabled(provider, enabled)
    return getAppSettings()
  })

  // ---- runbooks ----
  ipcMain.handle(IPC.runbooksList, () => listRunbooks())
  ipcMain.handle(
    IPC.runbooksSave,
    (
      _e,
      input: { id?: string | null; name: string; description?: string | null; steps: RunbookStep[] }
    ) => saveRunbook(input)
  )
  ipcMain.handle(IPC.runbooksDelete, (_e, id: string) => deleteRunbook(id))

  // ---- knowledge ----
  ipcMain.handle(IPC.knowledgeList, () => listKnowledge())
  ipcMain.handle(IPC.knowledgeSave, (_e, input: KnowledgeInput) => saveKnowledge(input))
  ipcMain.handle(IPC.knowledgeDelete, (_e, id: string) => deleteKnowledge(id))
  ipcMain.handle(IPC.knowledgeSearch, (_e, query: string) => searchKnowledge(query))

  // ---- settings ----
  ipcMain.handle(IPC.settingsGet, () => getAppSettings())
  ipcMain.handle(IPC.settingsSetAiKey, (_e, provider: AiProvider, apiKey: string) => {
    setAiKey(provider, apiKey)
    return getAppSettings()
  })
  ipcMain.handle(IPC.settingsClearAiKey, (_e, provider: AiProvider) => {
    clearAiKey(provider)
    return getAppSettings()
  })
  ipcMain.handle(
    IPC.settingsUpdateAi,
    (
      _e,
      patch: {
        defaultProvider?: AiProvider
        defaultMode?: AiMode
        models?: Partial<Record<AiProvider, string>>
      }
    ) => {
      updateAiSettings(patch)
      return getAppSettings()
    }
  )
}
