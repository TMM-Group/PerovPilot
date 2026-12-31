## PerovPilot v0.7.0

[Open PerovPilot](https://tmm-group.github.io/PerovPilot-Web/?v=0.7.0) · [中文快速入门](https://github.com/TMM-Group/PerovPilot/blob/v0.7.0/docs/quickstart.zh-CN.md)

- Review the 3D device schematic in Scholar. Separate the layers, inspect the stack and return to the source.
- Extract J–V, I–V and PCE retention curves from papers. Review PDF vector paths or pixel traces, inspect the equations and references, and export CSV or provenance JSON. T₈₀ and T₉₀ use the first observation and exclude flagged gap crossings. [Methods and tests](https://github.com/TMM-Group/PerovPilot/blob/v0.7.0/docs/curve-digitization.md)
- Browse perovskite and JARVIS 2D structures, query Materials Project with your own key or load additional hybrid halides. The crystal viewer adds Jmol and VESTA display presets. [Data and licensing](https://github.com/TMM-Group/PerovPilot/blob/v0.7.0/docs/structure-sources.md)
- Import calculation results on the left and view data on the right. Set Eg, Eda, film thickness and temperature before importing an SLME spectrum. See the calculation assumptions and reference below the results.
- Switch between light and dark modes from the header.

The standalone HTML includes the local viewer, reference structures and curve tools. Online databases need a connection. Use the ZIP for the optional Python service. Browser access to Materials Project depends on cross-origin permissions. A local query and JSON import are also supported.
