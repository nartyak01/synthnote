#!/bin/bash
# Setup script — Synthnote

set -e

echo "=== Synthnote setup ==="

python3 -c "import sys; assert sys.version_info >= (3, 11), 'Python 3.11+ required'"
echo "Python version OK"

python3 -m venv .venv
# shellcheck disable=SC1091
source .venv/bin/activate

pip install -r requirements.txt

if [ ! -f .env ]; then
    cp .env.example .env
    echo "Created .env — fill OPENAI_API_KEY, DATABASE_URL, SUPABASE_*, STT_SERVICE_URL"
fi

echo ""
echo "Next steps:"
echo "  1. Edit .env with Supabase + API keys"
echo "  2. uvicorn src.main:app --reload --port 8000"
echo ""
echo "Frontend: cd frontend && npm install && npm run dev"
