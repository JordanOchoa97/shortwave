WORKER_PORT ?= 8787
VITE_PORT ?= 5173
STATE_DIR ?= .wrangler/shortwave

export WORKER_PORT VITE_PORT STATE_DIR PUBLIC_ORIGIN DEFAULT_PUBLIC_ORIGIN

resolve_state = state="$$STATE_DIR"; case "$$state" in /*) ;; *) state="$$PWD/$$state";; esac

.PHONY: setup migrate dev-worker dev-frontend build start lint typecheck test-backend test-frontend integration concurrency persistence install-browsers e2e security verify

setup:
	sh scripts/local-env.sh npm ci --no-audit --no-fund
	sh scripts/local-env.sh uv sync --locked --project backend --python 3.13
	cd backend && sh ../scripts/local-env.sh env UV_PYTHON_DOWNLOADS=automatic uv run --locked pywrangler sync

migrate:
	@set -eu; $(resolve_state); \
	sh scripts/local-env.sh wrangler d1 migrations apply DB --config backend/wrangler.jsonc --local --persist-to "$$state"

build:
	sh scripts/local-env.sh npm run build --workspace @shortwave/frontend

dev-frontend:
	sh scripts/local-env.sh env SHORTWAVE_WORKER_PORT="$$WORKER_PORT" npm run dev --workspace @shortwave/frontend -- --port "$$VITE_PORT"

dev-worker: DEFAULT_PUBLIC_ORIGIN = http://127.0.0.1:$(VITE_PORT)
start dev-worker: build
	@set -eu; $(resolve_state); cd backend; set --; \
	public_origin="$${PUBLIC_ORIGIN:-$${DEFAULT_PUBLIC_ORIGIN:-}}"; \
	if [ -n "$$public_origin" ]; then set -- --var "PUBLIC_ORIGIN:$$public_origin"; fi; \
	sh ../scripts/local-env.sh env npm_config_offline=true uv run --locked pywrangler dev --config wrangler.jsonc --local \
		--ip 127.0.0.1 --port "$$WORKER_PORT" --inspector-port 0 --persist-to "$$state" "$$@"

lint:
	cd backend && sh ../scripts/local-env.sh uv run --locked ruff check --config pyproject.toml src tests ../scripts
	sh scripts/local-env.sh npm run lint --workspace @shortwave/frontend

typecheck:
	cd backend && sh ../scripts/local-env.sh uv run --locked mypy src tests
	sh scripts/local-env.sh tsc --project frontend/tsconfig.json

test-backend:
	cd backend && sh ../scripts/local-env.sh uv run --locked pytest

test-frontend:
	sh scripts/local-env.sh npm run test --workspace @shortwave/frontend

install-browsers:
	sh scripts/local-env.sh playwright install chromium --no-shell

integration concurrency persistence e2e:
	+sh scripts/local-env.sh env WORKER_PORT="$$WORKER_PORT" VITE_PORT="$$VITE_PORT" python3 -I -B scripts/verify_backend.py $@

security:
	sh scripts/local-env.sh python3 -I -B scripts/scan_secrets.py

verify: lint typecheck test-backend test-frontend security
	+$(MAKE) integration
	+$(MAKE) e2e
