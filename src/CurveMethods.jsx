import React from 'react'
import { BookOpenText, ArrowUpRight } from 'lucide-react'
import { usePP } from './util.js'
import './curveMethods.css'

function Reference({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children} <ArrowUpRight size={12} />
    </a>
  )
}

export default function CurveMethods({ kind = 'both' }) {
  const { t } = usePP()
  const jv = kind !== 'age',
    age = kind !== 'jv'
  return (
    <details className="curve-methods">
      <summary>
        <BookOpenText size={16} />
        {kind === 'both'
          ? t(
              'J–V, I–V and lifetime curves · methods and references',
              'J–V、I–V 与寿命曲线识别方法及参考文献',
            )
          : t('Digitization methods and references', '识别方法与参考文献')}
      </summary>
      <div className="curve-method-body">
        <div>
          <h4>{t('1 · Read the axes', '1 · 坐标标定')}</h4>
          <p>
            {t(
              'A labelled two-column table supplies values directly. For plots, PDF text positions or digit templates on the rendered page identify ticks. Check the two scales or mark three corners on a linear plot.',
              '有明确表头的两列数据可直接读取。对于图像，程序按 PDF 文字位置或渲染图中的数字模板识别刻度。请核对两轴数值，也可在直线坐标系上手动标出左下、右下和左上三点。',
            )}
          </p>
          <div className="curve-eq">x = x₀ + (u − u₀)(x₁ − x₀) / (u₁ − u₀)</div>
          <p>
            {t(
              'u is the horizontal pixel coordinate. Use the same mapping for y, allowing for downward pixel coordinates. A wrong axis limit affects every sample.',
              'u 为横向像素坐标。纵轴同理换算，注意屏幕纵坐标向下增加。刻度错误会影响整条曲线。',
            )}
          </p>
        </div>
        <div>
          <h4>{t('2 · Locate the line', '2 · 曲线追踪')}</h4>
          <p>
            <strong>{t('PDF vector paths. ', 'PDF 矢量路径。')}</strong>
            {t(
              'PDF.js reads visible strokes, maps page transformations and samples curved segments. An ink check rejects hidden paths. Samples describe the drawing and may differ from the original measurements.',
              '用 PDF.js 读取描边路径，变换至页面坐标，对曲线段细分取样，并与渲染图对照以过滤不可见线条。得到的是图中的线条坐标，可能与原始测量点不同。',
            )}
          </p>
          <p>
            <strong>{t('Raster images. ', '像素追踪。')}</strong>
            {t(
              'Each column votes for candidate hues. Within a stroke, chroma-weighted centers and hollow marker midpoints estimate subpixel positions. A sparse dynamic program rewards continuous, well-supported paths and penalizes gaps, jumps and sharp turns. Only observed columns are sampled.',
              '按列统计候选色相，用色度加权重心或空心标记的中点估计亚像素位置。稀疏动态规划优先连接颜色证据充分、走向连续的点，对缺列、跳变和急转弯扣分。仅保留能观察到线条的列。',
            )}
          </p>
          <div className="curve-eq">Sᵢ = wᵢ + max(0, maxⱼ [Sⱼ − Cⱼᵢ])</div>
          <p>
            {t(
              'w rewards visible ink at a candidate point, C penalizes a move from an earlier column, and S is the accumulated score. Each point retains one predecessor and slope. Backtracking gives an approximate path, which may switch lines at crossings.',
              'w 为候选点的颜色得分，C 为从前列候选点 j 到当前点 i 的连接代价，S 为累计得分。每个点仅保留一个前驱和入射斜率，回溯得到近似路径，在交叉处可能换线。',
            )}
          </p>
        </div>
        {jv && (
          <div>
            <h4>{t('J–V / I–V · photovoltaic metrics', 'J–V / I–V · 光伏性能')}</h4>
            <p>
              {t(
                'For I–V, divide current in mA by active area in cm². Separate scan directions. After polarity normalization, linear interpolation at V = 0 and J = 0 gives Jsc and Voc. The maximum of VJ(V) is found across the piecewise quadratic segments.',
                'I–V 曲线先将电流（mA）除以有效面积（cm²）得到电流密度。正反扫分开处理。统一极性后，在 V = 0 和 J = 0 处线性插值得到 Jsc 和 Voc，再对各段二次函数 VJ(V) 求最大值。',
              )}
            </p>
            <div className="curve-eq">
              <span>
                FF (%) = 100 P<sub>max</sub> / (V<sub>oc</sub> J<sub>sc</sub>)
              </span>
              <span>
                PCE (%) = 100 P<sub>max</sub> / P<sub>in</sub>
              </span>
            </div>
            <p>
              {t(
                'Both powers are densities in mW/cm². Verify the default irradiance of 100 mW/cm² and both intercepts before fitting.',
                '功率密度均用 mW/cm²。拟合前请核对光强（默认 100 mW/cm²）和两个坐标轴交点。',
              )}
            </p>
          </div>
        )}
        {age && (
          <div>
            <h4>{t('Device lifetime · first crossing', '器件寿命 · 首次降至阈值')}</h4>
            <p>
              {t(
                'Convert time to hours and normalize PCE or retention to its first recorded value. Interpolate only between neighboring samples bracketing 90% or 80%. Report elapsed time from the first sample.',
                '时间统一换算成小时，将效率或保持率相对首个采样值归一化。找出首次跨过 90% 或 80% 的相邻两点，线性插值得到从首点算起的时间。',
              )}
            </p>
            <div className="curve-eq">
              <span>R(t) = 100 PCE(t) / PCE(t₀)</span>
              <span>
                T<sub>p</sub> = tᵢ − t₀ + (p − Rᵢ)(tᵢ₊₁ − tᵢ) / (Rᵢ₊₁ − Rᵢ)
              </span>
            </div>
            <p>
              {t(
                'p = 90 or 80. No extrapolation. Crossings inside a flagged gap require review. For late starts, initial increases or burn-in, check the baseline used in the paper. A stabilized lifetime can differ.',
                'p 取 90 或 80。未达到阈值时不外推，跨越已标记缺口时提示核实。若记录开始较晚、初期效率上升或存在早期快速衰减，请核对论文基准，勿与稳定化寿命混用。',
              )}
            </p>
          </div>
        )}
      </div>
      <p className="curve-check">
        {t(
          'Compare the overlay with the paper. Same-color crossings, legends, low resolution and gaps may change the result. Use manual points when needed. Logarithmic and broken axes require separate treatment.',
          '请将提取轨迹与原图叠加核对。同色交叉、图例、低分辨率和断点都可能带来误差，必要时改用手动取点。对数轴和断轴图不能直接按线性坐标换算。',
        )}
      </p>
      <div className="curve-references">
        <h4>{t('Methods and further reading', '算法依据与延伸阅读')}</h4>
        <p>
          {t(
            'PerovPilot implements its own tracing code. Related work describes calibration, vector paths and graph-based line extraction.',
            '曲线追踪由 PerovPilot 独立实现。下列文献和工具分别介绍标定、矢量路径读取、图路径追踪和指标定义。',
          )}
        </p>
        <ul>
          <li>
            <Reference href="https://www.automeris.io/docs/digitize/">
              WebPlotDigitizer · {t('calibration and color selection', '标定与选色')}
            </Reference>
          </li>
          <li>
            <Reference href="https://github.com/adamkucharski/pdf2plot">
              pdf2plot · {t('vector coordinates', '矢量坐标')}
            </Reference>{' '}
            · <Reference href="https://mozilla.github.io/pdf.js/">Mozilla PDF.js</Reference>
          </li>
          <li>
            <Reference href="https://arxiv.org/abs/2609.19377">
              LinePilot Digitizer · {t('color tracking and calibration', '连续选色追踪与标定')}
            </Reference>
          </li>
          <li>
            <Reference href="https://algs4.cs.princeton.edu/code/javadoc/edu/princeton/cs/algs4/AcyclicLP.html">
              Sedgewick &amp; Wayne · {t('longest paths in a directed acyclic graph', '有向无环图的最长路径')}
            </Reference>
          </li>
          <li>
            <Reference href="https://openaccess.thecvf.com/content/WACV2022/papers/Kato_Parsing_Line_Chart_Images_Using_Linear_Programming_WACV_2022_paper.pdf">
              Kato et al. · WACV (2022) · {t('graph flow approach', '图路径优化')}
            </Reference>
          </li>
          {jv && (
            <li>
              <Reference href="https://courses.ems.psu.edu/eme812/node/607">
                Penn State · How PV performance is measured
              </Reference>
            </li>
          )}
          {age && (
            <li>
              <Reference href="https://doi.org/10.1038/s41560-019-0529-5">
                Khenkin et al. · Nature Energy 5, 35–49 (2020) · ISOS
              </Reference>
            </li>
          )}
        </ul>
        <Reference href="https://github.com/TMM-Group/PerovPilot/blob/v0.11.0/docs/curve-digitization.md">
          {t('Implementation and validation', '算法实现与验证')}
        </Reference>
      </div>
    </details>
  )
}
