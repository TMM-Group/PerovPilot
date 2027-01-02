#!/bin/sh
# Use sh start-local.sh from the unpacked release, including paths with spaces.
set -eu
cd "$(dirname "$0")"
if [ ! -f dist/index.html ]; then
  echo "Missing dist/index.html. Download the release ZIP or run npm ci && npm run build first." >&2
  exit 1
fi
if [ ! -x .venv/bin/python ]; then
  "${PYTHON:-python3}" -m venv .venv
fi
py=.venv/bin/python
"$py" -c "import sys; sys.version_info >= (3,11) or sys.exit('PerovPilot requires Python 3.11 or later')"
stamp=.venv/perovpilot-ready
if ! cmp -s requirements.txt "$stamp"; then
  "$py" -m pip install -r requirements.txt
  cp requirements.txt "$stamp"
fi
exec "$py" -m perovpilot.start
