import React from 'react'
import { BookOpenText } from 'lucide-react'
import { usePP } from './util.js'
import { spectrumNotice } from './am15g.js'

export default function SlmeMethod() {
  const { t } = usePP()
  return (
    <section className="card flow slme-method">
      <h3 className="inline">
        <BookOpenText size={18} />
        {t('How SLME is calculated', 'SLME 算法原理')}
      </h3>
      <div className="slme-steps">
        <div>
          <h4>{t('Absorption in a thin film', '薄膜吸收率')}</h4>
          <div className="slme-equations">
            <span>a(E) = 1 − exp[−2α(E)L]</span>
            <span>
              J<sub>sc</sub> = q ∫ a(E) Φ<sub>sun</sub>(E) dE
            </span>
          </div>
          <p>
            {t(
              'AM1.5G photon flux Φsun and absorption coefficient α determine the short-circuit current. Light crosses the film twice with no front reflection, an ideal rear mirror and complete collection.',
              '用 AM1.5G 光子通量 Φsun 和吸收系数 α 计算短路电流。假设前表面无反射、背面完全反射，光穿过厚度为 L 的薄膜两次，光生载流子全部收集。',
            )}
          </p>
        </div>
        <div>
          <h4>{t('Recombination and dark current', '复合与暗电流')}</h4>
          <div className="slme-equations">
            <span>
              f<sub>r</sub> ≈ exp[−(E<sub>da</sub> − E<sub>g</sub>)/(k<sub>B</sub>T)]
            </span>
            <span>
              J<sub>0</sub> = q ∫ a(E) Φ<sub>bb</sub>(E,T) dE / f<sub>r</sub>
            </span>
          </div>
          <p>
            {t(
              'Φbb is the hemispherical blackbody photon flux at temperature T. The difference between the lowest dipole-allowed direct transition and the fundamental gap sets the approximate radiative fraction fr.',
              'Φbb 是温度 T 下黑体向半球发射的光子通量。用最低电偶极允许直接跃迁能与基本带隙的能量差，估算辐射复合占比 fᵣ。',
            )}
          </p>
        </div>
        <div>
          <h4>{t('Maximum power and efficiency', '最大输出功率与效率')}</h4>
          <div className="slme-equations">
            <span>
              J(V) = J<sub>sc</sub> − J<sub>0</sub>[exp(qV/k<sub>B</sub>T) − 1]
            </span>
            <span>
              SLME = max<sub>V</sub>[V J(V)] / P<sub>in</sub>
            </span>
          </div>
          <p>
            {t(
              'Divide peak power density by incident irradiance (1000.37 W/m²). This screening limit omits losses from contacts, transport and parasitic absorption.',
              '在理想 J–V 曲线上寻找最大功率点，再除以入射功率密度 1000.37 W/m²。该筛选上限未计入接触、输运及寄生吸收损耗。',
            )}
          </p>
        </div>
      </div>
      <small>
        {t(
          'This implementation interpolates α in cm⁻¹, converts thickness from nm to cm and sets absorption to zero below Eda and outside the input spectrum. Changing a gap does not shift the spectrum.',
          '本程序按能量线性插值 α（cm⁻¹），把厚度由 nm 换算为 cm，在 Eda 以下及输入光谱范围外将吸收置零。修改带隙不会平移光谱。',
        )}
      </small>
      <div className="row slme-refs">
        <a href="https://doi.org/10.1103/PhysRevLett.108.068701" target="_blank" rel="noreferrer">
          L. Yu &amp; A. Zunger, Phys. Rev. Lett. 108, 068701 (2012) ↗
        </a>
        <details>
          <summary>{t('Solar spectrum', '太阳光谱')} · ASTM G173-03</summary>
          <pre>{spectrumNotice}</pre>
        </details>
      </div>
    </section>
  )
}
