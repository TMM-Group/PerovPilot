"""Interactive launcher. Collect optional credentials only for this process."""

import getpass
import os
import sys
import warnings


def configure():
    if not sys.stdin.isatty():
        return
    print("PerovPilot 0.10.0  |  1 DeepSeek   2 Kimi   3 Both   Enter Skip / use environment")
    choice = input("Enable models for this session (optional): ").strip()
    if choice not in ("1", "2", "3"):
        return
    for idx, name, key in (("1", "DeepSeek", "DEEPSEEK_API_KEY"), ("2", "Kimi", "MOONSHOT_API_KEY")):
        if choice not in (idx, "3"):
            continue
        if os.getenv(key) or (idx == "2" and os.getenv("KIMI_API_KEY")):
            print(name, "already configured.")
            continue
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            try:
                value = getpass.getpass(f"{name} API key (hidden, Enter to skip): ").strip()
            except getpass.GetPassWarning:
                print("Hidden input unavailable. Use environment variables.")
                return
        if value:
            os.environ[key] = value


if __name__ == "__main__":
    configure()
    from .server import serve
    print("Open http://127.0.0.1:8765/ after startup. Ctrl+C to exit.")
    serve()
