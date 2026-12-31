const methods = {
  'PDF vector': ['PDF vector', 'PDF 矢量'],
  'image trace': ['Automatic pixel trace', '自动像素'],
  manual: ['Manual points', '手动取点'],
  color: ['Picked color', '选色追踪'],
  table: ['Source table', '原文表格'],
}

export function methodLabel(method, t) {
  const [key, extension] = method.split(' + ')
  return t(...(methods[key] || [key, key])) + (extension ? t(' + endpoints', ' + 手动端点') : '')
}
