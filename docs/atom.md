# Atom · local VASP helpers

The supplied [CsPbI₃ cell](../examples/POSCAR) is an ideal, unrelaxed cubic five-site example at a chosen lattice parameter of 6.30 Å. It provides a reproducible geometry check. It has no assigned experimental phase or predicted stability.

## Geometry

`analyzePOSCAR(text)` expects VASP 5+ element symbols, positive integer species counts, and a right-handed cell. Single scales, negative target volumes, three Cartesian scales, direct and Cartesian positions, and selective-dynamics flags are supported. Remove velocity or MD restart blocks first. The browser limit is 50,000 sites and 10 million text characters.

The module uses row lattice vectors in Å. It reports α, β and γ in degrees, volume in Å³ and the cell composition in input order. Sites retain the original periodic image. An inexpensive periodic duplicate check uses fractional coordinates rounded to eight decimal places. Inspect interatomic distances separately before any calculation.

## Draft files

`vaspInputs(text, {mode: 'static', encut: 520, kspacing: 0.20})` exports a normalized POSCAR, INCAR and Γ-centered KPOINTS. Use mode `relax` for fixed-cell ionic relaxation. The mesh count on each reciprocal vector is the ceiling of its length including 2π divided by the requested spacing in Å⁻¹. For the example, 0.20 produces 5×5×5. Using 0.18 produces 6×6×6, which includes the cubic R point.

Supply your own licensed POTCAR in the specified species order. Confirm plane-wave cutoff against ENMAX and check convergence, spin, dispersion, symmetry and sampling. These drafts use nonmagnetic PBE without spin–orbit coupling. For Pb and other heavy elements, assess spin–orbit coupling separately before interpreting electronic properties. No VASP process is started.

## Uploaded eigenvalues

`parseEIGENVAL(text)` reads sampled Kohn–Sham energies in eV from a static, neutral, nonmagnetic band insulator. Check neutrality and convergence independently. Each k-point must have the same number of doubly occupied bands, with 2/0 occupations within 0.001. Files with spin resolution, SOC, fractional occupations, overlapping edges, or insufficient bands are unsupported. The limit is 40 million text characters.

The fundamental gap is the sampled CBM minus the sampled VBM. The smallest vertical gap is computed at a common k-point. They are classed as direct when they agree within 10⁻⁶ eV. A sparse path can miss extrema, and absolute eigenvalues are relative to the calculation's energy reference. Validate any transfer to device models experimentally.

[POSCAR](https://vasp.at/wiki/index.php/POSCAR) · [KPOINTS](https://vasp.at/wiki/index.php/KPOINTS) · [EIGENVAL](https://vasp.at/wiki/index.php/EIGENVAL) · [BANDGAP](https://vasp.at/wiki/index.php/BANDGAP)
