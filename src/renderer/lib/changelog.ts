// บันทึกสิ่งที่เปลี่ยนแต่ละเวอร์ชัน (ใหม่สุดอยู่บน) — ใช้โชว์ modal "มีอะไรใหม่" หลังอัปเดต
// เก็บ 2 ภาษาในตัว (text = ไทย, textEn = อังกฤษ) เพราะเป็นเนื้อหายาว ไม่เหมาะยัดใน dictionary ของ UI
// เพิ่มเวอร์ชันใหม่: ใส่ entry บนสุด และเขียนให้ครบทั้ง 2 ภาษา
import type { Lang } from './i18n'

export interface ChangelogItem {
  icon: string
  text: string
  textEn: string
}

export interface ChangelogEntry {
  version: string
  title: string
  titleEn: string
  items: ChangelogItem[]
}

/** เลือกข้อความตามภาษาที่ใช้อยู่ */
export function pickLang(th: string, en: string, lang: Lang): string {
  return lang === 'en' ? en || th : th
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.10.0',
    title: 'AI ทำงานเป็นหนึ่งเดียวกับ terminal และเลือกโมเดลจากแพ็กของคุณได้หลากหลายขึ้น',
    titleEn: 'The AI works right inside your terminal, with more models from your own plan',
    items: [
      {
        icon: '🖥️',
        text: 'คำสั่งที่ AI รันและผลลัพธ์ขึ้นในจอ terminal ให้เห็นไปพร้อมกัน · ในแชทแต่ละคำสั่งเป็นการ์ดเรียงตามลำดับจริง บอกสถานะ exit code และเวลา กดวางลง terminal ได้',
        textEn:
          'Commands the AI runs now show up in your terminal with their output · in the chat each command is a card, in the order it ran, with its status, exit code and time, and a button to insert it into the terminal'
      },
      {
        icon: '⌨️',
        text: 'สลับระหว่าง terminal กับช่องแชทด้วย ⌘L (Windows/Linux: Ctrl+Shift+L)',
        textEn:
          'Jump between the terminal and the chat box with ⌘L (Windows/Linux: Ctrl+Shift+L)'
      },
      {
        icon: '🎟️',
        text: 'ใช้แพ็ก Claude และ ChatGPT ได้ลื่นขึ้น — รายชื่อโมเดลดึงสดจาก CLI ในเครื่อง มีรุ่นใหม่ให้เลือกเองโดยไม่ต้องรออัปเดตแอป และรวม provider กับโมเดลไว้ในเมนูเดียว',
        textEn:
          'Claude and ChatGPT plans work better — the model list comes live from the CLI on your machine, so new models appear without an app update, and provider and model share one menu'
      },
      {
        icon: '🛡️',
        text: 'กดหยุดหรือปิด tab แล้วคำสั่งบน server หยุดจริง · ถ้าเข้าโฟลเดอร์เดิมไม่ได้จะไม่รันคำสั่งผิดที่ · ตรวจจับคำสั่งลบอันตรายได้ครบขึ้น รวมถึงคำสั่งใน runbook',
        textEn:
          'Stopping the AI or closing the tab now really stops the command on the server · commands no longer run in the wrong place when the folder is gone · dangerous deletes are caught more reliably, including inside runbooks'
      },
      {
        icon: '🐛',
        text: 'แก้การแสดงผล: prompt ซ้ำตอนเปิด terminal, ตัวอักษรขอบขวาโดนตัด, ข้อความต้อนรับ SSH ขึ้นสองรอบ, แชทเด้งลงล่างขณะเลื่อนอ่าน',
        textEn:
          'Display fixes: duplicated prompt when a terminal opens, text cut off at the right edge, SSH welcome message shown twice, chat jumping to the bottom while you scroll'
      }
    ]
  },
  {
    version: '1.9.0',
    title: 'AI ทำงานต่อเนื่องจนจบ จำบทสนทนาได้ และใช้ subscription ของ ChatGPT/Claude ได้',
    titleEn: 'AI works through tasks end to end, remembers the chat, and can use your ChatGPT/Claude subscription',
    items: [
      {
        icon: '🔁',
        text: 'AI ทำงานหลายขั้นต่อกันจนเสร็จในคำสั่งเดียว (รันคำสั่ง → อ่านผล → ทำขั้นต่อไป) ไม่หยุดรอให้สั่งใหม่ทุกครั้ง',
        textEn:
          'The AI now chains multi-step work in one go (run → read the result → next step) instead of stopping after every command'
      },
      {
        icon: '🧠',
        text: 'จำบทสนทนาในแชทเดิมได้จริง (ถามต่อเรื่องเดิมได้) · บทสนทนายาวจะย่อของเก่าแทนการลืมทั้งหมด · reload หน้าจอแล้วแชทยังอยู่ · ปุ่มล้างแชทล้างความจำด้วย',
        textEn:
          'Follow-up questions now remember the chat · long chats condense older parts instead of forgetting everything · the chat survives a window reload · Clear chat also clears the AI memory'
      },
      {
        icon: '📂',
        text: 'AI จำโฟลเดอร์ที่ cd ไว้ข้ามคำสั่ง รู้ว่า terminal อยู่โฟลเดอร์ไหนและเห็น output ล่าสุดบนจอ · คำสั่งที่พิมพ์ลง terminal จะส่งผลกลับให้ AI อ่านต่อได้',
        textEn:
          'The AI keeps its working directory across commands, knows your terminal folder and recent output, and now reads back the output of commands it types into the terminal'
      },
      {
        icon: '🎟️',
        text: 'ใช้แพ็ก ChatGPT ได้ผ่าน Codex CLI ที่ login ไว้ในเครื่อง และใช้แพ็ก Claude ผ่าน Claude Code CLI (โหมดทดลอง มีคำเตือนเงื่อนไขการใช้งาน) — ตั้งค่าใน Settings › AI, Perms ไม่เห็น/ไม่เก็บ token',
        textEn:
          'Use your ChatGPT plan via a signed-in Codex CLI, or your Claude plan via Claude Code CLI (experimental, with a terms-of-service warning) — set up in Settings › AI; Perms never sees your tokens'
      },
      {
        icon: '✨',
        text: 'อัปเดตรายชื่อโมเดล Claude เป็นรุ่นล่าสุด (ค่าเริ่มต้น claude-opus-5-5)',
        textEn: 'Updated the Claude model list to the latest models (default claude-opus-5-5)'
      }
    ]
  },
  {
    version: '1.8.2',
    title: 'แก้บรรทัดคำสั่งบนเทอร์มินัลได้แบบ text editor',
    titleEn: 'Edit the command line like a text editor',
    items: [
      {
        icon: '⌨️',
        text: 'กด Cmd/Ctrl+Backspace เพื่อลบทั้งบรรทัดคำสั่งได้ทันที (เหมือนคีย์ลัดในช่องพิมพ์ทั่วไป) ไม่ว่าเคอร์เซอร์จะอยู่ตรงไหน',
        textEn:
          'Press Cmd/Ctrl+Backspace to wipe the whole command line at once (like the usual text-field shortcut), no matter where the cursor is'
      },
      {
        icon: '👆',
        text: 'คลิกตรงไหนก็ได้บนบรรทัดคำสั่งเพื่อวางเคอร์เซอร์ตรงนั้น (แก้/แทรกกลางคำสั่งได้เลย ไม่ต้องกดลูกศรทีละที)',
        textEn:
          'Click anywhere on the command line to drop the cursor there — edit or insert mid-command without tapping the arrow keys'
      },
      {
        icon: '🖱️',
        text: 'ลากคลุมข้อความบนบรรทัดคำสั่งแล้วกด Backspace/Delete เพื่อลบเฉพาะส่วนที่เลือก',
        textEn:
          'Drag-select text on the command line, then press Backspace/Delete to remove just the selected part'
      }
    ]
  },
  {
    version: '1.8.1',
    title: 'ป้าย git ไปอยู่บนบรรทัด prompt (คล้าย RPROMPT ของ zsh)',
    titleEn: 'Git badge now sits on the prompt line (zsh-style RPROMPT)',
    items: [
      {
        icon: '🌿',
        text: 'ย้ายป้าย git ไปเกาะบนบรรทัด prompt ที่กำลังพิมพ์คำสั่ง (ชิดขวา คล้าย RPROMPT ของ zsh) แทนการลอยมุมซ้ายล่างที่ไปบัง output — เลื่อนตาม prompt ลงมาเรื่อยๆ ตรงบรรทัดพอดี และซ่อนเองเมื่อเข้าโปรแกรมเต็มจอ (vim/htop)',
        textEn:
          'Moved the git badge onto the active command-prompt line (right-aligned, like zsh’s RPROMPT) instead of floating in the bottom-left corner where it covered output — it now tracks the prompt line exactly and hides itself inside full-screen apps (vim/htop)'
      }
    ]
  },
  {
    version: '1.8.0',
    title: 'บอก git branch บน SSH + จำ suggestion แยกตามเซิร์ฟเวอร์',
    titleEn: 'Git branch on SSH + per-server command suggestions',
    items: [
      {
        icon: '🌿',
        text: 'เทอร์มินัล SSH โชว์ป้าย git เมื่ออยู่ในโฟลเดอร์ที่เป็น git repo — บอกชื่อ branch, จำนวน commit และจุดเตือนไฟล์ที่ยังไม่ commit (คล้าย prompt ของ zsh) อัปเดตอัตโนมัติเมื่อเปลี่ยนโฟลเดอร์',
        textEn:
          'SSH terminals now show a git badge when you’re inside a git repo — the branch name, commit count and a dot for uncommitted files (like a zsh prompt), refreshing automatically as you change folders'
      },
      {
        icon: '💡',
        text: 'คำแนะนำคำสั่ง (auto-suggestion) แยกประวัติตามเซิร์ฟเวอร์ — คำสั่งที่เคยใช้บนเซิร์ฟเวอร์หนึ่งจะไม่เด้งขึ้นมาปะปนบนอีกเซิร์ฟเวอร์ (เทอร์มินัลในเครื่องก็แยกประวัติของตัวเอง)',
        textEn:
          'Command auto-suggestions are now scoped per server — commands you ran on one server no longer show up on another (the local terminal keeps its own history too)'
      }
    ]
  },
  {
    version: '1.7.9',
    title: 'หน้าสถานะเซิร์ฟเวอร์ โชว์โปรเซสแบบ top',
    titleEn: 'Server status now lists top processes',
    items: [
      {
        icon: '📋',
        text: 'หน้าสถานะเซิร์ฟเวอร์ (สด) เพิ่มตารางโปรเซสที่กินทรัพยากร เรียงตาม CPU (คล้ายคำสั่ง top) — เห็น PID, คำสั่ง, %CPU, %MEM และ RAM ที่ใช้ อัปเดตเรียลไทม์',
        textEn:
          'The live server-status panel now lists the top resource-hungry processes, sorted by CPU (like the top command) — showing PID, command, %CPU, %MEM and RAM used, in real time'
      }
    ]
  },
  {
    version: '1.7.8',
    title: 'ดูสถานะเซิร์ฟเวอร์แบบสด + แก้ปุ่มบีบอัดไฟล์',
    titleEn: 'Live server monitor + fixed the compress button',
    items: [
      {
        icon: '📈',
        text: 'เพิ่มปุ่มดูสถานะเซิร์ฟเวอร์แบบสดในแถบเครื่องมือ (ขวาสุด) — เปิดหน้าต่างเห็น CPU, RAM, พื้นที่ดิสก์ (ใช้/เหลือ/ทั้งหมด) และความเร็วเครือข่าย อัปเดตเรียลไทม์',
        textEn:
          'Added a live server-status button in the toolbar (far right) — opens a panel showing CPU, RAM, disk space (used/free/total) and network throughput, updating in real time'
      },
      {
        icon: '🗜️',
        text: 'แก้ปุ่มบีบอัด (zip) และสร้างโฟลเดอร์ที่กดแล้วไม่มีอะไรเกิดขึ้น — ตอนนี้มีกล่องให้กรอกชื่อได้ตามปกติ',
        textEn:
          'Fixed the compress (zip) and new-folder buttons that did nothing when clicked — they now show a proper name-input box'
      }
    ]
  },
  {
    version: '1.7.7',
    title: 'ต่อผ่าน SSH agent บน Windows ได้แล้ว',
    titleEn: 'SSH agent now works on Windows',
    items: [
      {
        icon: '🔑',
        text: 'แก้การเชื่อมต่อแบบ SSH agent บน Windows — เดิมชี้ไป Pageant (ของ PuTTY) เสมอ ทำให้คนที่ใช้ OpenSSH agent (ตัวในตัวของ Windows) ต่อไม่ติด ตอนนี้เลือกให้ถูกตามที่เปิดใช้อยู่จริง',
        textEn:
          'Fixed SSH agent connections on Windows — it always targeted Pageant (PuTTY) before, so users of the built-in OpenSSH agent couldn’t connect. It now picks whichever agent is actually running'
      }
    ]
  },
  {
    version: '1.7.6',
    title: 'จัดการข้อผิดพลาดให้เป็นมิตร ไม่เด้ง dialog แดง',
    titleEn: 'Friendlier error handling — no more scary crash dialog',
    items: [
      {
        icon: '🧯',
        text: 'เชื่อมต่อ SSH ไม่สำเร็จ (รหัส/คีย์/username ผิด, timeout, หา host ไม่เจอ ฯลฯ) จะขึ้นข้อความบอกสาเหตุแบบเข้าใจง่าย แทนที่จะเด้งหน้าต่าง error สีแดงน่ากลัว',
        textEn:
          'Failed SSH connections (wrong password/key/username, timeout, host not found, etc.) now show a clear, friendly message instead of a scary red error dialog'
      },
      {
        icon: '🛟',
        text: 'ข้อผิดพลาดที่ไม่คาดคิดทุกจุดจะถูกดักไว้อย่างนุ่มนวล — แจ้งเตือนสั้น ๆ แทนการปิดแอปหรือเด้ง dialog',
        textEn:
          'Unexpected errors anywhere are now caught gracefully — a short notification instead of the app crashing or popping a dialog'
      }
    ]
  },
  {
    version: '1.7.5',
    title: 'แก้ปุ่มเลือก key / group / โมเดล กดไม่ติด',
    titleEn: 'Fix: key / group / model pickers not opening',
    items: [
      {
        icon: '🐛',
        text: 'แก้บั๊กที่กดปุ่มเลือก private key, เลือก group (หน้าเพิ่ม/แก้ไข server) และเลือกโมเดล (Settings) แล้วเมนูไม่เด้งขึ้นมา — ตอนนี้เปิดได้ปกติแล้ว',
        textEn:
          'Fixed the private key, group (add/edit server) and model (Settings) pickers not opening when clicked — they work again now'
      }
    ]
  },
  {
    version: '1.7.4',
    title: 'โมเดล AI จีน + log สด + แก้เรื่องรับส่งไฟล์',
    titleEn: 'Chinese AI models + live logs + transfer fixes',
    items: [
      {
        icon: '🤖',
        text: 'เพิ่มผู้ให้บริการ AI: OpenRouter, DeepSeek, Kimi (Moonshot), GLM (Zhipu) — และปรับหน้า Settings ให้เลือก provider จาก dropdown ก่อน แล้วค่อยแสดงรายละเอียด เลือกเป็นค่าเริ่มต้นได้เฉพาะตัวที่เชื่อมต่อแล้ว',
        textEn:
          'New AI providers: OpenRouter, DeepSeek, Kimi (Moonshot), GLM (Zhipu) — and the Settings page now picks a provider from a dropdown first, with only connected ones selectable as the default'
      },
      {
        icon: '📊',
        text: 'แถบความคืบหน้าตอนดาวน์โหลด/อัปโหลดไฟล์วิ่งจริงแล้ว (เดิมค้างที่ 0%) และแก้อาการอัปโหลดค้าง “รอคิว” ไม่ยอมเริ่ม',
        textEn:
          'Download/upload progress bars now move properly (they used to sit at 0%), and fixed uploads getting stuck on “queued” and never starting'
      },
      {
        icon: '🐳',
        text: 'ดู log ของ Docker container แบบสด (live) เลื่อนตามล่าสุดเสมอ และอ่านง่ายขึ้น (ตัดโค้ดสีที่รกออก)',
        textEn:
          'Docker container logs now stream live, always scrolled to the latest, and are cleaner to read (colour codes stripped)'
      },
      {
        icon: '📂',
        text: 'เปิดหน้าไฟล์ (SFTP) ที่โฟลเดอร์ปัจจุบันของ terminal ให้เลย ไม่ต้องกลับไป home ทุกครั้ง',
        textEn: 'The file browser (SFTP) opens at the terminal’s current folder instead of always going home'
      },
      {
        icon: '🔢',
        text: 'ย่อแถบ server แล้วยังเห็นตัวเลขจำนวน session ที่เปิดอยู่บนไอคอน',
        textEn: 'With the server bar collapsed, the icon still shows how many sessions are open'
      },
      {
        icon: '🛡️',
        text: 'ย้ายปุ่มลบ server เข้าไปในหน้าแก้ไข เพื่อกันกดพลาดจากการ์ด',
        textEn: 'Moved the delete-server button into the edit dialog so it can’t be clicked by accident from the card'
      }
    ]
  },
  {
    version: '1.7.3',
    title: 'Perms ฟรีสำหรับทุกคน ☕',
    titleEn: 'Perms is free for everyone ☕',
    items: [
      {
        icon: '💛',
        text: 'Perms เปิดให้ใช้งานฟรี และจะมีอัปเดตปรับปรุง เพิ่มฟีเจอร์ใหม่ ๆ ให้ต่อเนื่องเสมอ',
        textEn:
          'Perms is free to use, and will keep receiving improvements and new features over time'
      },
      {
        icon: '☕',
        text: 'เพิ่มปุ่ม “เลี้ยงกาแฟ” มุมขวาบน — ถ้า Perms มีประโยชน์กับคุณ จะสนับสนุนเป็นกำลังใจก็ยินดีมาก แต่ไม่จำเป็นเลย ทุกฟีเจอร์ใช้ได้ครบเหมือนเดิม',
        textEn:
          'Added a “Buy me a coffee” button in the top-right — if Perms is useful to you, your support is a lovely encouragement, but it is entirely optional and every feature stays fully available'
      },
      {
        icon: '🙏',
        text: 'ขอบคุณทุกคนที่เลือกใช้ Perms และช่วยบอกต่อ — เป็นแรงผลักดันให้พัฒนาต่อไปครับ',
        textEn:
          'Thank you to everyone using Perms and spreading the word — it truly motivates continued development'
      }
    ]
  },
  {
    version: '1.7.2',
    title: 'กด refresh แล้วงานไม่หาย + ปรับหน้าจอให้ยืดหยุ่นขึ้น',
    titleEn: 'Refresh no longer loses your work + a more flexible layout',
    items: [
      {
        icon: '🔄',
        text: 'กด refresh หรือหน้าจอสะดุด แล้ว terminal ที่เปิดไว้ไม่หายอีกต่อไป — กลับมาครบทั้ง tab และข้อความในจอ',
        textEn:
          'Refreshing (or a hiccup in the interface) no longer wipes your open terminals — tabs and their on-screen output come back'
      },
      {
        icon: '🚀',
        text: 'เปิดโปรแกรมแล้วได้ local terminal ทันที ไม่ต้องกดเปิดเอง',
        textEn: 'A local terminal is ready the moment the app opens'
      },
      {
        icon: '📊',
        text: 'ดาวน์โหลด/อัปโหลดไฟล์ เห็นความคืบหน้าใต้ชื่อไฟล์นั้นเลย และมีแจ้งเตือนเมื่อเสร็จ',
        textEn:
          'File transfers show progress right under the file itself, with a notification when they finish'
      },
      {
        icon: '↔️',
        text: 'ย่อแถบ server เหลือแค่ไอคอน และปิด/เปิดแผง AI Agent ได้ — จำไว้ให้ว่าตั้งไว้แบบไหน',
        textEn:
          'Collapse the server bar to icons and hide or show the AI Agent panel — your choice is remembered'
      },
      {
        icon: '➡️',
        text: 'รับคำแนะนำคำสั่งด้วยลูกศรขวาได้แล้ว นอกเหนือจาก Tab',
        textEn: 'Accept a command suggestion with the right arrow key as well as Tab'
      },
      {
        icon: '☑️',
        text: 'ไฟล์บนเซิร์ฟเวอร์: เลือกทั้งหมดในโฟลเดอร์ทีเดียว (ใช้บีบอัด/ดาวน์โหลดทั้ง dir) และคัดลอก path ปัจจุบันได้',
        textEn:
          'Server files: select everything in a folder at once (to zip or download the whole directory), and copy the current path'
      },
      {
        icon: '📦',
        text: 'Docker: ย่อ compose stack ได้ ตอนย่อจะสรุปให้เห็นว่ามีกี่ตัวที่ยังทำงานอยู่',
        textEn:
          'Docker: collapse a compose stack — collapsed stacks still show how many containers are running'
      }
    ]
  },
  {
    version: '1.7.1',
    title: 'ปรับหน้าตาให้อ่านง่ายขึ้น',
    titleEn: 'Easier on the eyes',
    items: [
      {
        icon: '⚙️',
        text: 'เปลี่ยนไอคอนปุ่มจัดการ service — เดิมเป็นสัญลักษณ์ปิดเครื่อง ดูน่ากลัวเกินจริง',
        textEn:
          'New icon for the service button — the old power symbol looked more alarming than it should'
      },
      {
        icon: '💬',
        text: 'คำอธิบายปุ่ม (tooltip) ขึ้นเร็วขึ้นมาก ตัวใหญ่ขึ้น มีลูกศรชี้ที่ปุ่ม และเลื่อนไปปุ่มถัดไปแล้วขึ้นทันทีไม่ต้องรอใหม่',
        textEn:
          'Tooltips appear far faster and larger, point at the button they describe, and follow instantly as you move between buttons'
      },
      {
        icon: '⌨️',
        text: 'คีย์ลัดแยกออกมาแสดงเป็นปุ่มในคำอธิบาย เช่น ค้นหา ⌘F อ่านง่ายกว่าเดิม',
        textEn: 'Keyboard shortcuts now show as a key badge in the tooltip, e.g. Search ⌘F'
      }
    ]
  },
  {
    version: '1.7.0',
    title: 'ปลอดภัยขึ้นทั้งระบบ — ตรวจตัวตนเซิร์ฟเวอร์ · ย้อนไฟล์ได้ · อุโมงค์ SSH',
    titleEn: 'Safer end to end — server identity, file rollback, SSH tunnels',
    items: [
      {
        icon: '🔑',
        text: 'ตรวจลายนิ้วมือเซิร์ฟเวอร์ (host key) ทุกครั้งที่เชื่อมต่อ — ครั้งแรกให้ยืนยันเอง ถ้าวันหลังลายนิ้วมือเปลี่ยนจะหยุดทันทีพร้อมเตือนว่าอาจโดนดักกลางทาง',
        textEn:
          'Verifies the server host key on every connection — you confirm it once, and if it ever changes the connection stops with a man-in-the-middle warning'
      },
      {
        icon: '🕘',
        text: 'แก้ไฟล์แล้วย้อนกลับได้ — เก็บสำเนาให้อัตโนมัติก่อนบันทึกทุกครั้ง (เก็บ 20 เวอร์ชันล่าสุดต่อไฟล์) ดูความต่างแบบทีละบรรทัดแล้วกดย้อนกลับได้',
        textEn:
          'Every save keeps a snapshot first (last 20 per file) — view a line-by-line diff and roll back to any of them'
      },
      {
        icon: '🛡️',
        text: 'ตัวกรองคำสั่ง AI: ตั้งรูปแบบที่ห้ามรันเอง จำกัดจำนวนคำสั่งต่อรอบ และก่อนอนุมัติจะเห็นครบว่าจะรันอะไร ที่เครื่องไหน ด้วยเครื่องมืออะไร และทำไมถึงถาม',
        textEn:
          'AI command guard: define patterns to block, cap commands per run, and see exactly what will run, on which machine, with which tool, and why you are being asked — before you approve'
      },
      {
        icon: '📦',
        text: 'รับส่งไฟล์ทนเน็ตสะดุด — โอนต่อจากจุดเดิมได้ ตรวจ sha256 ว่าไฟล์ถึงครบจริง และมีคิวที่ลองใหม่ให้เองเมื่อหลุด',
        textEn:
          'Resilient transfers — resume from where they stopped, verify sha256 on arrival, and an automatic retry queue when the link drops'
      },
      {
        icon: '🔀',
        text: 'อุโมงค์ SSH (port forward) ทั้งแบบ local และ remote — ต่อฐานข้อมูลหลัง firewall ได้จากเครื่องเราโดยตรง',
        textEn:
          'SSH tunnels (local and remote port forwarding) — reach a database behind a firewall straight from your machine'
      },
      {
        icon: '⚙️',
        text: 'จัดการ service ของ systemd: เริ่ม/หยุด/รีสตาร์ท และอ่าน log จาก journalctl ได้ในตัว ตัวที่พังจะถูกดันขึ้นบนสุด',
        textEn:
          'Manage systemd services — start/stop/restart and read journalctl logs in-app, with failed units sorted to the top'
      }
    ]
  },
  {
    version: '1.6.0',
    title: 'สลับภาษา ไทย/อังกฤษ + SFTP ทำงานเป็นชุดได้',
    titleEn: 'Thai/English switcher + batch SFTP',
    items: [
      {
        icon: '🌐',
        text: 'สลับภาษา ไทย ⇄ English ได้ทั้งโปรแกรมจาก Settings — รวมถึงหน้านี้ด้วย',
        textEn: 'Switch the whole app between Thai and English from Settings — including this page'
      },
      {
        icon: '🗜️',
        text: 'SFTP บีบอัด/แตกไฟล์บนเซิร์ฟเวอร์ได้ (zip · tar.gz · tgz · tar) โดยไม่ต้องพิมพ์คำสั่งเอง',
        textEn: 'Compress and extract archives on the server (zip · tar.gz · tgz · tar) without typing a command'
      },
      {
        icon: '📥',
        text: 'เลือกหลายไฟล์ดาวน์โหลดพร้อมกัน หรือดาวน์โหลดทั้งโฟลเดอร์ในครั้งเดียว',
        textEn: 'Select multiple files to download at once, or grab an entire folder in one go'
      },
      {
        icon: '🧠',
        text: 'คำแนะนำคำสั่งฉลาดขึ้น — เรียงตามความถี่ + ใช้ล่าสุด และดันคำสั่งของ server เครื่องนั้นขึ้นก่อน',
        textEn:
          'Smarter command suggestions — ranked by how often and how recently you use them, with this server’s own commands first'
      }
    ]
  },
  {
    version: '1.5.0',
    title: 'จัดการ Docker container บนเซิร์ฟเวอร์',
    titleEn: 'Manage Docker containers on your servers',
    items: [
      {
        icon: '🐳',
        text: 'พอต่อ SSH แล้วมี container จะมีปุ่ม Docker บน toolbar — กดเปิดหน้าจัดการ container ทั้งหมด',
        textEn:
          'When an SSH session has containers, a Docker button appears in the toolbar and opens a panel with all of them'
      },
      {
        icon: '🎛️',
        text: 'สั่ง เริ่ม / หยุด / รีสตาร์ท / ดู logs / ลบ container ได้ (ปุ่มมีสีตามการกระทำ)',
        textEn: 'Start / stop / restart / view logs / remove containers — each action colour-coded'
      },
      {
        icon: '💻',
        text: 'เปิด terminal เข้า container ได้เลย (docker exec) — เปิดเป็น tab ใหม่',
        textEn: 'Open a terminal inside a container (docker exec) in a new tab'
      },
      {
        icon: '📦',
        text: 'จัดกลุ่มตาม compose stack + สั่ง เริ่ม/หยุด/รีสตาร์ท ทั้งชุดทีเดียว',
        textEn: 'Containers grouped by compose stack, with start/stop/restart for the whole stack'
      }
    ]
  },
  {
    version: '1.4.0',
    title: 'แก้ไขไฟล์บนเซิร์ฟเวอร์ได้ในตัว',
    titleEn: 'Edit files on the server, in the app',
    items: [
      {
        icon: '📝',
        text: 'แก้ไฟล์บนเซิร์ฟเวอร์ (เช่น .env) ได้เลย — เปิดจาก SFTP (ดับเบิลคลิกไฟล์ หรือปุ่มดินสอ) แล้วบันทึกด้วย ⌘S',
        textEn:
          'Edit server files such as .env — open from SFTP (double-click or the pencil button) and save with ⌘S'
      },
      {
        icon: '🎨',
        text: 'Editor มี syntax highlight ตามชนิดไฟล์ (.env / .json / .yml / .sh / Dockerfile / nginx / …) และ ⌘Z ย้อน · ⇧⌘Z ทำซ้ำ',
        textEn:
          'Syntax highlighting by file type (.env / .json / .yml / .sh / Dockerfile / nginx / …) plus ⌘Z undo · ⇧⌘Z redo'
      },
      {
        icon: '🔒',
        text: 'บันทึกแบบปลอดภัย: atomic write (เน็ตหลุดไฟล์ไม่พัง) · คงสิทธิ์ไฟล์เดิม · เตือนถ้าไฟล์ถูกแก้ซ้อนบนเซิร์ฟเวอร์ · กันไฟล์ไบนารี/ใหญ่เกิน · ไม่ส่งเนื้อหาไป AI',
        textEn:
          'Safe saving: atomic writes (a dropped connection can’t corrupt the file) · original permissions kept · warns if the file changed on the server · blocks binary/oversized files · contents never sent to the AI'
      },
      {
        icon: '📜',
        text: 'กดเลขเวอร์ชันใต้ Settings เพื่อดู changelog ครบทุกเวอร์ชันในที่เดียว',
        textEn: 'Click the version number under Settings to read the full changelog in one place'
      }
    ]
  },
  {
    version: '1.3.0',
    title: 'รับส่งไฟล์ SFTP + ผู้ช่วย AI ฉลาดและปลอดภัยขึ้น',
    titleEn: 'SFTP file transfer + a smarter, safer AI assistant',
    items: [
      {
        icon: '📁',
        text: 'SFTP: เปิด/อัปโหลด/ดาวน์โหลดไฟล์บนเซิร์ฟเวอร์ พร้อมแถบความคืบหน้า — กดปุ่มโฟลเดอร์บน toolbar ของ terminal SSH',
        textEn:
          'SFTP: browse, upload and download server files with a progress bar — via the folder button in an SSH terminal’s toolbar'
      },
      {
        icon: '✨',
        text: '“ถาม AI ว่าทำไมพัง” คลิกเดียว — ส่งคำสั่ง + ผลลัพธ์ล่าสุดให้ AI ช่วยหาสาเหตุและวิธีแก้',
        textEn:
          '“Ask AI why it failed” in one click — sends the last command and its output for a diagnosis and a fix'
      },
      {
        icon: '🔒',
        text: 'กรองความลับ (API key / password / token) อัตโนมัติก่อนส่งข้อความให้ AI',
        textEn: 'Secrets (API keys / passwords / tokens) are redacted automatically before anything reaches the AI'
      },
      {
        icon: '🛡️',
        text: 'โหมด Agentic จะถามยืนยันก่อนรันคำสั่งอันตราย (rm -rf, mkfs, dd, ฯลฯ)',
        textEn: 'Agentic mode asks for confirmation before running destructive commands (rm -rf, mkfs, dd, …)'
      },
      {
        icon: '📐',
        text: 'การ์ด server กระชับขึ้น และจัดกลุ่มให้เห็นลำดับชั้นชัดเจนขึ้น',
        textEn: 'More compact server cards, with clearer group hierarchy'
      }
    ]
  },
  {
    version: '1.2.1',
    title: 'แก้ไอคอนแอปใน Dock',
    titleEn: 'Dock icon fix',
    items: [
      {
        icon: '🎨',
        text: 'ไอคอนแอปใน Dock (macOS) ไม่ใหญ่เกินอีกต่อไป — ปรับขนาดตามสเปกของ Apple',
        textEn: 'The macOS Dock icon is no longer oversized — resized to Apple’s icon grid'
      }
    ]
  },
  {
    version: '1.2.0',
    title: 'จัดกลุ่ม + อัปเดตอัตโนมัติ',
    titleEn: 'Grouping + automatic updates',
    items: [
      {
        icon: '🗂️',
        text: 'ลากจัดลำดับกลุ่ม server ได้',
        textEn: 'Drag to reorder server groups'
      },
      {
        icon: '🔄',
        text: 'ตรวจอัปเดตอัตโนมัติทุก 30 นาที + ปุ่มตรวจเองใน Settings',
        textEn: 'Checks for updates every 30 minutes, plus a manual check button in Settings'
      },
      {
        icon: '👻',
        text: 'คำแนะนำคำสั่งแบบ inline (กด Tab รับ) และโฟกัส console อัตโนมัติเมื่อเปิด session',
        textEn:
          'Inline command suggestions (press Tab to accept) and the console focuses itself when a session opens'
      }
    ]
  },
  {
    version: '1.1.1',
    title: 'Terminal เจอทุกคำสั่งเหมือนปกติ',
    titleEn: 'The terminal finds every command',
    items: [
      {
        icon: '🐳',
        text: 'local terminal หา docker / brew / node (nvm) เจอแล้ว — เปิดเป็น login shell ได้ PATH ครบเหมือน Terminal จริง',
        textEn:
          'Local terminals now find docker / brew / node (nvm) — they start as a login shell, so the PATH matches your real terminal'
      }
    ]
  },
  {
    version: '1.1.0',
    title: 'Runbook แบบมีช่องกรอก + ปรับ AI ต่อ session',
    titleEn: 'Runbooks with inputs + per-session AI settings',
    items: [
      {
        icon: '🧩',
        text: 'Runbook ใส่ตัวแปร {{param}} ได้ พอรันมีฟอร์มให้กรอก + จำค่าล่าสุด',
        textEn: 'Runbooks accept {{param}} placeholders — a form asks for the values and remembers the last ones'
      },
      {
        icon: '🖱️',
        text: 'คลิก server ครั้งเดียว = ไป tab ล่าสุด · ดับเบิลคลิก = เปิด tab ใหม่',
        textEn: 'Single-click a server to jump to its latest tab · double-click to open a new one'
      },
      {
        icon: '🤖',
        text: 'AI จำ mode/provider/model แยกต่อ session และรู้ว่าอยู่ local หรือ SSH ตั้งแต่เปิด',
        textEn:
          'The AI keeps mode/provider/model per session, and knows whether it is on a local or SSH session from the start'
      },
      {
        icon: '🔗',
        text: 'คลิกลิงก์ใน output เปิดด้วย browser ได้',
        textEn: 'Links in the output open in your browser'
      }
    ]
  },
  {
    version: '1.0.0',
    title: 'เปิดตัว Perms',
    titleEn: 'Introducing Perms',
    items: [
      {
        icon: '🔐',
        text: 'จัดการ SSH server ครบทุกวิธี auth (password / private key / agent / jump host) + จัดกลุ่มได้',
        textEn:
          'Manage SSH servers with every auth method (password / private key / agent / jump host), organised in groups'
      },
      {
        icon: '🖥️',
        text: 'Terminal ทั้ง local และ SSH เปิดพร้อมกันหลาย tab',
        textEn: 'Local and SSH terminals, several tabs at once'
      },
      {
        icon: '🤖',
        text: 'AI agent ในตัว (OpenAI / Anthropic / Google) 3 โหมด: แนะนำ · อนุมัติก่อนรัน · agentic',
        textEn:
          'Built-in AI agent (OpenAI / Anthropic / Google) in 3 modes: suggest · approve before running · agentic'
      },
      {
        icon: '📚',
        text: 'คลังความรู้ (AI จำสิ่งที่สอน) + Runbooks + ประวัติคำสั่ง',
        textEn: 'Knowledge base (the AI remembers what you teach it), runbooks and command history'
      },
      {
        icon: '🔒',
        text: 'เก็บ API key/ความลับเข้ารหัสในเครื่องด้วย Keychain · ทำงาน offline ข้อมูลอยู่ในเครื่องล้วน',
        textEn:
          'API keys and secrets encrypted locally with the system keychain · works offline, data never leaves your machine'
      }
    ]
  }
]

function cmpSemver(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  return 0
}

/**
 * entry ที่ควรโชว์: ถ้าไม่มี changelog ของ current → ไม่โชว์
 * ถ้ายังไม่เคยเห็น version ใด (lastSeen=null) → โชว์เฉพาะ current
 * ถ้าเคยเห็นแล้ว → โชว์ทุก version ที่ใหม่กว่า lastSeen และไม่เกิน current
 */
export function whatsNewFor(lastSeen: string | null, current: string): ChangelogEntry[] {
  if (!CHANGELOG.some((e) => e.version === current)) return []
  if (!lastSeen) return CHANGELOG.filter((e) => e.version === current)
  if (lastSeen === current) return []
  return CHANGELOG.filter(
    (e) => cmpSemver(e.version, lastSeen) > 0 && cmpSemver(e.version, current) <= 0
  )
}
