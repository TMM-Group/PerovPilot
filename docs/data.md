# Atlas, ShanHai and local models · 数据与建模

## 中文操作

1. 打开 **数据分析 → 文献数据 → 器件数据 → 同步器件**。首次下载公开器件表并校验行数、列名和 SHA-256。以后进入此页自动检查版本。上游按完整 Parquet 文件发布，内容变化时需下载新版文件，浏览器按器件 ID 增量写入新增、修改和撤回的记录。无网络时仍可查询已有缓存。浏览器禁用 IndexedDB 时仅当次会话可用。
2. 按数据集（PDP v1.0.1、NOMAD、PERLA Extract v2）、组分、传输层、结构或 DOI 筛选。点击器件 ID，查看层序、Jsc、FF、T80 和测试条件。缺失值显示为破折号。勾选 **文献库中已有 DOI** 查看已导入文献对应的器件。点击论文年份可在文献助手查 DOI。同篇论文可能包含多个器件，请对照样品编号和测试条件。
3. 点击 **用于 PCE 训练 → 训练 3 个模型**。默认按 DOI 分组交叉验证，比较岭回归、随机森林和梯度提升树。点击模型名称切换预测图、残差图和 SHAP。CSV 包含全部折外预测及 Atlas 编号。SHAP 的 JSON 包含特征顺序、背景样本行号、所解释的样本及其预测与贡献值。更换页面前请导出，历史记录只存摘要。
4. 打开 **文献数据 → J–V 分析 → 获取曲线**，选择实验曲线后可进入器件仿真进行拟合。数据来自 D. Kim 等人，限非商业用途，请保留来源和许可说明。
5. 在 **文献数据** 选择原始 J–V、EQE、稳定性或寿命与老化并点击 **加载序列**。可查看剑桥 EQE 或原始电流符号的 J–V、PERLA 稳定性及 Hartono 老化曲线。选择样品和指标后下载 CSV。老化数据按输入的样品编号分块读取，每 10 分钟采样一次，保持率以首次 PCE 为基准。请保留导出文件内的 DOI、来源和使用条款。
6. 在 **文献助手** 导入山海 RIS，或选择文献根目录的 `.shanhai/catalog.json` 本地预览并按页合并。重复导入时优先使用 DOI，再按山海编号或规范化标题和年份去重。不同 DOI 分开保留。仅导入题录及可用摘要，正文与私有笔记留在山海。不要导入含本地令牌的 HTML。

### 导入个人数据

**数据分析 → 用户导入** 可读取两列 J–V、EQE 或器件寿命数据。请先下载对应示例核对单位。EQE 积分仅覆盖实测波段与 AM1.5G 参考光谱的重叠部分。寿命以首个测量值为基准，按首次穿越 90% 和 80% 的相邻数据点作线性插值，未达到阈值时不外推。请在离开前下载完整数据，大曲线的历史记录仅保留约 2500 个采样点。

**文献数据 → 本地文献** 列出文献助手提取的同组器件参数，可回到原文核对。**机器学习** 的预测、残差与 SHAP 通过结果区选项卡切换。

### 直接连接山海全文索引

先在 [山海 2.1](https://github.com/TMM-Group/ShanHai-Library/blob/main/docs/Search-MCP.md) 更新全文索引。下列为 Windows PowerShell 示例。在 PerovPilot 根目录运行，路径请指向本机可信的山海程序和文献根目录。

```powershell
$env:PEROVPILOT_SHANHAI = 'D:\Apps\ShanHai-Library\shanhai.py'
$env:PEROVPILOT_LIBRARY = 'D:\Papers'
.\start-local.cmd
```

打开本地版 PerovPilot，在 **文献与知识** 输入 `body:CsPbI3 AND si:Hysteresis`。停顿 550 毫秒后自动查询本机索引，按页返回题名、DOI、年份、期刊和正文或 SI 的命中页码。每次查询启动新的只读连接，山海更新后再次检索即可。需在设置中另外授权 Pilot 使用索引。使用外部模型时，匹配的题名和 DOI 等摘要信息可能发送至所选服务商。网页静态版可导入题录，直接检索本地索引需要本地服务。

## Atlas access and reproducibility

**Analyst → Perovskite Atlas → Sync devices** requests the [manifest](https://tmm-group.github.io/Perovskite-Atlas/data/manifest.json) and the corresponding Parquet snapshot over HTTPS. Search and training run in the browser. A cached snapshot is checked each time the Atlas tab opens. An unchanged digest skips the Parquet download. A changed digest triggers a full download, validation and an incremental transaction for the selected columns in IndexedDB. The previous snapshot remains available after an integrity or network failure. Settings can clear the cache. No background service runs with the tab closed.

Select PDP v1.0.1, NOMAD or PERLA Extract v2 by dataset name. This filter applies to the training subset as well as the device table. Click an ID to inspect the reported stack, Jsc, FF, T80 and experimental conditions. Missing values appear as a dash. Device search accepts combinations of labels, article metadata and identifiers. **DOIs in Scholar** matches imported references to device publications. Check the original sample, stack and measurement protocol before combining records. A shared DOI does not identify a unique device or curve.

Training takes rows with a DOI, absorber and both transport layer labels, a known p–i–n or n–i–p architecture, single-cell status, PCE in [0,100] percent and AM 1.5 illumination at 100 mW/cm². The 11 binary inputs encode p–i–n architecture and the presence of Cs, FA, Br, Sn, TiO2, SnO2, PCBM, Spiro, PTAA or NiO in the relevant layer labels. A missing token does not rule out the material. These simple descriptors omit process details, stoichiometry and many chemical differences. Treat this as a screening baseline. Predicted PCE can be imprecise.

### Experimental curves and ageing

Choose a collection and click **Load series**. The browser fetches the selected resource separately from the Parquet table. These collections have their own IDs. CSV exports contain the selected points, units, attribution, DOI, terms and any retention calculation. Check the source terms before reuse.

- Cambridge [Apollo](https://doi.org/10.17863/CAM.120938) provides EQE versus wavelength and J–V with the original current sign. The separate **Cambridge experimental J–V** controls normalize the current sign before analysis and fitting. Both uses are subject to [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
- PERLA Extract contains [control and modified devices](https://doi.org/10.1021/acsaem.9b01928). Select daily PCE, Voc, Jsc or FF. Consult the [Atlas source notices](https://github.com/TMM-Group/Perovskite-Atlas/blob/main/public/notices.txt).
- [Hartono et al. (2023), Zenodo](https://doi.org/10.5281/zenodo.8185883), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The browser requests the index and a block containing the chosen sample. Enter its numeric ID and click **Show**. Sample time is i/6 hours from the first observation. Retention is 100 times the current PCE divided by the first PCE. CSV retains all sample points.

## Model comparison and interpretation

- Select **Machine learning** to use a numeric CSV or the synthetic demo. Choose 1–24 predictors and 2–10 folds. Check feature units and exclude values that reveal the target, such as measured Voc, Jsc and FF when predicting PCE. Keep related samples together in a study or batch group. The maximum is 50,000 rows or 8 MB.
- Models share deterministic, balanced folds. By default all Atlas devices with the same lowercased DOI are held out together. The requested fold count is capped at the number of distinct groups. Reported R², MAE and RMSE use pooled out-of-fold predictions. Ranking by MAE uses the same data as evaluation. Validate on independent studies before use.
- Ridge regression standardizes within each training fold. The random forest uses 24 bootstrap trees of depth ≤5 with a random subset of features per split. Gradient boosting uses 40 residual trees of depth ≤3 and learning rate 0.12. Both use training-only histograms with 24 bins. Seeds for the fold shuffle, tree sampling and explanations are 37, 173 and 317.
- Interventional SHAP explains the model refitted on all rows. For up to 128 seeded sample rows, contributions are exact relative to the selected empirical background of up to 32 rows. Global bars show the mean absolute contribution over the explained sample. Ridge uses the coefficient times the difference from the background mean. For each tree leaf and observation/background pair, a path specifies required and excluded features. The implementation accumulates the exact Shapley weights of these conditions, respecting repeated splits. Contributions plus the background mean prediction are checked against each refit prediction. Correlated features can yield implausible combinations. SHAP describes this model and background, without establishing causality.
- Export predictions and SHAP before switching views. History retains the comparison and a limited plot sample and examples. Records and background indices are one-based, excluding the CSV header. Link to Atlas via the exported prediction CSV.

## Local ShanHai search

Import RIS or preview a ShanHai `catalog.json` locally. To search the full text on macOS or Linux, first update the index in ShanHai, then launch PerovPilot with its normal Python environment.

```sh
export PEROVPILOT_SHANHAI="$HOME/Apps/ShanHai-Library/shanhai.py"
export PEROVPILOT_LIBRARY="$HOME/Papers"
python -m perovpilot.server
```

Use absolute paths to a trusted application and the indexed library root. The service uses its own Python interpreter to run the configured script. Open Scholar and enter a query such as `body:CsPbI3 AND si:Hysteresis`. Each request creates a short-lived read-only MCP session. The browser can pass only a 1–360 character query and a nonnegative offset to `POST /api/shanhai`. The bridge calls `shanhai_search` with SI enabled, returns at most 25 records per page with up to five hit locations each, and omits paths, excerpts and notes. Repeating a search picks up changes to the upstream index. Merge retains local papers even if a record has disappeared upstream. Pilot access to the live index requires separate session consent in Settings. When using a model, matched bibliographic metadata may be sent to the selected service.

## Acknowledgements

Please cite [Perovskite Atlas and its source notices](https://github.com/TMM-Group/Perovskite-Atlas#data-sources-and-acknowledgements), [ShanHai Library](https://github.com/TMM-Group/ShanHai-Library) and relevant original studies. Source files are retrieved only on demand.

- [Jacobsson et al.](https://doi.org/10.1038/s41560-021-00941-3), [PDP archive](https://doi.org/10.5281/zenodo.5837035) and NOMAD data via Atlas, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [Shabih et al., PERLA Extract](https://doi.org/10.48550/arXiv.2601.17807), [source notices](https://github.com/TMM-Group/Perovskite-Atlas/blob/main/public/notices.txt).
- [D. Kim et al.](https://doi.org/10.1021/acsenergylett.5c02004), University of Cambridge [Apollo dataset](https://doi.org/10.17863/CAM.120938) via Atlas, [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), **noncommercial use only**. PerovPilot normalizes current polarity for analysis and estimates the maximum by piecewise interpolation.
