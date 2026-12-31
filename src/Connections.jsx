import React from 'react'
import { hosted } from './conversation.js'
import { ArrowUpRight, CircleCheck, CircleDashed, Cpu, Network, RefreshCw } from 'lucide-react'
import { usePP } from './util.js'

const repo = 'https://github.com/TMM-Group/PerovPilot'
export const providerNames = { auto: 'Auto · DeepSeek', deepseek: 'DeepSeek', kimi: 'Kimi', custom: 'Custom' }

export function RuntimeSettings() {
  const { t, model, setModel, api, refresh, enableShanhai, setEnableShanhai } = usePP()
  const selectable = api.providers || []
  const integrations = [
    ['deepseek', 'DEEPSEEK_API_KEY'],
    ['kimi', 'MOONSHOT_API_KEY'],
    ...(selectable.some((p) => p.id === 'custom') ? [['custom', 'PEROVPILOT_MODEL']] : []),
  ]
  return (
    <section className="card flow">
      <div className="row">
        <h3>{t('Pilot orchestration', 'Pilot 任务调度')}</h3>
        <span className="badge">v0.3.0</span>
      </div>
      <div className="engine-grid" role="group" aria-label={t('Select a model', '选择模型')}>
        <button aria-pressed={!model} onClick={() => setModel('')}>
          <Cpu size={19} />
          <span>
            <b>{t('Local rules', '本地规则')}</b>
            <small>{t('Browser · no model calls', '浏览器检索，无模型调用')}</small>
          </span>
        </button>
        {hosted && (
          <button aria-pressed={model === 'auto'} onClick={() => setModel('auto')}>
            <Network size={19} />
            <span>
              <b>Auto · DeepSeek</b>
              <small>
                {t('Local first · 10 requests per browser per day', '优先本地检索 · 每个浏览器每天 10 次')}
              </small>
            </span>
          </button>
        )}
        {integrations.map(([id, key]) => {
          const active = selectable.find((p) => p.id === id)
          return (
            <button key={id} aria-pressed={id === model} disabled={!active} onClick={() => setModel(id)}>
              <Network size={19} />
              <span>
                <b>{providerNames[id]}</b>
                <small>{active?.model || t('Requires ', '需配置 ') + key}</small>
              </span>
            </button>
          )
        })}
      </div>
      <p>
        {t(
          'With a model selected, Pilot sends the question and summaries of tool results to that provider. Summaries may include matched titles and DOIs, column names, structure and device values. Raw files stay on this computer. A study can involve multiple billable calls.',
          '选用大模型后，Pilot 会把问题及工具结果摘要发送给对应服务商，可能包括匹配的题名和 DOI、列名、结构及器件数值。原始文件保留在本机。一次研究可能产生多次计费调用。',
        )}
      </p>
      {api.shanhai && (
        <label className="inline">
          <input
            type="checkbox"
            checked={enableShanhai}
            onChange={(e) => setEnableShanhai(e.target.checked)}
          />
          {t(
            'Allow Pilot to query ShanHai this session and send up to five matched titles, years and DOIs per search to the selected provider.',
            '本次会话中允许 Pilot 查询山海，并将每次最多 5 条匹配题名、年份和 DOI 发给所选服务商。',
          )}
        </label>
      )}
      <div className="service-info flow">
        <div className="row">
          <b>
            {api.ok
              ? t('Local service connected', '已连接本地服务')
              : t('Enable local tools', '启用本地工具')}
          </b>
          {api.ok && (
            <button className="link" onClick={refresh}>
              <RefreshCw size={15} />
              {t('Refresh', '刷新')}
            </button>
          )}
        </div>
        <div className="inline service-list">
          {[
            [t('Python solver', 'Python 求解器'), api.ok],
            ['PDF.js', true],
            ['ShanHai', api.shanhai],
            ['SimSS', api.simsalabim?.simss],
            ['ZimT', api.simsalabim?.zimt],
          ].map(([name, ready]) => (
            <span key={name} className={ready ? 'configured' : ''}>
              {ready ? <CircleCheck size={15} /> : <CircleDashed size={15} />}
              {name} · {ready ? t('Configured', '已配置') : t('Offline', '未连接')}
            </span>
          ))}
        </div>
        <p>
          {t(
            'Extract the release ZIP. On Windows, run start-local.cmd with Python 3.11+. Choose 1 for DeepSeek, 2 for Kimi or 3 for both in the terminal, enter keys at the hidden prompts and open the local workspace. Select the provider above there.',
            '解压发布包。Windows 安装 Python 3.11 或更新版本后，运行 start-local.cmd。在终端选择 1 启用 DeepSeek、2 启用 Kimi 或 3 同时配置两者。按提示隐藏输入密钥，打开本地工作台，在设置中选择模型。',
          )}
        </p>
        <div className="inline">
          <a href={repo + '/releases/tag/v0.3.0'} target="_blank" rel="noreferrer">
            {t('Download v0.3.0', '下载 v0.3.0')}
            <ArrowUpRight size={15} />
          </a>
          <a href={repo + '/blob/main/docs/quickstart.zh-CN.md'} target="_blank" rel="noreferrer">
            {t('Setup guide', '配置说明')}
            <ArrowUpRight size={15} />
          </a>
          {!api.ok && (
            <a href="http://127.0.0.1:8765/" target="_blank" rel="noreferrer">
              {t('Open local workspace', '打开本地工作台')}
              <ArrowUpRight size={15} />
            </a>
          )}
        </div>
      </div>
    </section>
  )
}

export function Activity({ events, running, verified, provider }) {
  const { t } = usePP()
  if (!running && !events?.length) return null
  return (
    <section className="card flow operations">
      <div className="row">
        <h3>
          {providerNames[provider] || 'Pilot'} · {t('Agent activity', '智能体执行记录')}
        </h3>
        <span className={'badge' + (!running && !verified ? ' pending' : '')}>
          {running
            ? t('Running', '执行中')
            : verified
              ? t('Agent reviewed', '智能体已复核')
              : t('Needs review', '需人工核对')}
        </span>
      </div>
      <ol aria-live="polite" aria-relevant="additions" className="trace-list">
        {events.map((event, idx) => (
          <li key={idx} className={event.ok === false ? 'attention' : ''}>
            <div className="inline">
              <b>{event.role}</b>
              {event.round > 0 && (
                <small>
                  {t('Round ', '轮次 ')}
                  {event.round}
                </small>
              )}
              {event.tool && <code>{event.tool}</code>}
            </div>
            <p>{event.detail}</p>
            {event.evidence && (
              <details>
                <summary>{t('Tool evidence', '工具证据')}</summary>
                <pre>{JSON.stringify(event.evidence, null, 2)}</pre>
              </details>
            )}
          </li>
        ))}
      </ol>
      {running && (
        <div className="inline" role="status">
          <RefreshCw className="working" size={16} />
          {t('Working on the next step…', '正在处理下一步…')}
        </div>
      )}
      {!running && (
        <small>
          {t(
            'Review checks the tool results for this run. Validate conclusions against experiments.',
            '复核针对本次工具结果。研究结论仍需实验验证。',
          )}
        </small>
      )}
    </section>
  )
}
