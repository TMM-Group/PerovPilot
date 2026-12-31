# Scholar · PDF evidence, J–V and lifetime curves

## 从论文到曲线

1. 在 **文献助手 → 导入 PDF / 文件** 中选择本地 PDF。网页版只在首次需要时加载随应用发布的 PDF.js 和解析进程。无需账号、模型密钥或 Python。离线单文件版内含解析器。
2. 导入后自动打开该文献。先看 **器件性能** 表，再看层序、制备工艺和测试条件。点击页码查看原文摘录和 PDF 原页。表格按单行或同一句中的数据分组，缺项以「—」显示。**器件 CSV** 导出每组参数，**导出原文证据** 可分组导出带页码的摘录。文献库 JSON 保留完整记录。
3. 如果识别出带单位的两列电压和电流密度或电流扫描表，可直接查看曲线。只有 Voc、Jsc、FF 和 PCE 汇总值时，无法唯一确定曲线。请使用原图取点。
4. 选择 **提取 J–V / I–V 曲线**。若检测到可识别的线性刻度，会自动打开对应图页、预填轴范围并显示三个标记点。请核对单位、标记点与原图刻度，必要时点击 **重新标定**。页码旁的「提及」提示仅用于定位。无法识别刻度时，手动输入横纵轴刻度及单位，再按左下、右下、左上顺序点击三个对应点。可放大并滚动到目标图。
5. 按扫描顺序点选同一条曲线，覆盖短路和开路两个交点，在拐点附近多取点。也可使用 **按颜色追踪** 点击清晰的彩色曲线。检查叠加的洋红色点，必要时在轨迹两端补取图中可见的点。灰黑、重叠或断续曲线宜手动取点。切换取点方式、页面或关闭原图会清除未导出的选点。
6. I–V 电流必须填写正的有效面积（cm²），再转换为电流密度。确认入射功率，默认值为 100 mW/cm²。**送至数据分析** 仅接受电压严格单调、包含或跨过 V = 0、且电流只有一个非零电压过零点的扫描。可继续在 Device 拟合。导出的曲线 JSON 含原始点、单位、来源和标定信息，CSV 保留原始电压与电流方向，转换至 V 和 mA/cm²。
7. 选择 **提取寿命曲线**，在原图中核对时间单位与纵轴。可用秒、分钟、小时或天，纵轴可选 PCE/PCE₀、保持率（%）、绝对 PCE（%）或用小数表示的绝对 PCE。**首点读数** 和 **末点读数** 保留原图含义并换算为百分数，**相对保持率** 则以实际采到的首点为基准。首点被遮挡、归一化或测试开始后才记录时，两种读数会有差异。
8. 在原图和重绘图之间核对轨迹。彩色像素、PDF 矢量、表格及手动取点会标明来源。**送至数据分析** 会打开对应的 J–V 或器件寿命分析。**寿命 CSV** 以小时及百分数导出。请同时保留 **来源与数据 JSON** 以追溯原始单位、缺口和标定。
9. 通过 **识别方法与参考文献** 查看坐标换算、追踪算法、T₈₀ / T₉₀ 及性能参数计算。详见[算法与复现说明](curve-digitization.md)。

打开文献后，解析汇总中会显示器件、工艺和测试数据的数量。层序图只表示材料顺序，厚度不按比例绘制。保持率条形图来自原文终点数据，不能用于推断中间时刻的变化。

在曲线页可选择自动检测到的子图和彩色曲线。请对照原图核实坐标、曲线与样品的对应关系，满足数据要求即可直接导出或传给数据分析。“已对照原图核实”为可选标记，JSON 会记录复核状态。配方、旋涂与加热示意图按原文识别到的操作展示，点击页码可查看原文。坐标无法识别、曲线重叠或灰度图应改用人工标定和取点。

## Data and privacy

Open **Scholar → Import** and select a trusted local PDF. The Pages build loads the PDF reader and worker from the same site on demand. The single-file build includes both. Reading and rendering run in the browser without sending PDF bytes to the server. Extracted bibliographic records, snippets, table values and study history can persist in browser storage. Reimport the original file after reloading to view figures again. Use Settings to clear local records. Crossref searches send the typed query. For optional Pilot model requests, see [agent data boundaries](agents.md).

Limits are 10 MiB, 100 pages and 500,000 extracted characters per PDF. Password-protected documents must be unlocked first. There is no general-purpose text OCR. Pages without selectable text can still be viewed and digitized if the renderer supports their images and fonts. Very large embedded images, unusual font encodings and some codecs may not render correctly. The reader caps individual images at 16 million pixels and fits the page within 2400 × 3400 pixels. Check the original document for missing content.

## Evidence and provenance

- Imports open at the top of the library. Select any other title to switch papers. Click a page number to see the excerpt and, while the PDF is open, its rendered page. Page numbers count from the first PDF page. **Devices CSV** exports the grouped rows. **Export supporting evidence** includes field-level values, uncertainty, qualifiers and excerpts by category. Library JSON includes the underlying records, including repeated observations.
- **Device performance** groups explicitly labelled metrics in a single sentence or a single table row. A dash means the field was not identified for that group. No value is borrowed from another sentence. Summary tables may have the four columns Voc, Jsc, FF and PCE in different orders and use a separate units row. Unitless FF from 0 to 1 in a recognized table is read as a fraction. The reader compares print order and spatially aligned text for column-oriented PDFs. It can miss complex, merged or image-only tables. Scalar values never generate a curve.
- **Device stack** preserves the printed order of three or more separated layers and uses explicit chemical abbreviations. **Fabrication** and **Testing & stability** are grouped by nearby actions. A retention percentage describes change over time. It is separate from conversion efficiency. If the main paper omits experimental details, import the supporting PDF separately.
- These local rules can misidentify samples, background citations, simulated devices, processing steps, areas and test conditions. Check the source before comparing results. PDF metadata, reading order, missing glyphs, superscripts and fragmented words can also introduce errors.
- Up to 500 evidence items and 12 raw scan tables with 5000 points total are retained per document. Detection looks for two labeled columns with explicit voltage and current or current-density units, followed by at least three numeric rows. Lifetime tables require a time column with units and an identifiable normalized PCE or unit-qualified efficiency or retention column followed by at least two numeric rows. The per-page caps are eight tables and 2500 points. Unsupported layouts require manual review. Forward and reverse scans must be separated.

## Digitize a figure

Choose **Digitize J–V / I–V**. On unrotated pages with readable voltage (V) and current density (mA/cm²) labels and at least four equally spaced numeric ticks on each linear axis, the reader may detect the plot, zoom to it and prefill the tick limits. The outer labelled ticks can fall inside the frame. Verify the three markers against the printed ticks, then click a colored series to trace it. Change panels with **Plot**. Use **Recalibrate** if any marker is misplaced.

For embedded raster panels, the local reader searches for plot frames and checks the spacing of numeric tick labels. Color tracking proposes candidate traces. Inspect the overlay, units and sample identity. The optional review checkbox records your verification in the JSON provenance. A valid trace can be exported or sent directly. Curves with overlapping colors or low contrast may need manual correction.

For unrecognized axes, select the page manually. A page marked as a mention is only a keyword hit. Use level, linear axes only. Enter axis units and printed limits. Mark the lower left, lower right and upper left corners in that order. Zoom and scroll to inspect a small panel. For a plotted pixel at (x, y), the horizontal value is X₀ + (x − x₀)(X₁ − X₀)/(x₁ − x₀). The vertical value follows the same rule, accounting for downward image coordinates.

Pick points in one scan direction, including both intercepts and several points around the knee. **Trace color** follows a continuous path through the selected pixel, using chroma, stroke positions and changes in slope. The search window depends on image width and candidate density. Missing columns do not add samples. Longer gaps and abrupt steps are flagged on dense traces. When a PDF contains usable stroke paths, **PDF vector** candidates preserve the drawn geometry, including samples along curved segments. Markers, nearby series, line widths and antialiasing can shift or interrupt a trace. Check the magenta overlay. Add visible missing endpoints manually or use manual selection for gray or overlapping curves. Switching mode, page or closing the figure clears unsaved selections.

The displayed value per pixel is a scale estimate. Line thickness, calibration and image quality can introduce larger errors. Optional snapping sets only the closest sample on each axis to zero within two rendered pixels. Verify those crossings visually. Do not extrapolate a missing crossing.

Set the active area in cm² for raw current, and verify the incident power (default 100 mW/cm²). **Open in Analyst** uses the same polarity normalization, monotone-sweep checks and piecewise linear interpolation as a CSV import. A scan must cover zero voltage with nonzero current and exactly one nonzero-voltage current crossing. Analyst reports Voc, Jsc, FF, PCE and the maximum-power point. Sparse curves can distort the maximum. Compare results with the paper for the same sample and scan.

**J–V CSV** uses V and mA/cm² with original signs. **Source + data JSON** preserves the file name, DOI where available, page, method, axis units, original point values and figure calibration when applicable. Valid scans also include normalized points, metrics, power and any area conversion. Interpret all reconstructed curves as estimates.

## Digitize lifetime

Open **Digitize lifetime** to extract PCE versus time. Select the relevant figure and curve, then check the axes and the first point. Time can be in seconds, minutes, hours or days. Choose normalized PCE, retention in percent, absolute PCE in percent or absolute fractional PCE. For a raster plot, time defaults to hours and the y-axis choice is only a suggestion based on the scale. Confirm both before analysis.

**Open in Analyst** shows the observed duration, relative retention and the first downward crossing of 90% or 80% relative to the first sample. Time is elapsed from that sample. A flagged gap bracketing a crossing makes that time uncertain. A threshold that was never observed has no extrapolated value. Initial transients or a later first sample can make these times differ from the publication. **Lifetime CSV** converts to hours and percent, preserving the source ordinate's meaning. CSV has no separate gap flags. Keep the JSON and inspect the overlay before reusing incomplete data.

See [algorithm details and validation](curve-digitization.md) for the measurement protocol, synthetic fixtures, PDF regression and known limitations.

## Verification

Run `node --test tests/scholar*.test.mjs` for synthetic checks of metadata, units, sample labels, table recognition, calibration, tracing, file retention, CSV escaping and Analyst calculations. To exercise the browser without a published article, import the following synthetic text as a TXT file or print it to a text-layer PDF. The table should give Voc = 1.1 V and Jsc = 20 mA/cm².

```text
Synthetic cell
Glass/ITO/NiOx/Perovskite/C60/Ag
Spin coated at 3000 rpm and annealed at 110 °C for 20 min.
Voltage (mV) Current (mA)
0 2.0
500 1.9
900 1.7
1100 0
```

Use 0.1 cm² for this synthetic example only.

The following separate TXT example should report relative retention of 70%, T₉₀ of 40 h and T₈₀ of 50 h. The first sample in this example is at 20 h.

```text
Synthetic lifetime
Time (h),Normalized PCE
20,1
60,0.9
80,0.7
```
