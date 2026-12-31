export const defaultSlmeInputs = { gap: '', allowed: '', thickness: '500', temperature: '300' }

// Check partial edits as the user types. Require all fields and a spectrum on submit.
export function validateSlmeInputs(inputs, spectrum, submit = false) {
  const { gap, allowed, temperature, thickness } = inputs
  const missing = (v) => v == null || String(v).trim() === ''
  const check = (key, en, zh) => ({ key, en, zh })
  if (missing(gap) ? submit : !(+gap > 0 && +gap < 1239.8419843320026 / 280))
    return check(
      'gap',
      'Enter a positive fundamental gap below 4.43 eV.',
      '请填写大于 0 且小于 4.43 eV 的基本带隙。',
    )
  if (missing(allowed) ? submit : !(+allowed > 0 && +allowed < 1239.8419843320026 / 280))
    return check(
      'allowed',
      'Enter a positive allowed transition energy below 4.43 eV.',
      '请填写大于 0 且小于 4.43 eV 的允许直接跃迁能。',
    )
  if (!missing(gap) && !missing(allowed) && +allowed < +gap)
    return check('allowed', 'Eda must be at least Eg.', '最低允许直接跃迁能 Eda 不能低于基本带隙 Eg。')
  if (missing(thickness) ? submit : !(+thickness > 0 && +thickness <= 1e7))
    return check('thickness', 'Use a positive thickness up to 10⁷ nm.', '厚度须大于 0 且不超过 10⁷ nm。')
  if (missing(temperature) ? submit : !(+temperature >= 100 && +temperature <= 600))
    return check('temperature', 'Use a temperature of 100–600 K.', '温度应在 100–600 K 内。')
  if (submit && !spectrum)
    return check('spectrum', 'Import an absorption spectrum to estimate SLME.', '请导入吸收谱后再估算 SLME。')
  if (spectrum && !missing(allowed) && (+allowed < spectrum[0][0] || +allowed >= spectrum.at(-1)[0])) {
    const limits = spectrum[0][0] + ' ≤ Eda < ' + spectrum.at(-1)[0] + ' eV'
    return check(
      'allowed',
      'Spectrum coverage requires ' + limits + '.',
      '请检查光谱覆盖范围，需满足 ' + limits + '。',
    )
  }
  return null
}

// Give the first imported spectrum the draft parameters, once. Subsequent
// materials start with independent gaps to avoid silent cross-material reuse.
export function adoptSlmeDraft(cache, files) {
  const first = files.find((file) => file.spectrum)
  const draft = cache.get(null)?.slme
  if (!first || !draft) return
  cache.set(first, { ...cache.get(first), slme: draft })
  cache.delete(null)
}
