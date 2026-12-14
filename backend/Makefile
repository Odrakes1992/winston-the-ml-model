# Run from backend/. Uses .venv directly, so no need to activate it.
PY := .venv/bin/python
BT ?=   # optional business type, e.g. make train BT=uk_property
BT_ARG := $(if $(strip $(BT)),--business-type $(strip $(BT)),)

.PHONY: help install serve ui train report import reload lint format

help:   ## Show available commands
	@grep -E '^[a-z]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-8s %s\n", $$1, $$2}'

install: ## Create .venv and install backend + frontend dependencies
	test -d .venv || python3 -m venv .venv
	$(PY) -m pip install -r requirements.txt
	cd ../frontend && npm install

serve:  ## Start the API on http://localhost:8000 (docs at /docs)
	$(PY) -m uvicorn app.main:app --reload --port 8000

ui:     ## Start the annotation UI (run alongside `make serve`)
	cd ../frontend && npm run dev

train:  ## Evaluate + train + save models (BT=uk_property for one type)
	$(PY) scripts/train.py $(BT_ARG)

report: ## Evaluate only: CV report + label conflict warnings, saves nothing
	$(PY) scripts/train.py --no-save $(BT_ARG)

import: ## Import an MTD JSON dump: make import FILE=data/imports/x.json [TRUST=1] [DRY=1]
	@test -n "$(FILE)" || { echo "Usage: make import FILE=data/imports/dump.json [TRUST=1] [DRY=1] [BT=...]"; exit 1; }
	@test -f "$(FILE)" || { echo "Error: file not found: $(FILE)"; exit 1; }
	@$(PY) scripts/import_records.py "$(FILE)" $(BT_ARG) $(if $(TRUST),--trust) $(if $(DRY),--dry-run) \
		|| { echo "Import failed - nothing was written. See the error above."; exit 1; }

reload: ## Tell a running API to load newly trained models
	curl -s -X POST http://localhost:8000/reload; echo

lint:   ## Check code with ruff
	$(PY) -m ruff check app scripts

format: ## Format code with ruff
	$(PY) -m ruff format app scripts
