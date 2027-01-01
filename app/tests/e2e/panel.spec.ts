import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../..')
const outDir = path.join(root, 'test-results', 'capturas')

async function ventanaPanel(app: ElectronApplication): Promise<Page> {
  await app.firstWindow()
  const deadline = Date.now() + 45_000
  let encontrada: Page | undefined
  while (!encontrada && Date.now() < deadline) {
    encontrada = app.windows().find((w) => w.url().includes('panel'))
    if (!encontrada) await new Promise((r) => setTimeout(r, 250))
  }
  if (!encontrada) {
    throw new Error(`Sin panel. Ventanas: ${app.windows().map((w) => w.url()).join(' | ')}`)
  }
  await encontrada.waitForLoadState('domcontentloaded')
  await encontrada.waitForSelector('[data-testid="panel"]', { timeout: 20_000 })
  await encontrada.waitForFunction(() => document.documentElement.dataset.panelListo === '1', null, {
    timeout: 20_000,
  })
  // Fresh profile: the first-run wizard covers the panel. Mark it done and reload so it does not open.
  const hecho = await encontrada.evaluate(async () => (await window.lexa.getPrefs()).arranqueHecho)
  if (!hecho) {
    await encontrada.evaluate(() => window.lexa.setPrefs({ arranqueHecho: true }))
    await encontrada.reload()
    await encontrada.waitForSelector('[data-testid="panel"]', { timeout: 20_000 })
    await encontrada.waitForFunction(() => document.documentElement.dataset.panelListo === '1', null, {
      timeout: 20_000,
    })
  }
  await expect(encontrada.getByTestId('arranque')).toHaveCount(0)
  return encontrada
}

async function resize(app: ElectronApplication, page: Page, width: number, height: number): Promise<void> {
  const bwin = await app.browserWindow(page)
  await bwin.evaluate((win, size: { width: number; height: number }) => {
    win.setSize(size.width, size.height)
    win.center()
  }, { width, height })
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(200)
}

async function setTema(page: Page, tema: 'claro' | 'oscuro'): Promise<void> {
  await page.evaluate(async (t) => {
    await window.lexa.setTema(t)
    document.documentElement.classList.toggle('tema-oscuro', t === 'oscuro')
  }, tema)
  await page.waitForTimeout(150)
}

async function shot(page: Page, nombre: string): Promise<void> {
  mkdirSync(outDir, { recursive: true })
  await page.screenshot({ path: path.join(outDir, nombre) })
}

const SECCIONES = [
  { nav: 'inicio', testid: 'saludo', tag: 'inicio' },
  { nav: 'lexa', testid: 'heroe-lexa', tag: 'lexa' },
  { nav: 'agenda', testid: 'franja-agenda', tag: 'agenda' },
  { nav: 'grabaciones', testid: 'heroe-grabar', tag: 'grabaciones' },
  { nav: 'dictado', testid: 'buscar', tag: 'dictado' },
  { nav: 'ajustes', testid: 'ajustes', tag: 'ajustes' },
] as const

test.describe('panel capturas', () => {
  let app: ElectronApplication
  let page: Page

  test.beforeAll(async () => {
    mkdirSync(outDir, { recursive: true })
    app = await electron.launch({
      args: [path.join(root, 'dist-electron/main/index.js')],
      env: {
        ...process.env,
        LEXA_FAKE_ASR: '1',
        LEXA_E2E_PANEL: '1',
        LEXA_IDIOMA: 'es',
      },
      cwd: root,
    })
    page = await ventanaPanel(app)
  })

  test.afterAll(async () => {
    await app?.close()
  })

  test('sin menú nativo y con las 5 secciones de nav', async () => {
    const sinMenu = await app.evaluate(async ({ Menu }) => Menu.getApplicationMenu() === null)
    expect(sinMenu).toBe(true)

    const bwin = await app.browserWindow(page)
    const titulo = await bwin.evaluate((win) => win.getTitle())
    expect(titulo).toBe('Lexa Agent')

    for (const id of ['inicio', 'lexa', 'agenda', 'grabaciones', 'dictado', 'ajustes'] as const) {
      await expect(page.getByTestId(`nav-${id}`)).toBeVisible()
    }
    await expect(page.getByTestId('marca')).toHaveText('Lexa Agent')
    await expect(page.getByTestId('uso-gasto')).toBeVisible()
  })

  test('capturas Inicio Lexa Agenda Tareas Grabaciones Dictado Ajustes claro/oscuro', async () => {
    await expect(page.getByTestId('panel')).toBeVisible()

    const sizes = [
      { w: 1920, h: 1080, tag: '1920x1080' },
      { w: 1600, h: 900, tag: '1600x900' },
    ] as const

    for (const sec of SECCIONES) {
      for (const tema of ['claro', 'oscuro'] as const) {
        await setTema(page, tema)
        await page.getByTestId(`nav-${sec.nav}`).click()
        await expect(page.getByTestId(sec.testid)).toBeVisible({ timeout: 15_000 })
        if (sec.nav === 'agenda') {
          await page.getByRole('button', { name: 'Tareas' }).click()
          await expect(page.getByTestId('lista-tareas')).toBeVisible()
          for (const s of sizes) {
            await resize(app, page, s.w, s.h)
            await shot(page, `panel-tareas-${tema}-${s.tag}.png`)
          }
          await page.getByRole('button', { name: 'Calendario' }).click()
          await expect(page.getByTestId('agenda-cuerpo')).toBeVisible()
        }
        if (sec.nav === 'ajustes') {
          await page.getByRole('button', { name: 'Conexiones' }).click()
          await expect(page.getByTestId('ajustes-claves')).toBeVisible()
        }
        for (const s of sizes) {
          await resize(app, page, s.w, s.h)
          await shot(page, `panel-${sec.tag}-${tema}-${s.tag}.png`)
        }
      }
    }
  })
})

for (const sec of SECCIONES) {
  test.describe(`e2e sección ${sec.tag}`, () => {
    let app: ElectronApplication
    let page: Page
    const errores: string[] = []

    test.beforeAll(async () => {
      app = await electron.launch({
        args: [path.join(root, 'dist-electron/main/index.js')],
        env: {
          ...process.env,
          LEXA_FAKE_ASR: '1',
          LEXA_E2E_PANEL: '1',
          LEXA_IDIOMA: 'es',
        },
        cwd: root,
      })
      page = await ventanaPanel(app)
      page.on('pageerror', (err) => errores.push(String(err)))
      page.on('console', (msg) => {
        if (msg.type() === 'error') errores.push(msg.text())
      })
    })

    test.afterAll(async () => {
      await app?.close()
    })

    test(`carga ${sec.tag} sin errores de consola`, async () => {
      errores.length = 0
      await page.getByTestId(`nav-${sec.nav}`).click()
      await expect(page.getByTestId(sec.testid)).toBeVisible({ timeout: 15_000 })
      await page.waitForTimeout(400)
      const graves = errores.filter(
        (e) => !/DevTools|Autofill|Electron Security Warning/i.test(e),
      )
      expect(graves).toEqual([])
    })
  })
}
