# 晶体结构库与配色来源 · Structure sources and palettes

在「晶体计算 → 晶体结构 → 结构库」选择数据库，按化学式或条目编号筛选。选择条目后，可直接下载 POSCAR，或用「载入结构」更新查看器。编号链接打开原始记录，许可链接打开数据条款。下载的是几何结构，数据库中的能量、力、波函数和其他计算结果需另行获取。发表或再分发前，请核对物相、原始计算设置与相应来源的许可。

| 数据源 | 可用范围 | 访问方式 |
| --- | --- | --- |
| Alexandria PBE | 8 条离线参考结构，在线查询每次检查前 12 条结果 | 按化学式联网查询，无需密钥 |
| Materials Project | 按化学式或 MP 编号查询，最多 12 条，支持导入 MP JSON | 用户提供临时密钥，或直接导入已有文件 |
| 卤化物、氧化物、氮化物钙钛矿 | 分别为 53、95、12 个 Alexandria PBE 候选结构 | 离线检索、载入和下载 |
| JARVIS-DFT 2D | 1,099 个单层结构，保留原始真空层 | 离线检索、载入和下载 |
| WMD 杂化卤化物 | 20 个 PBEsol 文件的索引，包括 MAPbI₃、FAPbI₃ 与部分无机卤化物 | 离线筛选索引，载入或下载时从 GitHub 读取 |

输入可用普通数字或下标。MA、FA 开头且后接 Pb、Sn 或 Ge 时，按 CH₆N、CH₅N₂ 展开。筛选优先匹配约化计量比或完整编号，无精确命中时再尝试文本片段。不同来源可能包含相同材料或记录。浏览器中的原子颜色、连线、八面体与重复晶胞仅用于显示，导出 POSCAR 保留原胞的数据与元素顺序。

## Alexandria PBE

[Alexandria](https://alexandria.icams.rub.de/datasets.html), Schmidt et al., [3D PBE structures](https://doi.org/10.1002/adma.202210788), [Alexandria citation and licensing](https://alexandria.icams.rub.de/about.html). The linked dataset and the derived records in this project are offered under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Example source record [agm002154528](https://alexandria.icams.rub.de/pbe/v1/structures/agm002154528).

The live client queries the [OPTIMADE endpoint](https://alexandria.icams.rub.de/pbe/v1/structures) by reduced formula. It checks the first 12 records for ordered three-dimensional cells and matching composition. The [eight reference structures](../src/atomReferences.js) are also available without a connection. Some appear in the perovskite subset.

The [offline catalog](../src/structureCatalog.json) contains an additional index of 160 selected perovskite candidates across 43 compositions. For each of 44 target compositions, up to 100 records were requested with `chemical_formula_reduced`. Candidates were ordered by increasing reported hull distance, treating missing sort values as zero, and at most one passing structure was retained per composition and database space group. No hull distance or experimental stability is inferred from inclusion.

For ABX₃ and A₂BB′X₆ candidates the filter looked for corner-sharing shells. For each B center, X neighbors were enumerated using shifts −2 through 2 in each periodic direction after folding fractional differences into [0, 1). The six nearest X distances had to satisfy d₆ ≤ 1.45 d₁ and d₇ ≥ 1.08 d₆. Each X had to link two B centers with a B–X–B angle greater than arccos(−0.40), about 114°. This heuristic can miss distorted structures or include other topologies. Confirm individual phases before use.

## JARVIS-DFT 2D

Kamal Choudhary, [JARVIS-DFT 2D dataset](https://doi.org/10.6084/m9.figshare.6815705), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [dataset license metadata](https://api.datacite.org/dois/10.6084/m9.figshare.6815705), [Choudhary et al.](https://doi.org/10.1038/s41524-020-00440-1), [NIST OPTIMADE service](https://jarvis.nist.gov/optimade/jarvisdft/) and the [JVASP-664 entry](https://www.ctcms.nist.gov/~knc6/static/JARVIS-DFT/JVASP-664.xml).

The snapshot takes ordered structures with `_jarvis_source = dft_2d` and `_jarvis_typ = SingleLayer` from the [structures feed](https://jarvis.nist.gov/optimade/jarvisdft/v1/structures/?filter=nelements%3E%3D1&page=1), deduplicated by JID. Four entries with inconsistent species counts were omitted (JVASP-60545, JVASP-27866, JVASP-28027, JVASP-20042). The result is a subset of the source database.

The viewer identifies the largest periodic gap by projected interplanar distance, recenters the layer for display, and repeats only the in-plane directions. Inspect the vacuum direction in unusual or tilted cells. The space group refers to the three-dimensional periodic cell with vacuum. The original periodic geometry is used for downloads and VASP input.

### Changes to the two offline datasets

The 2026-12 snapshot stores source ID, display formula, reported space-group number, species, counts, lattice vectors in Å and fractional coordinates. Cartesian coordinates were converted to fractional coordinates, sites grouped by species, and the first two lattice vectors exchanged where necessary to obtain right-handed cells. Coordinates and lattice entries are rounded to 11 decimal places. Where a formula needed formatting, the site counts were reduced. POSCAR titles retain the source ID. Preserve source attribution, license and modification information when sharing adapted records.

## WMD hybrid halides

[WMD-group/hybrid-perovskites](https://github.com/WMD-group/hybrid-perovskites/tree/fe4b188d5c7549050d9994c64bc86636968addd6), [upstream GPL v2 license](https://github.com/WMD-group/hybrid-perovskites/blob/fe4b188d5c7549050d9994c64bc86636968addd6/LICENSE.md). The project ships a [file index](../src/structureWmd.json) containing paths, composition labels, phase or year labels, and site counts. It bundles no upstream source code or structures. The browser fetches an individual POSCAR from the pinned GitHub revision only on load or download, checks the composition and site count, and discards any trailing velocity block. Check the upstream publication and license for the selected file.

## Materials Project

See the [official API guide](https://docs.materialsproject.org/downloading-data/using-the-api/getting-started), [account dashboard](https://next-gen.materialsproject.org/dashboard), [OpenAPI definition](https://api.materialsproject.org/openapi.json) and [Materials Project terms](https://materialsproject.org/about/terms). The app bundles no MP data. Follow the data terms and attribution requirements for the individual records you obtain.

Direct search sends a temporary user key in the `X-API-KEY` header to `https://api.materialsproject.org/materials/summary/` with redirects disabled. It requests `material_id,formula_pretty,structure,symmetry`, using `formula` or `material_ids` and legacy-format IDs. The key field is cleared on submission. The app does not save the key in browser storage, query URLs, downloaded scripts, or structures.

If browser cross-origin rules block access, use either option below.

- When using the local server on port 8765, explicitly select the local relay to send the key and query in a same-origin POST to `/api/materials-project` for forwarding to MP. Use only a local server you trust.
- Choose **Local query and JSON import**, download the current query, and run `python3 mp-query.py` in a terminal. Enter the key when prompted. Import the resulting `mp-structures.json` in the same panel. Move any existing output file first. The script refuses to overwrite it.

Import accepts a summary response with a `data` array, an array of summary records or one record. Each needs a valid MP identifier and an ordered pymatgen Structure. The import limit is 10 MB and 1,000 records. Incomplete or disordered records are skipped. Testing of the authenticated path used simulated API responses without a private account key.

## 晶体配色 · Crystal palettes

在查看器中按元素切换配色，或点击图例单独调整。切换配色不改变晶体坐标、化学键判定或 POSCAR 数据。比较同一化学式的不同晶相时，可用固定的元素颜色。对于 CsPbI₃，Alloy 用红色、青绿色、紫色分别表示 Cs、Pb、I。若需要更多对比，可选 Phonon Studio 或 Okabe–Ito，并打开元素标签。

| Palette | Assignment and source |
| --- | --- |
| PerovPilot | Built-in default. An element missing from another fixed table also uses this default. |
| VESTA, Jmol | RGB values from pymatgen’s [ElementColorSchemes.yaml](https://github.com/materialsproject/pymatgen/blob/349ab92fdd819c52a5f55a5226ab8dd958fe07af/src/pymatgen/vis/ElementColorSchemes.yaml), converted to hexadecimal. The tables share several colors, including Cs, Pb and I. |
| Alloy | The [MatterViz comparison](https://matterviz.org/periodic-table/element-colors) shows this scheme alongside Jmol and VESTA. The [source table](https://github.com/janosh/matterviz/blob/8b41e5eaf33699c3cfe24967965698fb451d0adc/src/lib/colors/alloy-colors.json) contains 109 RGB entries. |
| CPK / RasMol | The classic CPK scheme uses 16 colors for 109 elements. The 28 specific assignments come from the [mendeleev database](https://github.com/lmmentel/mendeleev/blob/5bf96927199a822f0a86e6d63c72949c16de1c39/mendeleev/elements.db) `cpk_color` field. The other entries use the classic pink fallback. All 109 assignments were checked against the [Jmol comparison of RasMol colors](https://jmol.sourceforge.net/jscolors/#Atoms). Cs and Pb both use `#ff1493`. Enable labels to distinguish them. |
| MOLCAS GV | The `molcas_gv_color` field from the same [mendeleev database](https://mendeleev.readthedocs.io/en/stable/notebooks/visualizations.html) covers 103 elements. Colors differ from the Jmol table for H, C, N, O, F, S and Cl. |
| Phonon Studio | The [eight original colors](https://github.com/TMM-Group/Phonon-Studio/blob/95a9667b0d9c0c275f404f45784c75c63c87db1e/src/crystal.js#L3-L31) are assigned to distinct species in first-occurrence order. |
| Okabe–Ito | The eight RGB values recommended by Masataka Okabe and Kei Ito in [Color Universal Design](https://jfly.uni-koeln.de/color/#pallet), reordered here to begin with blue, orange and bluish green. This is a categorical option for readers with color vision differences. |

Phonon Studio and Okabe–Ito cycle after eight distinct elements. Reordering species in a file can change these colors. For comparisons, check each legend and use labels alongside color. The [palette module](../src/crystalPalette.js) runs offline. See [third-party notices](../THIRD_PARTY.md#structure-library-and-display-palettes) for the source licenses.

[pymatgen license](https://github.com/materialsproject/pymatgen/blob/349ab92fdd819c52a5f55a5226ab8dd958fe07af/LICENSE)

```text
The MIT License (MIT)
Copyright (c) 2011-2012 MIT & The Regents of the University of California,
through Lawrence Berkeley National Laboratory

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
