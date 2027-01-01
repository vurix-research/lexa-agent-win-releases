/** Inicio en la app real, con un perfil vacío: cada botón hace lo suyo y lo elegido se recuerda. */
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import path from 'node:path'
import os from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

test.describe('Inicio', () => {
  let app: ElectronApplication
  let page: Page
  let perfil = ''
  const recargar = async () => {
    await page.reload()
    await page.waitForFunction(() => document.documentElement.dataset.panelListo === '1')
  }

  test.beforeAll(async () => {
    perfil = mkdtempSync(path.join(os.tmpdir(), 'lexa-inicio-'))
    app = await electron.launch({
      args: [path.join(root, 'dist-electron/main/index.js'), '--password-store=basic'],
      env: { ...process.env, LEXA_FAKE_ASR: '1', LEXA_E2E_PANEL: '1', LEXA_IDIOMA: 'es', LEXA_E2E_PERFIL: perfil },
      cwd: root,
    })
    await app.firstWindow()
    await expect.poll(() => app.windows().some((w) => w.url().includes('panel')), { timeout: 30_000 }).toBe(true)
    page = app.windows().find((w) => w.url().includes('panel'))!
    await page.waitForFunction(() => document.documentElement.dataset.panelListo === '1')
    await page.evaluate(() => window.lexa.setPrefs({ arranqueHecho: true }))
    await recargar()
  })

  test.afterAll(async () => {
    await app?.close()
    rmSync(perfil, { recursive: true, force: true })
  })

  test('crear una tarea, marcarla hecha y ver el número del día', async () => {
    await page.getByTestId('hacer-tarea').fill('Pagar la luz hoy')
    await page.getByTestId('hacer-tarea').press('Enter')
    await expect(page.getByTestId('tareas').getByText('Pagar la luz')).toBeVisible()
    await expect(page.getByTestId('kpi-hechas')).toContainText('de 1 del día')
    await page.locator('[data-check-tarea]').click()
    await expect(page.getByTestId('kpi-hechas').locator('.numero')).toHaveText('1')
    await expect(page.getByTestId('tareas')).toContainText('Todo al día')
  })

  test('el período elegido y «Primeros pasos» oculto se recuerdan', async () => {
    await page.locator('[data-periodo="mes"]').click()
    await expect(page.getByTestId('kpi-dictado')).toContainText('este mes')
    await page.getByTestId('pasos-ocultar').click()
    await expect(page.getByTestId('primeros-pasos')).toHaveCount(0)
    await recargar()
    await expect(page.locator('[data-periodo="mes"]')).toHaveClass(/activo/)
    await expect(page.getByTestId('primeros-pasos')).toHaveCount(0)
  })

  test('«Agregar evento» deja el campo listo y «Buscar» abre el buscador', async () => {
    await page.getByTestId('inicio-agregar-evento').click()
    await expect(page.getByTestId('hacer-texto')).toHaveValue('Agendá ')
    await expect(page.getByTestId('hacer-texto')).toBeFocused()
    await page.getByTestId('inicio-buscar').click()
    await expect(page.getByTestId('buscar-global-input')).toBeVisible()
    await page.keyboard.press('Escape')
  })

  test('«Ver todas» lleva a Tareas y el estado lleva a arreglar lo que falta', async () => {
    await page.getByTestId('ver-tareas').click()
    await expect(page.getByTestId('lista-tareas')).toBeVisible()
    await page.getByTestId('nav-inicio').click()
    await page.getByTestId('salud-arreglar').click()
    await expect(page.getByTestId('arranque').or(page.getByTestId('conexiones-slot')).first()).toBeVisible()
  })
})
