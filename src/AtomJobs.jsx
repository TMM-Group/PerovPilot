import React, { useState, useEffect } from 'react'
import { ArrowUpRight, Cpu, Download, Play, RefreshCw, Square } from 'lucide-react'
import { usePP, save } from './util.js'
import { deploymentGuide, temporary } from './session.js'
import { jobRequest, lastJob, localCompute, rememberJob, submitInputs } from './AtomJobs.js'
import PotentialReferences from './PotentialReferences.jsx'
import './AtomJobs.css'

const docs = 'https://github.com/TMM-Group/PerovPilot/blob/main/docs/'
const status = {
  running: ['Running', '运行中'],
  completed: ['Finished', '已结束'],
  cancelled: ['Cancelled', '已取消'],
  failed: ['Failed', '失败'],
  timeout: ['Timed out', '超时'],
}
const label = (p) =>
  [p.label, p.engine.toUpperCase() + (p.soc ? ' SOC' : ''), p.device.toUpperCase()].join(' · ')

function Monitor({ initial, active, onOpen, statusChanged }) {
  const { t } = usePP()
  const [job, update] = useState(initial)
  const [pending, wait] = useState(false)
  const [error, warn] = useState('')
  const [retry, refresh] = useState(0)
  const running = !job.status || job.status === 'running'
  useEffect(() => {
    if (!active || !running || pending) return
    let stop = false,
      timer
    const controller = new AbortController()
    async function poll() {
      try {
        const next = await jobRequest(
          { id: initial.id, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) },
          t,
        )
        if (stop) return
        warn('')
        update(next)
        statusChanged(next.status)
        if (next.status === 'running') timer = setTimeout(poll, 3000)
      } catch (e) {
        if (!stop) warn(e.message)
      }
    }
    poll()
    return () => {
      stop = true
      controller.abort()
      clearTimeout(timer)
    }
  }, [initial.id, active, running, retry, pending])

  async function perform(name, view = false) {
    if (!name && !window.confirm(t('Stop this local calculation?', '停止此次本地计算？'))) return
    warn('')
    wait(true)
    try {
      if (name) {
        const file = await jobRequest({ id: job.id, name }, t)
        if (view) onOpen(file)
        else save(name, file, 'application/octet-stream')
      } else {
        const next = await jobRequest({ id: job.id, cancel: true }, t)
        update(next)
        statusChanged(next.status)
      }
    } catch (e) {
      warn(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="atom-job-status flow">
      <div className="row">
        <strong>{t('Last submission', '最近提交')}</strong>
        <span role="status" className="badge">
          {job.status ? t(...status[job.status]) : t('Checking…', '查询中…')}
        </span>
      </div>
      <small>{initial.title}</small>
      {running && (
        <div className="inline">
          <button
            className="link"
            disabled={pending}
            onClick={() => {
              warn('')
              refresh(retry + 1)
            }}
          >
            <RefreshCw size={14} />
            {t('Refresh', '刷新状态')}
          </button>
          {job.status === 'running' && (
            <button className="link" disabled={pending} onClick={() => perform()}>
              <Square size={13} />
              {t('Stop job', '停止任务')}
            </button>
          )}
        </div>
      )}
      {job.status === 'completed' && (
        <small>{t('Verify the output and convergence before use.', '请核对输出和收敛性后再使用。')}</small>
      )}
      {job.status && !running && job.status !== 'completed' && job.detail && <small>{job.detail}</small>}
      {error && <small role="alert">{error}</small>}
      {!running &&
        job.files?.map((name) => (
          <div className="row" key={name}>
            <button className="link" disabled={pending} onClick={() => perform(name)}>
              <Download size={14} />
              {name}
            </button>
            {job.status === 'completed' && (
              <button
                className="link"
                aria-label={t('Open ', '打开 ') + name}
                disabled={pending}
                onClick={() => perform(name, true)}
              >
                {name === 'CONTCAR' ? t('View crystal', '查看结构') : t('Visualize', '可视化')}{' '}
                <ArrowUpRight size={14} />
              </button>
            )}
          </div>
        ))}
      {!!job.skipped?.length && (
        <small>
          {t('Large files on disk only', '大文件请在计算目录查看')} · {job.skipped.join(', ')}
        </small>
      )}
      <small>
        {temporary
          ? t(
              'Temporary chats cannot reconnect to stored jobs. Files remain on disk.',
              '临时会话无法重新连接已保存的作业。文件仍保留在磁盘中。',
            )
          : t(
              'This tab tracks the latest job. Files remain in the local job directory.',
              '本标签页跟踪最近一次任务。文件保留在本地计算目录中。',
            )}
      </small>
    </div>
  )
}

export default function AtomJobs({ active, ml, files, preview, formula, mode, task, natoms, onOpen }) {
  const { api, t, lang } = usePP()
  const local = localCompute() && api.ok
  const config = local && api.compute
  const profiles = (config?.profiles || []).filter((p) =>
    ml ? ['mace', 'nep'].includes(p.engine) : p.engine === 'vasp',
  )
  const [choice, pick] = useState('')
  const profile = profiles.find((p) => p.id === choice) || profiles[0]
  const [last, track] = useState(() => (localCompute() ? lastJob() : null))
  const [jobState, changeStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  useEffect(() => warn(''), [ml, choice, files])
  const pending = busy || (last && jobState === 'running')
  const title =
    profile &&
    [
      formula,
      natoms + t(' atoms', ' 个原子'),
      ml ? t('Single point', '单点能与力') : task,
      label(profile),
    ].join(' · ')
  let inputs, warning
  if (profile && active) {
    try {
      if (natoms > 4096)
        throw Error(t('Local jobs support up to 4096 atoms.', '本地任务最多支持 4096 个原子。'))
      inputs = submitInputs(profile, files, preview?.POSCAR, mode, t)
    } catch (e) {
      warning = e.message
    }
  }
  async function start() {
    if (!profile || !inputs || pending) return
    const message = [
      title,
      Object.keys(inputs).join(' · '),
      t(
        'Start one calculation using local resources? The previous job link will be replaced.',
        '确认占用本地计算资源启动一次任务？新任务将替换上次的结果入口。',
      ),
    ].join('\n')
    if (!window.confirm(message)) return
    setBusy(true)
    warn('')
    try {
      const job = await jobRequest({ submit: { profile: profile.id, confirmed: true, files: inputs } }, t)
      const entry = { ...job, title }
      rememberJob(entry)
      track(entry)
      changeStatus(job.status)
    } catch (e) {
      warn(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="atom-jobs flow">
      <div className="row">
        <h3 className="inline">
          <Cpu size={17} />
          {t('Local compute', '本地计算')}
        </h3>
        <a href={deploymentGuide(lang)} target="_blank" rel="noreferrer">
          {t('Deployment guide', '部署教程')} <ArrowUpRight size={14} />
        </a>
      </div>
      {profile ? (
        <>
          <label>
            {t('Compute profile', '计算配置')}
            <select value={profile.id} onChange={(e) => pick(e.target.value)} disabled={busy}>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {label(p)}
                </option>
              ))}
            </select>
          </label>
          {warning ? (
            <small>{warning}</small>
          ) : (
            inputs && (
              <>
                <small>
                  {title} · {profile.threads} {t('threads', '线程')} · {t('Limit', '限时')}{' '}
                  {profile.timeout_s} s<br />
                  {Object.keys(inputs).join(' + ')} ·{' '}
                  {t('Sent only to this local service', '仅发送至本机服务')}
                </small>
                <button disabled={pending} className="outline" onClick={start}>
                  <Play size={15} />
                  {busy ? t('Submitting…', '正在提交…') : t('Review & submit', '核对并提交')}
                </button>
              </>
            )
          )}
          {error && <small role="alert">{error}</small>}
        </>
      ) : (
        <>
          {local ? (
            <small>
              {config?.error
                ? t(
                    'Configuration error. Check PEROVPILOT_COMPUTE.',
                    '计算配置异常，请检查 PEROVPILOT_COMPUTE。',
                  )
                : t(
                    'Enable a matching CPU or GPU profile in the local service and reload.',
                    '在本机服务启用匹配的 CPU 或 GPU 配置后刷新页面。',
                  )}
            </small>
          ) : (
            <small>
              {t(
                'Download the inputs to run on your machine. To submit CPU or GPU jobs here, run the local Python app.',
                '下载输入文件后在本地运行。部署 Python 版可在此提交本机 CPU 或 GPU 任务。',
              )}
            </small>
          )}
          <a href={docs + 'compute.md'} target="_blank" rel="noreferrer">
            {t('Configure VASP, NEP or MACE', '配置 VASP、NEP 或 MACE')}
            <ArrowUpRight size={14} />
          </a>
        </>
      )}
      {ml && <PotentialReferences engine={profile?.engine} />}
      {config && last && (
        <Monitor key={last.id} initial={last} active={active} statusChanged={changeStatus} onOpen={onOpen} />
      )}
    </div>
  )
}
