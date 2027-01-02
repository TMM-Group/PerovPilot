import { temporary } from './session.js'
import { deploymentGuide } from './session.js'
import React, { useState, useRef } from 'react'
import { configure, endpoint, chatURL, connection, isPersonal, destinations } from './personalModel.js'
import { KeyRound, Check, Trash2 } from 'lucide-react'
import { hosted } from './conversation.js'
import { ArrowUpRight, CircleCheck, CircleDashed, Cpu, Network, RefreshCw } from 'lucide-react'
import { usePP } from './util.js'

const repo = 'https://github.com/TMM-Group/PerovPilot'
export const providerNames = {
  'personal-deepseek': 'DeepSeek',
  'personal-kimi': 'Kimi',
  'personal-compatible': 'OpenAI compatible',
  deepseek: 'DeepSeek',
  kimi: 'Kimi',
  custom: 'Custom',
}

function KeyForm({ provider }) {
  const { model, setModel, t, forgetModel } = usePP()
  const id = 'personal-' + provider,
    config = destinations[provider]
  const [selected, setSelected] = useState(connection(id) || config.model)
  const [saved, setSaved] = useState(connection(id)),
    [error, setError] = useState('')
  const key = useRef()
  const custom = provider === 'compatible'
  const name = custom ? t('Custom API', '通用接口') : config.name
  const [base, setBase] = useState(endpoint(id))
  let preview
  if (custom && base) {
    try {
      preview = chatURL(base)
    } catch {
      /* show guidance until the URL is complete */
    }
  }
  function apply(e) {
    e.preventDefault()
    try {
      configure(id, key.current.value, selected, base)
      key.current.value = ''
      setSaved(connection(id))
      setSelected(connection(id))
      setModel(id)
      setError('')
    } catch (e) {
      setError(
        e.message === 'url'
          ? t(
              'Use HTTPS or a local server URL. Remove credentials, query strings and fragments.',
              '请填写 HTTPS 或本机服务地址，不要在地址里填写账号、密钥、查询参数或片段。',
            )
          : e.message === 'model'
            ? t('Enter a valid model ID.', '请输入有效模型名。')
            : t('Check the key format.', '请检查密钥格式。'),
      )
    }
  }
  return (
    <form className={'key-form' + (custom ? ' compatible-form' : '')} autoComplete="off" onSubmit={apply}>
      <div className="row">
        <h4>
          {name}
          {custom && <small> · {t('OpenAI Chat Completions format', '兼容 OpenAI 对话格式')}</small>}
        </h4>
        {saved && (
          <span className="badge">{model === id ? t('In use', '使用中') : t('Configured', '已配置')}</span>
        )}
      </div>
      {custom && (
        <label className="endpoint-field">
          {t('API base URL or full chat endpoint', '接口地址（Base URL 或完整对话地址）')}
          <input
            type="url"
            required
            value={base}
            placeholder="https://api.example.com/v1"
            onChange={(e) => {
              setBase(e.target.value)
              setError('')
              key.current.value = ''
            }}
            spellCheck="false"
            autoComplete="off"
          />
        </label>
      )}
      <label>
        {t('API key', 'API 密钥')}
        {custom && t(' (optional)', '（可选）')}
        <input
          ref={key}
          name={'key-' + provider}
          aria-label={custom ? t('Custom API Key', '通用接口 API 密钥') : name + t(' API Key', ' API 密钥')}
          type="password"
          placeholder={
            saved
              ? t('Enter a replacement key', '输入新密钥替换')
              : t('Enter your API key', '输入个人 API 密钥')
          }
          autoComplete="new-password"
          required={!custom}
          spellCheck="false"
        />
      </label>
      <label>
        {t('Model', '模型')}
        <input
          aria-label={name + t(' model', ' 模型名')}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          required={custom}
          placeholder={custom ? t('Provider model ID', '服务商提供的模型 ID') : config.model}
          autoComplete="off"
          spellCheck="false"
        />
      </label>
      {custom && (
        <small className="endpoint-note">
          {t(
            'Only connect to a trusted server that allows browser access (CORS). HTTP is allowed on localhost. A bare host uses /v1/chat/completions.',
            '请确认地址可信且允许浏览器跨域访问（CORS）。本机可用 HTTP。只填域名时会补全 /v1/chat/completions。',
          )}
          {saved && (
            <span>
              {t('Active endpoint', '已配置地址')} · {endpoint(id)}
            </span>
          )}
        </small>
      )}
      <div className="row key-actions">
        <small>
          {custom ? preview || t('No endpoint set', '待填写有效地址') : new URL(config.host).hostname}
        </small>
        <div className="inline">
          {saved && (
            <button
              className="icon"
              type="button"
              title={t('Remove key', '移除密钥')}
              aria-label={t('Remove key', '移除密钥')}
              onClick={() => {
                forgetModel(id)
                setSaved('')
                if (custom) {
                  setBase('')
                  setSelected('')
                }
                setError('')
                key.current.value = ''
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
          {saved && model !== id && (
            <button className="outline" type="button" onClick={() => setModel(id)}>
              {t('Use', '启用')}
            </button>
          )}
          <button className="primary" type="submit">
            <Check size={15} />
            {custom
              ? t('Apply settings', '应用配置')
              : saved
                ? t('Replace', '替换')
                : t('Use key', '应用密钥')}
          </button>
        </div>
      </div>
      {error && <small role="alert">{error}</small>}
    </form>
  )
}
export function RuntimeSettings() {
  const {
    t,
    lang,
    model,
    setModel,
    teamSettings,
    api,
    refresh,
    enableShanhai,
    setEnableShanhai,
    share,
    setShare,
  } = usePP()
  const selectable = api.providers || []
  const localLabel = teamSettings ? t('Local rules', '本地规则') : t('Local library', '本地知识库')
  if (temporary) return null
  return (
    <section className="card flow connection-card">
      <div className="row">
        <h3>{teamSettings ? t('Agent team', '智能体协同') : t('Answers', '回答方式')}</h3>
        <span className="badge">
          {isPersonal(model)
            ? model === 'personal-compatible'
              ? t('Custom', '自定义') + ' · ' + connection(model)
              : providerNames[model] + ' · ' + t('Personal', '个人密钥')
            : model === 'auto'
              ? t('Auto · DeepSeek', '自动 · DeepSeek')
              : model === 'custom'
                ? t('Custom', '自定义模型')
                : providerNames[model] || localLabel}
        </span>
      </div>
      <div className="engine-grid" role="group" aria-label={t('Select a model', '选择模型')}>
        {hosted && !teamSettings && (
          <button aria-pressed={model === 'auto'} onClick={() => setModel('auto')}>
            <Network size={19} />
            <span>
              <b>{t('Auto', '自动')}</b>
              <small>
                {t(
                  'Local knowledge, then DeepSeek · 10 per browser, 100 site-wide each day',
                  '优先本地知识，复杂问题调用 DeepSeek · 每天每浏览器 10 次，全站 100 次',
                )}
              </small>
            </span>
          </button>
        )}
        <button aria-pressed={!model} onClick={() => setModel('')}>
          <Cpu size={19} />
          <span>
            <b>{localLabel}</b>
            <small>{t('Search and calculate without a model', '使用内置检索和计算，关闭模型调用')}</small>
          </span>
        </button>
        {selectable.map(({ id, model: vendor }) => (
          <button key={id} aria-pressed={id === model} onClick={() => setModel(id)}>
            <Network size={19} />
            <span>
              <b>{id === 'custom' ? t('Custom', '自定义模型') : providerNames[id]}</b>
              <small>{vendor} · Python</small>
            </span>
          </button>
        ))}
      </div>
      <label className="inline">
        <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
        {t(
          'Allow relevant local excerpts and study summaries in model requests for this session',
          '本次会话允许向模型发送相关文献摘录和研究摘要',
        )}
      </label>
      <small>
        {teamSettings
          ? t(
              'The selected model receives your task, current device parameters and tool summaries. Enable sharing above to include imported data summaries. Raw files stay on this device. Up to 11 model calls per study may be billed.',
              '所选模型会收到研究任务、当前器件参数和工具摘要。勾选上方选项后，还可使用导入资料的摘要。原始文件不会发给模型。每项研究最多 11 次请求，可能产生 API 费用。',
            )
          : t(
              'For complex questions the model may receive up to five recent exchanges and six sources. DeepSeek Flash can search the web. Literature search uses public keywords on Europe PMC. File excerpts are excluded from web searches.',
              '复杂问题会向模型发送问题、最近最多 5 轮对话和 6 条依据。DeepSeek Flash 可联网搜索，Europe PMC 可按公开关键词检索文献。联网检索不带上传文件摘录。',
            )}
      </small>
      <h3 className="inline">
        <KeyRound size={18} />
        {t('Personal API keys', '个人 API 密钥')}
      </h3>
      <small>
        {t(
          'Configured models appear in both menus. Choose the model separately for each mode. Teams require native tool calling. Keys stay in memory until reload. Calls go directly to your provider and may incur charges.',
          '配置后模型会出现在两个菜单中，问答和协同可分别选择。协同需要模型支持工具调用。密钥仅保存在本页内存，刷新即清除。请求直连所选服务商，费用由个人账户承担。',
        )}
      </small>
      <div className="key-grid">
        <KeyForm provider="deepseek" />
        <KeyForm provider="kimi" />
        <KeyForm provider="compatible" />
      </div>
      {api.shanhai && (
        <label className="inline">
          <input
            type="checkbox"
            checked={enableShanhai}
            onChange={(e) => setEnableShanhai(e.target.checked)}
          />
          {t(
            'Allow Pilot to query ShanHai this session and send up to five matched titles, years and DOIs per search to the selected provider.',
            '本次会话中允许科研助手查询山海，并将每次最多 5 条匹配题名、年份和 DOI 发给所选服务商。',
          )}
        </label>
      )}
      <details className="service-info">
        <summary>{t('Local tools and installation', '本地工具与安装')}</summary>
        <div className="flow">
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
              [t('ShanHai', '山海文献库'), api.shanhai],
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
              'Extract the release ZIP. On Windows, run start-local.cmd with Python 3.11+. Choose 1 for DeepSeek, 2 for Kimi or 3 for both in the terminal, enter keys at the hidden prompts and open PerovPilot locally. Choose the provider in Settings.',
              '解压发布包。Windows 安装 Python 3.11 或更新版本后，运行 start-local.cmd。在终端选择 1 启用 DeepSeek、2 启用 Kimi 或 3 同时配置两者。按提示隐藏输入密钥，打开本地版 PerovPilot，在设置中选择模型。',
            )}
          </p>
          <div className="inline">
            <a href={repo + '/releases/tag/v0.11.0'} target="_blank" rel="noreferrer">
              {t('Download v0.11.0', '下载 v0.11.0')}
              <ArrowUpRight size={15} />
            </a>
            <a href={deploymentGuide(lang)} target="_blank" rel="noreferrer">
              {t('Setup guide', '配置说明')}
              <ArrowUpRight size={15} />
            </a>
            {!api.ok && (
              <a href="http://127.0.0.1:8765/" target="_blank" rel="noreferrer">
                {t('Open local PerovPilot', '打开本地版 PerovPilot')}
                <ArrowUpRight size={15} />
              </a>
            )}
          </div>
        </div>
      </details>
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
          {provider === 'browser' ? t('Local rules', '本地规则') : providerNames[provider] || 'Pilot'} ·{' '}
          {t('Agent activity', '智能体执行记录')}
        </h3>
        <span className={'badge' + (!running && !verified ? ' pending' : '')}>
          {running
            ? t('Running', '执行中')
            : verified
              ? provider === 'browser'
                ? t('Rule checks passed', '规则核对通过')
                : t('Agent reviewed', '智能体已复核')
              : t('Needs review', '需人工核对')}
        </span>
      </div>
      <ol aria-live="polite" aria-relevant="additions" className="trace-list">
        {events.map((event, idx) => (
          <li key={idx} className={event.ok === false ? 'attention' : ''}>
            <div className="inline">
              <b data-agent={event.role}>{event.role}</b>
              {!!event.evidence?.depends_on?.length && (
                <span className="routing-ref">
                  {t('Uses ', '依据 ')}
                  {event.evidence.depends_on.map((id) => '#' + id).join(', ')}
                </span>
              )}
              {event.round > 0 && (
                <small>
                  {t('Round ', '轮次 ')}
                  {event.round}
                </small>
              )}
              {event.tool && <code>{event.tool}</code>}
            </div>
            <p>{event.detail}</p>
            {!!event.evidence?.tasks?.length && (
              <div className="task-route" aria-label={t('Task sequence', '任务顺序')}>
                {event.evidence.tasks.map((x, j) => (
                  <span key={j}>
                    <b data-agent={x.agent}>{x.agent}</b> {x.task}
                  </span>
                ))}
              </div>
            )}
            {!!event.evidence?.evidence_ids?.length && (
              <small>
                {t('Evidence checked ', '核对依据 ')}
                {event.evidence.evidence_ids.map((id) => '#' + id).join(', ')}
              </small>
            )}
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
