import getpass
import os
import unittest
from unittest.mock import patch
from perovpilot import start


class SessionLaunch(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {}, clear=True))
        self.enterContext(patch("sys.stdin.isatty", return_value=True))
        self.enterContext(patch("builtins.print"))

    @patch("builtins.input", return_value="3")
    @patch("getpass.getpass", return_value="example")
    def test_uses_existing_and_hidden_prompt(self, hidden, _):
        os.environ["KIMI_API_KEY"] = "existing"
        start.configure()
        hidden.assert_called_once()
        self.assertEqual(os.environ["DEEPSEEK_API_KEY"], "example")
        self.assertEqual(os.environ["KIMI_API_KEY"], "existing")
        self.assertNotIn("MOONSHOT_API_KEY", os.environ)

    @patch("builtins.input", return_value="2")
    @patch("getpass.getpass", side_effect=getpass.GetPassWarning())
    def test_no_echo_fallback(self, hidden, _):
        start.configure()
        self.assertFalse(os.environ)

    @patch("builtins.input", return_value="")
    @patch("getpass.getpass")
    def test_default_skips_keys(self, hidden, _):
        start.configure()
        hidden.assert_not_called()
