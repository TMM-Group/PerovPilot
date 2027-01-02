import { temporary } from './session.js'
import React from 'react'
export const Context = React.createContext()
export const usePP = () => React.useContext(Context)
export function save(name, content, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
export function curveCSV(curve) {
  return 'Voltage (V),Current density (mA/cm²)\n' + curve.map((p) => p.v + ',' + p.j).join('\n')
}
export async function post(endpoint, body, pdf = false) {
  const r = await fetch('/api/' + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': pdf ? 'application/pdf' : 'application/json' },
    body: pdf ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  })
  if (!r.headers.get('content-type')?.includes('application/json'))
    throw Error('Start the PerovPilot Python service on localhost:8765.')
  const data = await r.json()
  if (!r.ok) throw Error(typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail))
  return data
}
export function readStore(key, init) {
  if (temporary && !['lang', 'theme', 'sidebarWidth', 'compact'].includes(key)) return init
  try {
    return JSON.parse(localStorage.getItem('pp:' + key)) ?? init
  } catch {
    return init
  }
}
export function writeStore(key, value) {
  if (temporary) return true
  try {
    localStorage.setItem('pp:' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
