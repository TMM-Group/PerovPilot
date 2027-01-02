import React from 'react'
import { ArrowUpRight, MessageCircleDashed, ShieldCheck, LogOut } from 'lucide-react'
import { usePP } from './util.js'
import { deploymentGuide, switchSession, temporary } from './session.js'

export function SessionButton({ disabled = false }) {
  const { t } = usePP()
  const label = temporary ? t('Exit temporary chat', '退出临时会话') : t('Temporary chat', '临时会话')
  const hint = temporary
    ? t('Temporary chat is on. Exit to return to saved history.', '临时会话中，点击退出并回到已保存的历史')
    : t(
        'Hide saved history and work without saving new chats or calling models',
        '隐藏已有记录，本次对话不保存、不调用模型',
      )
  function change() {
    const message = temporary
      ? t(
          'Exit temporary chat? Unsaved chats, materials and results will be discarded. Export important results first.',
          '退出临时会话？本次对话、导入的资料和结果将清空。重要结果请先导出。',
        )
      : t(
          'Start a temporary session? This reloads the page and discards unsaved inputs. Saved history stays intact and hidden. Pilot will not call a model. Chats and study results are discarded on refresh or exit.',
          '进入临时会话？页面将重新加载，未保存的输入会丢失。已有历史保留并隐藏，Pilot 不调用模型。本次对话和研究结果将在刷新或退出时清空。',
        )
    if (window.confirm(message)) switchSession()
  }
  return (
    <button
      type="button"
      className="session-action"
      onClick={change}
      title={hint}
      aria-label={label}
      aria-pressed={temporary}
      disabled={disabled}
    >
      {temporary ? <LogOut size={15} /> : <MessageCircleDashed size={17} />}
      <span>{temporary ? t('Temporary chat', '临时会话中') : label}</span>
    </button>
  )
}

export function SessionSettings({ clear }) {
  const { t, lang } = usePP()
  return (
    <section className="card flow session-settings">
      <div className="row">
        <h3>
          <ShieldCheck size={19} />
          {t('Chat history & privacy', '历史与隐私')}
        </h3>
      </div>
      {temporary ? (
        <p>
          {t(
            'Temporary chat hides saved data and keeps new chats, projects, studies and imported papers in memory. Reload or exit to discard them. Pilot model calls and the local Python connection are off. Explicit database searches and downloads can still use the internet.',
            '临时会话隐藏已保存的资料，本次对话、项目、研究结果和导入的文献仅保留在内存中，刷新或退出即清空。Pilot 模型和本地 Python 连接已关闭。手动查询数据库或下载仍可能联网。',
          )}
        </p>
      ) : (
        <>
          <p>
            {t(
              'This browser profile saves chats, projects, imported papers and studies on this device. Other visitors do not receive your history. Anyone using this profile can reopen it. Use separate browser profiles on shared computers.',
              '对话、项目、导入的文献和研究结果保存在本机的当前浏览器配置中，其他访客不会收到你的记录。同一浏览器配置的使用者可以重新打开记录。共用电脑请使用独立的浏览器配置。',
            )}
          </p>
          <p>
            {t(
              'Automatic answers can send your question, up to five recent exchanges and six evidence excerpts to DeepSeek. Personal and Python models receive content at their configured endpoints. Choose Local library for confidential work. Online searches and Atlas updates still use the network.',
              '自动回答可能将问题、最近最多 5 轮对话及 6 段依据发至 DeepSeek。个人密钥或 Python 模型会将内容发往所配置的服务。保密研究请选择「本地知识库」。在线检索和 Atlas 同步仍需联网。',
            )}
          </p>
          <small>
            {t(
              'Export important results first. Clearing removes browser data only. Exported files, local compute jobs and information already sent to other services are unaffected.',
              '请先导出重要结果。清除仅作用于本浏览器，不删除已导出文件、本地计算作业或已发送给其他服务的内容。',
            )}
          </small>
          {clear}
        </>
      )}
      <a className="inline" href={deploymentGuide(lang)} target="_blank" rel="noreferrer">
        {t('Run PerovPilot in your lab', '在课题组部署 PerovPilot')} <ArrowUpRight size={14} />
      </a>
    </section>
  )
}
