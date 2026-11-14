# Файлы текущих этапов Desktop + Gemini

Незакоммиченные изменения предыдущего этапа сохранены. Backend/.env в Git не включён.

## Новые исходники

```text
backend/.python-version
backend/app/api/ai.py
backend/app/api/auth.py
backend/app/check_gemini.py
backend/app/core/ai_limits.py
backend/app/core/auth.py
backend/app/core/body_limit.py
backend/app/desktop.py
backend/app/integrations/gemini_client.py
backend/app/modules/ai_guide/recommendations.py
backend/app/modules/explore/catalog.py
backend/app/modules/route_planner/algorithm.py
backend/app/modules/wildlens/images.py
backend/tests/conftest.py
backend/tests/test_ai.py
backend/tests/test_auth.py
docs/GEMINI.md
docs/GEMINI_VALIDATION.md
docs/SIDECAR.md
docs/archive/hosting/README.md
docs/archive/hosting/render.yaml.disabled
frontend/src-tauri/Cargo.toml
frontend/src-tauri/binaries/README.md
frontend/src-tauri/build.rs
frontend/src-tauri/capabilities/main.json
frontend/src-tauri/icons/app.svg
frontend/src-tauri/icons/icon.ico
frontend/src-tauri/icons/icon.png
frontend/src-tauri/src/lib.rs
frontend/src-tauri/src/main.rs
frontend/src-tauri/tauri.conf.json
frontend/src/components/AiControls.tsx
frontend/src/lib/ai.test.ts
frontend/src/lib/ai.ts
frontend/src/lib/runtime.test.ts
frontend/src/lib/runtime.ts
```

## Изменённые файлы

```text
.gitignore
README.md
backend/.env.example
backend/app/core/config.py
backend/app/integrations/supabase.py
backend/app/main.py
backend/pyproject.toml
backend/requirements.txt
backend/tests/test_health.py
backend/uv.lock
docs/ARCHITECTURE.md
docs/DEPLOYMENT.md
docs/DEVELOPMENT.md
docs/FILES.md
docs/SECURITY.md
docs/VALIDATION.md
frontend/.env.example
frontend/package-lock.json
frontend/package.json
frontend/src/features/ai-guide/AiGuidePage.tsx
frontend/src/features/route-planner/RoutePlannerPage.tsx
frontend/src/features/wildlens/WildLensPage.tsx
frontend/src/lib/api.test.ts
frontend/src/lib/api.ts
frontend/src/lib/supabase.ts
frontend/src/main.tsx
frontend/src/styles.css
```

Корневые hosting-конфигурации выведены из использования на предыдущем этапе. Зависимости, .tools, .venv, .env, target/gen и build output исключены из списка.
