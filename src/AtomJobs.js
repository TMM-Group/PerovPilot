// Only the loopback service that served this page can receive a job.
// No URL, command line or file name comes from Pilot or a structure file.
import { temporary } from './session.js'
import { modelSHA } from './nepStudy.js'
const key = 'perovpilot.compute.v1'
const validID = (id) => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)
const isOutput = (name) =>
  typeof name === 'string' &&
  /^(?:OUTCAR|CONTCAR|OSZICAR|EIGENVAL|DOSCAR|vasprun\.xml|mace\.json|nep\.json)$/.test(name)
const states = ['running', 'completed', 'cancelled', 'timeout', 'failed']
export const potentialFile = /^(?:mace|nep)(?: \(\d+\))?\.json$/i

export function localCompute(url = globalThis.location) {
  return (
    url?.protocol === 'http:' &&
    url.port === '8765' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  )
}

// A single private capability per tab. Never include it in study records or links.
export function lastJob() {
  if (temporary) return null
  try {
    const entry = JSON.parse(sessionStorage.getItem(key))
    if (validID(entry?.id) && typeof entry.title === 'string') return { id: entry.id, title: entry.title }
  } catch {
    /* Session storage may be disabled. */
  }
  return null
}

export function rememberJob({ id, title }) {
  if (temporary) return
  try {
    sessionStorage.setItem(key, JSON.stringify({ id, title }))
  } catch {
    /* Keep monitoring the current job in memory. */
  }
}

export function submitInputs(profile, files, poscar, mode, t) {
  const isVasp = profile.engine === 'vasp'
  if (isVasp && mode === 'bands')
    throw Error(
      t(
        'Line mode needs a matching CHGCAR. Run this ZIP manually.',
        '能带计算需要匹配的 CHGCAR。请下载 ZIP 后手动运行。',
      ),
    )
  if (isVasp && (mode === 'soc') !== !!profile.soc)
    throw Error(
      t('Match the profile’s SOC setting to the calculation.', '请确保计算类型与配置的 SOC 设置一致。'),
    )
  if (!poscar || (isVasp && (!files?.INCAR || files.POSCAR !== poscar)))
    throw Error(t('Generate inputs for this structure first.', '请先为当前结构生成输入文件。'))
  const inputs = { POSCAR: poscar }
  if (isVasp) {
    inputs.INCAR = files.INCAR
    if (files.KPOINTS) inputs.KPOINTS = files.KPOINTS
  }
  return inputs
}

export async function jobRequest({ id, name, submit, cancel, signal } = {}, t) {
  if (!localCompute()) throw Error(t('Open the local Python app.', '请打开本地 Python 版。'))
  if ((!submit && !validID(id)) || (name && !isOutput(name)))
    throw Error(t('Invalid job or output.', '任务或输出文件无效。'))
  const action = submit ? '' : '/' + id + (cancel ? '/cancel' : name ? '/files/' + name : '')
  const response = await fetch('/api/jobs' + action, {
    ...(submit || cancel
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(submit || {}),
        }
      : {}),
    mode: 'same-origin',
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    referrerPolicy: 'same-origin',
    signal: signal || AbortSignal.timeout(name ? 90000 : 15000),
  })
  if (name && response.ok) return new File([await response.blob()], name)
  const data = await response.json()
  if (!response.ok) {
    if (response.status === 409) throw Error(t('A local job is already running.', '已有计算任务正在运行。'))
    const msg =
      response.status === 404
        ? t('Job unavailable. Check the local calculation directory.', '任务记录已失效，请查看本地计算目录。')
        : t('Local service rejected the request.', '本地服务拒绝了此次请求。')
    throw Error(msg + (typeof data.detail === 'string' ? ' ' + data.detail : ''))
  }
  if (!validID(data.id) || (id && id !== data.id) || !states.includes(data.status))
    throw Error(t('Invalid job status.', '任务状态无效。'))
  return {
    id: data.id,
    status: data.status,
    files: (data.files || []).filter(isOutput),
    skipped: (data.skipped || []).filter(isOutput),
    detail: data.detail,
  }
}

export function parsePotential(name, text) {
  try {
    if (!potentialFile.test(name) || text.length > 2e6) throw Error()
    const {
      energy_eV: energy,
      forces_eV_A: forces,
      natoms,
      formula,
      model_sha256: hash,
      engine,
      settings,
      reference,
    } = JSON.parse(text)
    const format = name.split(/[ .]/)[0].toUpperCase()
    if (engine != null && engine !== format.toLowerCase()) throw Error()
    if (
      !Number.isFinite(energy) ||
      !Number.isInteger(natoms) ||
      natoms < 1 ||
      natoms > 4096 ||
      !Array.isArray(forces) ||
      forces.length !== natoms
    )
      throw Error()
    const rows = forces.map((vec, i) => {
      if (!Array.isArray(vec) || vec.length !== 3 || !vec.every(Number.isFinite)) throw Error()
      const magnitude = Math.hypot(...vec)
      if (!Number.isFinite(magnitude)) throw Error()
      return [i + 1, ...vec, magnitude]
    })
    return {
      format,
      potential: {
        energy,
        browserTask:
          format === 'NEP' &&
          typeof hash === 'string' &&
          hash.toLowerCase() === modelSHA &&
          reference === '10.1038/s43588-026-01009-6' &&
          ['single', 'relax', 'md'].includes(settings?.task)
            ? settings.task
            : undefined,
        rows,
        max: Math.max(...rows.map((row) => row[4])),
        formula: typeof formula === 'string' ? formula.slice(0, 128) : '',
        hash: typeof hash === 'string' && /^[a-f\d]{64}$/i.test(hash) ? hash : '',
      },
    }
  } catch {
    throw Object.assign(
      Error(
        'Expected a PerovPilot potential result with natoms, energy_eV and one forces_eV_A vector per atom.',
      ),
      { zh: '请导入含 natoms、energy_eV 和每个原子三维受力 forces_eV_A 的 PerovPilot 机器学习势结果。' },
    )
  }
}
