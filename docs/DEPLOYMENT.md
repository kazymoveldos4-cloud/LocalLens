# Vercel + Render

Конфигурации подготовлены; развёртывание и push не выполняются автоматически.

## Backend (Render)

Использовать корневой `render.yaml`: rootDir backend, build `pip install -r requirements.txt && pip install --no-deps .`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health `/api/health`. Автодеплой выключен. Для полностью повторяемой установки можно заменить build на `uv sync --frozen --no-dev`, а start на `uv run --frozen uvicorn ...`, предварительно обеспечив наличие uv на хостинге.

Переменные: `APP_ENV=production`, `CORS_ORIGINS=["https://YOUR-PROJECT.vercel.app"]` (JSON-строка), опционально обе `SUPABASE_URL` и `SUPABASE_PUBLISHABLE_KEY`. Не оставлять localhost в production. Не использовать wildcard для preview deployments: добавлять конкретные доверенные origins отдельно. Пользовательские данные не должны попадать в общие preview базы.

## Frontend (Vercel)

Root Directory — корень репозитория, Framework preset — Other; использовать `vercel.json`. Сборка устанавливает frontend через npm ci и создаёт frontend/dist. Настроен SPA fallback с исключением /api, чтобы backend URL не маскировался HTML.

Задать `VITE_API_BASE_URL=https://YOUR-API.onrender.com` до сборки. Иначе /api будет запрашиваться у Vercel, где Python backend отсутствует. При необходимости задать публичные Supabase URL/publishable key. VITE-переменные встраиваются в bundle и доступны пользователю; любые AI/secret/service_role ключи здесь запрещены. После изменения env нужен redeploy.

После деплоя проверить HTTPS backend health, статус на главной frontend, прямой переход на /explore, успешный CORS preflight от собственного origin и отказ постороннему origin. Supabase configured не означает проверку соединения/прав.

Настройка геолокации отключена Permissions-Policy до реализации сценария с явным согласием. Карта без геолокации не требует этого разрешения. Desktop/Tauri в этот этап не входит.
