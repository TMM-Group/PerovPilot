"""Numerical checks independent of the web service."""

import json
import unittest

import numpy as np

from perovpilot.drift import _Absorber, _bernoulli, simulate


class DriftTests(unittest.TestCase):
    def test_bernoulli_regular_at_zero(self):
        b, derivative = _bernoulli(np.array([-1e-9, 0, 1e-9]))
        np.testing.assert_allclose(b, 1, rtol=1e-8)
        np.testing.assert_allclose(derivative, -0.5, rtol=1e-8)

    def test_dark_zero_bias_equilibrium(self):
        film = _Absorber(500, 10, 100, 0, 25, 1.55, 300, 100)
        dark = film.solve(0)
        self.assertLess(abs(dark.j), 1e-7)
        _, n, p = dark.state.T
        np.testing.assert_allclose(n * p / film.ni**2, 1, rtol=5e-5)

    def test_photovoltaic_quadrant(self):
        answer = simulate()
        json.dumps(answer, allow_nan=False)
        metrics = answer['metrics']
        curve = answer['curve']
        self.assertAlmostEqual(metrics['voc'], 1.19707, delta=0.0001)
        self.assertLess(metrics['jsc'], answer['j_generation'])
        self.assertAlmostEqual(metrics['pce'], metrics['vmp'] * metrics['jmp'])
        self.assertAlmostEqual(metrics['ff'] * metrics['jsc'] * metrics['voc'] / 100,
                               metrics['pce'])
        self.assertTrue(all(b['v'] > a['v'] for a, b in zip(curve, curve[1:])))
        self.assertEqual(curve[0], {'v': 0, 'j': metrics['jsc']})
        self.assertEqual(curve[-1], {'v': metrics['voc'], 'j': 0})
        for key in ['current_error', 'balance_error']:
            self.assertLess(answer[key], 1e-6 * answer['j_generation'])

    def test_poisson_and_mirror_symmetry(self):
        answer = simulate()
        profile = answer['profile']
        n, p, phi = [np.array([row[key] for row in profile]) for key in ['n', 'p', 'phi']]
        np.testing.assert_allclose(n, p[::-1], rtol=1e-7)
        self.assertAlmostEqual(phi[-1], answer['built_in_v'])
        dx = 500e-7 / 100
        # epsilon0 is expressed in F/cm, q in coulomb.
        expected = dx**2 * 1.602176634e-19 * (n - p)[1:-1] / (25 * 8.85418782e-14)
        np.testing.assert_allclose(np.diff(phi, n=2), expected, atol=1e-10, rtol=1e-6)

    def test_grid_refinement(self):
        a, b = simulate(cells=100), simulate(cells=200)
        for key in ['voc', 'pce', 'jsc', 'ff']:
            self.assertLess(abs(a['metrics'][key] - b['metrics'][key]), 0.001)

    def test_inputs(self):
        for args in [{'mobility': 0}, {'epsilon_r': float('inf')},
                     {'bandgap_ev': float('nan')}, {'lifetime_ns': True},
                     {'cells': 60.5}, {'generation': 1e22, 'thickness_nm': 1000}]:
            with self.subTest(args=args), self.assertRaises(ValueError):
                simulate(**args)


if __name__ == '__main__':
    unittest.main()
