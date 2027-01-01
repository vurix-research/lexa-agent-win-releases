import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../..')

test.describe('smoke píldora', () => {
  let app: ElectronApplication
  let page: Page

  test.beforeAll(async () => {
    process.env.LEXA_FAKE_ASR = '1'
    process.env.LEXA_DEV_PILDORA = '1'
    app = await electron.launch({
      args: [path.join(root, 'dist-electron/main/index.js')],
      env: {
        ...process.env,
        LEXA_FAKE_ASR: '1',
        LEXA_DEV_PILDORA: '1',
        // No abrir panel en smoke de píldora
        LEXA_E2E_PANEL: '',
        LEXA_DEV_PANEL: '',
      },
      cwd: root,
    })
    // Hay varias ventanas (panel y píldora): se elige la píldora por su URL.
    await app.firstWindow()
    const deadline = Date.now() + 30_000
    let encontrada: Page | undefined
    while (!encontrada && Date.now() < deadline) {
      encontrada = app.windows().find((w) => w.url().includes('pildora'))
      if (!encontrada) await new Promise((r) => setTimeout(r, 250))
    }
    if (!encontrada) {
      throw new Error(`Sin ventana de píldora. Ventanas: ${app.windows().map((w) => w.url()).join(' | ')}`)
    }
    page = encontrada
    await page.waitForLoadState('domcontentloaded')
  })

  test.afterAll(async () => {
    await app?.close()
  })

  test('muestra la píldora de vidrio y captura', async () => {
    const pildora = page.getByTestId('pildora')
    await expect(pildora).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('titulo')).toBeVisible()
    const outDir = path.join(root, 'test-results', 'capturas')
    mkdirSync(outDir, { recursive: true })
    await page.screenshot({
      path: path.join(outDir, 'pildora.png'),
      omitBackground: true,
    })
  })
})
