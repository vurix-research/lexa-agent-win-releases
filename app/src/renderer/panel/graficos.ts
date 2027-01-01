/**
 * Gráficos SVG/Canvas portados de flow_lexa.dibujo (colores y proporciones).
 */


import { T, localeIntl } from '../../core/textos'

const oscuro = (): boolean => document.documentElement.classList.contains('tema-oscuro')

/** Lavanda del logo: #2A2145 en claro, #CDBEFA en oscuro (dibujo._acento). */
function acento(): string {
  return oscuro() ? '#CDBEFA' : '#2A2145'
}

function tinta(): string {
  return oscuro() ? '#f2f2f7' : '#1d1d1f'
}

/** Gris base de barras y celdas (dibujo._gris). */
function gris(): string {
  return oscuro() ? '#6b7380' : '#b3b8c4'
}

/** Lavanda apagada: lo que acompaña en un gráfico. Lo de hoy y el pico van con el acento pleno (Linux _lavanda). */
function lavanda(): string {
  return oscuro() ? 'rgba(205,190,250,0.34)' : 'rgba(111,100,214,0.36)'
}

function vela(a: number): string {
  return oscuro() ? `rgba(255,255,255,${a})` : `rgba(16,18,27,${a})`
}

/** Logo oficial: Nudo de hilos lavanda (dibujo.pintar_nudo), sin fondo. `tam` es el diámetro aproximado. */
export function svgNudo(tam = 34, lienzo = 0): string {
  const s = lienzo || tam + 4
  const cx = s / 2
  const cy = s / 2
  const r = tam / 2
  const lav: [number, number, number] = [111, 100, 214]
  const lavClaro: [number, number, number] = [205, 190, 250]
  const a: [number, number, number] = oscuro() ? lavClaro : [lav[0] * 0.62, lav[1] * 0.62, lav[2] * 0.62]
  const k = r / 1.47
  const hilos = r > 30 ? 27 : 12
  let paths = ''
  for (let h = 0; h < hilos; h++) {
    const u = h / hilos
    const of = u * 2 * Math.PI
    const col = a.map((c, i) => Math.round(c + (lav[i]! - c) * u))
    let d = ''
    for (let i = 0; i <= 150; i++) {
      const t = (i / 150) * 2 * Math.PI
      const q = 0.86 + 0.38 * Math.cos(3 * t) + 0.23 * Math.cos(of + t * 3)
      const x = cx + q * Math.cos(2 * t) * k
      const y = cy + q * Math.sin(2 * t) * k
      d += `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`
    }
    paths += `<path d="${d}" stroke="rgb(${col[0]},${col[1]},${col[2]})" stroke-opacity="0.55"/>`
  }
  return `<svg class="nudo" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" fill="none" stroke-width="${Math.max(0.5, r * 0.012).toFixed(2)}" aria-hidden="true">${paths}</svg>`
}

/** El Nudo grande de la página Lexa (esfera_viva): quieto en reposo, gira lento mientras escucha. */
export function svgEsferaViva(tam = 82, estado = 'activo'): string {
  const viva = estado === 'escuchando' ? ' esfera-viva-activa' : ''
  return `<span class="esfera-viva${viva}" data-testid="esfera-viva">${svgNudo(tam, Math.round(tam * 1.3))}</span>`
}

/**
 * Gráficos dibujados a tamaño real (como los DrawingArea de dibujo.py): el host lleva
 * data-grafico y un JSON; montarGraficos() los pinta con el ancho que tengan y los repinta al cambiar.
 */
export function hostSpark(serie: number[], alto = 36, testid = 'spark'): string {
  return `<div class="grafico-host grafico-spark grafico-entra" data-grafico="spark" data-testid="${testid}" data-alto="${alto}" data-serie='${JSON.stringify(serie.length ? serie : [0])}' style="height:${alto}px"></div>`
}

export function hostBarrasSemana(porDia: Array<[string, number]>, alto = 120): string {
  return `<div class="grafico-host grafico-semana grafico-entra" data-grafico="semana" data-testid="chart-semana" data-alto="${alto}" data-serie='${JSON.stringify(porDia)}' style="min-height:${alto}px"></div>`
}


function pintarSpark(host: HTMLElement): void {
  const vals = (JSON.parse(host.dataset.serie || '[0]') as number[]).map((v) => Number(v) || 0)
  const w = host.clientWidth
  const h = Number(host.dataset.alto || 36)
  if (w <= 0) return
  const n = vals.length
  const tope = Math.max(1, ...vals)
  const paso = (w - 12) / Math.max(n - 1, 1)
  const pts = vals.map((v, i) => [6 + i * paso, h - 6 - ((h - 14) * v) / tope] as const)
  const curva = (from: number): string => {
    let d = ''
    for (let i = from; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i]!
      const [x1, y1] = pts[i + 1]!
      const mx = (x0 + x1) / 2
      d += ` C${mx.toFixed(1)},${y0.toFixed(1)} ${mx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`
    }
    return d
  }
  // Con menos de 40 px la línea es un garabato.
  if (n < 2 || w < 40) {
    host.innerHTML = ''
    return
  }
  const id = `sp-${Math.random().toString(36).slice(2, 7)}`
  const c = acento()
  const last = pts[n - 1]!
  host.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${h - 6}">
      <stop offset="0" stop-color="${c}" stop-opacity="0.22"/><stop offset="1" stop-color="${c}" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="M${pts[0]![0]},${h - 6} L${pts[0]![0]},${pts[0]![1].toFixed(1)}${curva(0)} L${last[0]},${h - 6} Z" fill="url(#${id})"/>
    <path d="M${pts[0]![0]},${pts[0]![1].toFixed(1)}${curva(0)}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>
    <circle class="spark-punto" cx="${last[0]}" cy="${last[1].toFixed(1)}" r="3" fill="${c}"/>
    <text class="spark-valor" fill="${tinta()}" font-size="12" font-weight="700" text-anchor="middle" visibility="hidden"></text>
  </svg>`
  const svg = host.firstElementChild as SVGElement
  const punto = svg.querySelector('.spark-punto') as SVGCircleElement
  const valor = svg.querySelector('.spark-valor') as SVGTextElement
  host.onmousemove = (ev) => {
    const x = ev.clientX - host.getBoundingClientRect().left
    const i = Math.max(0, Math.min(n - 1, Math.round((x - 6) / paso)))
    const [px, py] = pts[i]!
    punto.setAttribute('cx', String(px))
    punto.setAttribute('cy', py.toFixed(1))
    punto.setAttribute('r', '4.5')
    valor.textContent = Math.round(vals[i]!).toLocaleString(localeIntl())
    valor.setAttribute('x', String(Math.min(Math.max(px, 18), w - 18)))
    valor.setAttribute('y', String(Math.max(9, py - 11)))
    valor.setAttribute('visibility', 'visible')
  }
  host.onmouseleave = () => {
    punto.setAttribute('cx', String(last[0]))
    punto.setAttribute('cy', last[1].toFixed(1))
    punto.setAttribute('r', '3')
    valor.setAttribute('visibility', 'hidden')
  }
}

function pintarSemana(host: HTMLElement): void {
  const datos = JSON.parse(host.dataset.serie || '[]') as Array<[string, number]>
  const w = host.clientWidth
  const h = Math.max(host.clientHeight, Number(host.dataset.alto || 120))
  if (w <= 0 || !datos.length) {
    host.innerHTML = ''
    return
  }
  const mSup = 26
  const mInf = 34
  const base = h - mInf
  const util = Math.max(1, base - mSup)
  const n = datos.length
  const gap = 10
  const paso = (w - 12) / n
  const bw = Math.max(10, Math.min(36, paso - gap))
  const stub = Math.min(12, Math.max(6, util * 0.06))
  const tope = Math.max(1, ...datos.map((d) => Number(d[1]) || 0))
  const ac = acento()
  let g = ''
  datos.forEach(([iso, valor], i) => {
    const v = Number(valor) || 0
    const esHoy = i === n - 1
    const bh = v ? Math.max(stub, (util * v) / tope) : stub
    const x = 6 + i * paso + (paso - bw) / 2
    const y = base - bh
    const fill = v ? (esHoy ? ac : lavanda()) : vela(0.1)
    const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`)
    const letra = esHoy ? T.GRAF_HOY : n > 8 ? String(iso).slice(8, 10) : T.GRAF_LETRAS[(d.getDay() + 6) % 7] || ''
    const peso = esHoy ? 700 : 450
    g += `<g class="chart-bar-g">
      <rect class="chart-bar-svg" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" fill="${fill}"/>
      <text x="${(x + bw / 2).toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="${esHoy ? ac : tinta()}" fill-opacity="${esHoy ? 1 : 0.62}" font-size="16" font-weight="${peso}" class="chart-dia-svg">${letra}</text>
      ${v ? `<text x="${(x + bw / 2).toFixed(1)}" y="${Math.max(17, y - 4).toFixed(1)}" text-anchor="middle" fill="${tinta()}" font-size="14" font-weight="${peso}">${Math.round(v).toLocaleString(localeIntl())}</text>` : ''}
    </g>`
  })
  host.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${g}</svg>`
}

const PINTORES: Record<string, (h: HTMLElement) => void> = {
  spark: pintarSpark,
  semana: pintarSemana,
  horas: pintarHoras,
  heatmap: pintarHeatmap,
  linea: pintarLinea,
  apilada: pintarApilada,
}
const observador =
  typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver((entradas) => {
        for (const e of entradas) {
          const host = e.target as HTMLElement
          const w = host.clientWidth
          const hh = host.clientHeight
          if (host.dataset.ult === `${w}x${hh}`) continue
          host.dataset.ult = `${w}x${hh}`
          PINTORES[host.dataset.grafico || '']?.(host)
        }
      })
    : null

/** Pinta (y mantiene repintados) los gráficos de un contenedor. */
export function montarGraficos(raiz: ParentNode): void {
  raiz.querySelectorAll<HTMLElement>('[data-grafico]').forEach((host) => {
    PINTORES[host.dataset.grafico || '']?.(host)
    observador?.observe(host)
  })
}

/** Repinta todos los gráficos visibles (cambio de tema). */
export function repintarGraficos(): void {
  document.querySelectorAll<HTMLElement>('[data-grafico]').forEach((host) => PINTORES[host.dataset.grafico || '']?.(host))
}

export function svgBarraPedido(frac: number, color?: string): string {
  const f = Math.max(0, Math.min(1, frac))
  const col = color || tinta()
  return `<div class="barra-pedido" data-testid="barra-pedido" role="presentation">
    <div class="barra-pedido-track"></div>
    <div class="barra-pedido-lleno" style="width:${(f * 100).toFixed(1)}%;background:${col}"></div>
  </div>`
}

/** Colores que usa el código Linux para barras de logro (dibujo._verde / _acento). */
export function colorVerde(): string {
  return oscuro() ? '#78bd99' : '#1f4d36'
}
export function colorAcento(): string {
  return acento()
}

function tenue(): string {
  return oscuro() ? '#a1a1a1' : '#5f6168'
}

export function hostTiraHoras(horas: number[], alto = 41): string {
  return `<div class="grafico-host grafico-entra" data-grafico="horas" data-alto="${alto}" data-serie='${JSON.stringify(horas)}' style="height:${alto}px"></div>`
}

export function hostHeatmap(grid: number[][]): string {
  const alto = 7 * 24 + 54
  return `<div class="grafico-host grafico-entra" data-grafico="heatmap" data-testid="heatmap" data-alto="${alto}" data-serie='${JSON.stringify(grid)}' style="height:${alto}px"></div>`
}

export function hostLinea(valores: number[], etiquetas: string[], alto = 132): string {
  return `<div class="grafico-host grafico-entra" data-grafico="linea" data-testid="linea-mejora" data-alto="${alto}" data-serie='${JSON.stringify({ v: valores, e: etiquetas })}' style="height:${alto}px"></div>`
}

export function hostApilada(segs: Array<{ label: string; n: number; tono: 'acento' | 'claro' | 'gris' | 'grafito' }>): string {
  return `<div class="grafico-host barra-apilada grafico-entra" data-grafico="apilada" data-testid="barra-apilada" data-serie='${JSON.stringify(segs)}'></div>`
}


function txt(x: number, y: number, t: string, tam: number, fill: string, opts: { anchor?: string; peso?: number; centro?: boolean } = {}): string {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${tam}" fill="${fill}" font-weight="${opts.peso ?? 450}" text-anchor="${opts.anchor || 'start'}"${opts.centro ? ' dominant-baseline="central"' : ''}>${t}</text>`
}

function pintarHoras(host: HTMLElement): void {
  const vals = (JSON.parse(host.dataset.serie || '[]') as number[]).map((v) => Number(v) || 0)
  const w = host.clientWidth
  const h = Number(host.dataset.alto || 41)
  if (w <= 0 || !vals.length) return
  const n = vals.length
  const tope = Math.max(1, ...vals)
  const base = h - 20
  const util = base - 20
  const paso = (w - 12) / n
  const bw = Math.max(4, paso - 4)
  const pico = vals.indexOf(tope)
  let g = ''
  vals.forEach((v, i) => {
    const bh = Math.max(3, (util * v) / tope)
    const x = 6 + i * paso + (paso - bw) / 2
    const fill = v === 0 ? vela(0.1) : i === pico ? acento() : lavanda()
    g += `<rect x="${x.toFixed(1)}" y="${(base - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${Math.min(4, bw / 2)}" fill="${fill}"/>`
    if (i % 6 === 0) g += txt(x + bw / 2, h - 6, `${i} h`, 11, tenue(), { anchor: 'middle', centro: true })
  })
  host.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${g}</svg>`
}

function pintarHeatmap(host: HTMLElement): void {
  const grid = JSON.parse(host.dataset.serie || '[]') as number[][]
  const w = host.clientWidth
  const h = Number(host.dataset.alto || 222)
  if (w <= 0) return
  const tope = Math.max(1, ...grid.flat())
  const izq = 44
  const sup = 30
  const cw = (w - izq - 6) / 24
  const ch = 22
  let g = `<text class="heat-hint" x="${izq}" y="14" font-size="12" fill="${tenue()}">${T.GRAF_HINT}</text>`
  for (let r = 0; r < 7; r++) {
    g += txt(4, sup + r * ch + ch / 2 + 4, T.GRAF_DIAS_LARGO[r]!.slice(0, 3), 11, tenue())
    for (let c = 0; c < 24; c++) {
      const v = grid[r]?.[c] || 0
      const x = izq + c * cw + cw / 2
      const y = sup + r * ch + ch / 2
      const t = v <= 0 ? 0 : (v / tope) ** 0.7
      const fill = v <= 0 ? vela(0.07) : mixHex(gris(), acento(), t)
      const op = v <= 0 ? 1 : 0.55 + 0.45 * t
      g += `<rect class="heat-celda" data-r="${r}" data-c="${c}" x="${(x - (cw - 3) / 2).toFixed(1)}" y="${(y - (ch - 3) / 2).toFixed(1)}" width="${(cw - 3).toFixed(1)}" height="${ch - 3}" rx="4" fill="${fill}" opacity="${op.toFixed(2)}"/>`
    }
  }
  for (let c = 0; c < 24; c += 3) g += txt(izq + c * cw + 2, h - 6, `${c} h`, 11, tenue())
  host.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${g}</svg>`
  const hint = host.querySelector('.heat-hint') as SVGTextElement
  host.onmousemove = (ev) => {
    const rect = host.getBoundingClientRect()
    const c = Math.floor((ev.clientX - rect.left - izq) / cw)
    const r = Math.floor((ev.clientY - rect.top - sup) / ch)
    hint.textContent = r >= 0 && r < 7 && c >= 0 && c < 24 ? `${T.GRAF_DIAS_LARGO[r]} ${c} h: ${grid[r]?.[c] || 0} ${T.GRAF_ORDENES}` : T.GRAF_HINT
  }
  host.onmouseleave = () => {
    hint.textContent = T.GRAF_HINT
  }
}

function pintarLinea(host: HTMLElement): void {
  const d = JSON.parse(host.dataset.serie || '{}') as { v: number[]; e: string[] }
  const vals = (d.v || []).map((v) => Math.max(0, Math.min(100, Number(v) || 0)))
  const w = host.clientWidth
  const h = Number(host.dataset.alto || 132)
  const n = vals.length
  if (w <= 0 || n < 2) return
  const izq = 8
  const der = 34
  const sup = 24
  const inf = 22
  const paso = (w - izq - der) / Math.max(n - 1, 1)
  const pts = vals.map((v, i) => [izq + i * paso, sup + (h - sup - inf) * (1 - v / 100)] as const)
  const ym = sup + (h - sup - inf) * (1 - 80 / 100)
  const curva = pts
    .slice(0, -1)
    .map(([x0, y0], i) => {
      const [x1, y1] = pts[i + 1]!
      const mx = (x0 + x1) / 2
      return ` C${mx.toFixed(1)},${y0.toFixed(1)} ${mx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`
    })
    .join('')
  const ult = pts[n - 1]!
  const id = `ln-${Math.random().toString(36).slice(2, 6)}`
  const ac = acento()
  let g = `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${sup}" x2="0" y2="${h - inf}"><stop offset="0" stop-color="${gris()}" stop-opacity="0.45"/><stop offset="1" stop-color="${gris()}" stop-opacity="0"/></linearGradient></defs>`
  g += `<line x1="8" y1="${ym.toFixed(1)}" x2="${w - 30}" y2="${ym.toFixed(1)}" stroke="${vela(0.22)}" stroke-dasharray="3 4"/>`
  g += `<line x1="8" y1="${h - inf}" x2="${w - 34}" y2="${h - inf}" stroke="${vela(0.1)}"/>`
  g += txt(w - 15, ym, '80 %', 11, tenue(), { anchor: 'middle', centro: true })
  g += `<path d="M${pts[0]![0]},${h - inf} L${pts[0]![0]},${pts[0]![1].toFixed(1)}${curva} L${ult[0]},${h - inf} Z" fill="url(#${id})"/>`
  g += `<path d="M${pts[0]![0]},${pts[0]![1].toFixed(1)}${curva}" fill="none" stroke="${ac}" stroke-width="2" stroke-linecap="round"/>`
  g += `<circle class="lin-halo" cx="${ult[0]}" cy="${ult[1].toFixed(1)}" r="6.5" fill="${ac}" fill-opacity="0.18"/><circle class="lin-punto" cx="${ult[0]}" cy="${ult[1].toFixed(1)}" r="3.6" fill="${ac}"/>`
  g += `<text class="lin-valor" x="${Math.min(Math.max(ult[0], 40), w - 40).toFixed(1)}" y="${Math.max(9, ult[1] - 13).toFixed(1)}" font-size="12" font-weight="700" fill="${tinta()}" text-anchor="middle" dominant-baseline="central">${Math.round(vals[n - 1]!)} %</text>`
  const et = d.e || []
  for (const j of [0, n - 1]) {
    if (j < et.length) g += txt(Math.min(Math.max(pts[j]![0], 24), w - 40), h - 7, et[j]!, 11, tenue(), { anchor: 'middle', centro: true })
  }
  host.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${g}</svg>`
  const halo = host.querySelector('.lin-halo') as SVGCircleElement
  const punto = host.querySelector('.lin-punto') as SVGCircleElement
  const valor = host.querySelector('.lin-valor') as SVGTextElement
  host.onmousemove = (ev) => {
    const x = ev.clientX - host.getBoundingClientRect().left
    const i = Math.max(0, Math.min(n - 1, Math.round((x - 8) / ((w - 42) / Math.max(n - 1, 1)))))
    const [px, py] = pts[i]!
    for (const el of [halo, punto]) {
      el.setAttribute('cx', String(px))
      el.setAttribute('cy', py.toFixed(1))
    }
    valor.textContent = `${Math.round(vals[i]!)} %${et[i] ? ` · ${et[i]}` : ''}`
    valor.setAttribute('x', String(Math.min(Math.max(px, 40), w - 40)))
    valor.setAttribute('y', String(Math.max(9, py - 13)))
  }
  host.onmouseleave = () => pintarLinea(host)
}

function pintarApilada(host: HTMLElement): void {
  const segs = JSON.parse(host.dataset.serie || '[]') as Array<{ label: string; n: number; tono: string }>
  const w = host.clientWidth
  if (w <= 0) return
  const total = segs.reduce((a, s) => a + s.n, 0) || 1
  const osc = oscuro()
  const colores: Record<string, string> = {
    acento: acento(),
    claro: osc ? '#ab9ee6' : '#756b99',
    gris: osc ? '#616673' : '#ccced6',
    grafito: osc ? '#949aa6' : '#8c8f99',
  }
  const vivos = segs.filter((s) => s.n > 0)
  const util = w - 3 * Math.max(vivos.length - 1, 0)
  let x = 0
  let barras = ''
  for (const s of vivos) {
    const an = (util * s.n) / total
    barras += `<rect x="${x.toFixed(1)}" y="0" width="${Math.max(0, an).toFixed(1)}" height="10" rx="5" fill="${colores[s.tono] || '#9ea3b0'}"/>`
    x += an + 3
  }
  const leyenda = vivos
    .map(
      (s) =>
        `<span class="leg-item"><span class="leg-dot" style="background:${colores[s.tono] || '#9ea3b0'}"></span>${s.label} ${Math.round((100 * s.n) / total)} %</span>`,
    )
    .join('')
  host.innerHTML = `<svg width="${w}" height="10" viewBox="0 0 ${w} 10" aria-hidden="true">${barras}</svg><div class="barra-apilada-leg">${leyenda}</div>`
}

function mixHex(a: string, b: string, t: number): string {
  const pa = hexRgb(a)
  const pb = hexRgb(b)
  const m = (i: number) => Math.round(pa[i]! + (pb[i]! - pa[i]!) * t)
  return `rgb(${m(0)},${m(1)},${m(2)})`
}

function hexRgb(h: string): [number, number, number] {
  const s = h.replace('#', '')
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]
}
