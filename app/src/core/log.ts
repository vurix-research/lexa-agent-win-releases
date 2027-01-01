/** Log local sin claves ni textos dictados. */
import { promises as fs } from 'node:fs'
import path from 'node:path'

const SECRET_RE =
  /(sk-or-[a-zA-Z0-9_-]+|sk-ant-[a-zA-Z0-9_-]+|sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|gsk_[a-zA-Z0-9_-]+|api[_-]?key\s*[:=]\s*\S+|Bearer\s+\S+|LEXA_ANTHROPIC_KEY|LEXA_IA_KEY|GROQ_API_KEY)/gi

export function sanitizarLog(msg: string): string {
  return String(msg).replace(SECRET_RE, '[redacted]')
}

export async function appendLog(logPath: string, level: string, msg: string): Promise<void> {
  const line = `${new Date().toISOString()}\t${level}\t${sanitizarLog(msg)}\n`
  try {
    await fs.mkdir(path.dirname(logPath), { recursive: true })
    await fs.appendFile(logPath, line, 'utf8')
  } catch {
    /* no bloquear la app por el log */
  }
}
