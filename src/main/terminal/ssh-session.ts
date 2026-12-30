import { StringDecoder } from 'string_decoder'
import type { Client, ClientChannel, SFTPWrapper } from 'ssh2'
import { connectSsh } from '../ssh/connect'
import type { TermSession, ExecResult } from './types'

const PID_MARK = '__PERMS_PID__'
const PID_LINE = new RegExp(`${PID_MARK}(\\d+)\\r?\\n`)

export class SshSession implements TermSession {
  readonly kind = 'ssh' as const
  private client!: Client
  private shell!: ClientChannel
  private sftpChan: SFTPWrapper | null = null
  private dataCbs: ((data: string) => void)[] = []
  private exitCbs: ((code: number | null) => void)[] = []

  /** คำสั่ง kill ที่กำลังส่งไป server — ต้องไปถึงก่อนค่อยตัดสาย */
  private killing = 0
  private ending = false

  private constructor(readonly id: string) {}

  static async open(
    id: string,
    serverId: string,
    cols: number,
    rows: number
  ): Promise<SshSession> {
    const s = new SshSession(id)
    s.client = await connectSsh(serverId)
    s.shell = await new Promise<ClientChannel>((resolve, reject) => {
      s.client.shell({ term: 'xterm-256color', cols, rows }, (err, channel) => {
        if (err) reject(err)
        else resolve(channel)
      })
    })
    // ตัวอักษรหลายไบต์ (ไทย/emoji/เส้นกรอบ) ถูกตัดกลาง packet ได้ — decoder เก็บไบต์ที่ค้างไว้ต่อรอบหน้า
    const decoder = new StringDecoder('utf8')
    s.shell.on('data', (d: Buffer) => {
      const text = decoder.write(d)
      if (text) s.dataCbs.forEach((cb) => cb(text))
    })
    s.shell.on('close', () => {
      s.exitCbs.forEach((cb) => cb(null))
      s.endClient()
    })
    return s
  }

  write(data: string): void {
    this.shell.write(data)
  }

  resize(cols: number, rows: number): void {
    try {
      this.shell.setWindow(rows, cols, 0, 0)
    } catch {
      /* ignore */
    }
  }

  onData(cb: (data: string) => void): void {
    this.dataCbs.push(cb)
  }

  onExit(cb: (code: number | null) => void): void {
    this.exitCbs.push(cb)
  }

  /** connection ดิบ — ใช้เปิด tunnel (forwardOut/forwardIn) บน session เดิม */
  getClient(): Client {
    return this.client
  }

  /** เปิด (และ cache) sftp channel บน connection เดิม — ไม่ต้อง auth ใหม่ */
  getSftp(): Promise<SFTPWrapper> {
    if (this.sftpChan) return Promise.resolve(this.sftpChan)
    return new Promise<SFTPWrapper>((resolve, reject) => {
      this.client.sftp((err, sftp) => {
        if (err) return reject(err)
        this.sftpChan = sftp
        sftp.on('close', () => (this.sftpChan = null))
        resolve(sftp)
      })
    })
  }

  exec(command: string, signal?: AbortSignal): Promise<ExecResult> {
    // แบบกดหยุดได้ (AI): ให้ shell บอก pid ก่อน (sshd เปิดให้เป็นหัวหน้า process group) จะได้สั่งฆ่าทั้งกลุ่มได้
    // และปิด stdin — โปรแกรมที่รอพิมพ์จะจบเอง ไม่ค้าง
    const wrapped = signal ? `echo "${PID_MARK}$$"; exec </dev/null\n${command}` : command
    const clean = (s: string): string => (signal ? s.replace(PID_LINE, '') : s)
    return new Promise((resolve, reject) => {
      this.client.exec(wrapped, (err, channel) => {
        if (err) return reject(err)
        let output = ''
        let exitCode: number | null = null
        // decoder แยกต่อ stream — ตัวอักษรไทยที่ถูกตัดกลาง chunk ต้องไม่กลายเป็น �
        const out = new StringDecoder('utf8')
        const errOut = new StringDecoder('utf8')
        channel.on('data', (d: Buffer) => (output += out.write(d)))
        channel.stderr.on('data', (d: Buffer) => (output += errOut.write(d)))
        // ผู้ใช้กดหยุด → สั่งฝั่ง remote ให้จบ แล้วปิด channel (ไม่งั้นคำสั่งที่ไหลตลอดค้างไม่เลิก)
        const stop = (): void => {
          const pid = PID_LINE.exec(output)?.[1]
          if (pid) {
            // sshd รุ่นก่อน 7.9 ไม่รับ signal และปิด channel เฉย ๆ คำสั่งยังทำงานต่อ → ส่ง kill เองอีก channel
            const kill = `kill -TERM -- -${pid} 2>/dev/null; sleep 2; kill -KILL -- -${pid} 2>/dev/null`
            this.killing++
            this.client.exec(kill, (e, ch) => {
              if (!e) ch.resume()
              this.killing--
              if (this.ending) this.endClient()
            })
          }
          try {
            channel.signal('TERM')
          } catch {
            /* server บางตัวไม่รองรับ signal */
          }
          channel.close()
          resolve({ output: clean(output), exitCode })
        }
        if (signal?.aborted) stop()
        else signal?.addEventListener('abort', stop, { once: true })
        channel.on('exit', (code: number) => (exitCode = code))
        channel.on('close', () => {
          signal?.removeEventListener('abort', stop)
          resolve({ output: clean(output), exitCode })
        })
      })
    })
  }

  /**
   * รันคำสั่งแบบ stream — ป้อน output ทีละก้อนผ่าน onData (ใช้กับ `... -f` ที่ไหลตลอด)
   * คืนฟังก์ชันสำหรับหยุด (ปิด channel = ส่งสัญญาณให้คำสั่งฝั่ง remote จบ)
   */
  execStream(command: string, onData: (chunk: string) => void): () => void {
    let channel: ClientChannel | null = null
    let stopped = false
    this.client.exec(command, (err, ch) => {
      if (stopped) {
        ch?.close()
        return
      }
      if (err) {
        onData(`\n[error] ${err.message}\n`)
        return
      }
      channel = ch
      ch.on('data', (d: Buffer) => onData(d.toString('utf8')))
      ch.stderr.on('data', (d: Buffer) => onData(d.toString('utf8')))
    })
    return () => {
      stopped = true
      try {
        channel?.close()
      } catch {
        /* channel อาจปิดไปแล้ว */
      }
    }
  }

  private endClient(): void {
    this.ending = true
    if (this.killing > 0) return // callback ของ kill จะเรียกซ้ำเอง
    try {
      this.client?.end()
    } catch {
      /* ignore */
    }
  }

  dispose(): void {
    try {
      this.shell?.end()
    } catch {
      /* ignore */
    }
    this.endClient()
  }
}
