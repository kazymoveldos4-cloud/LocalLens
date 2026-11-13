# LocalLens

Фундамент приложения о местных местах и культуре. React + TypeScript + Vite, отдельный Python FastAPI backend, подготовка Supabase. Этап 1: навигация, стартовые страницы и реальный health-запрос. Карты, места, авторизация, сохранение, загрузки и AI ещё не реализованы.

## Структура

```text
frontend/
  src/app/                 # App, Layout, navigation
  src/components/          # ApiStatus, SectionPage
  src/features/            # home, explore, hidden-gems, culture,
                           # saved, route-planner, ai-guide, wildlens
  src/lib/                 # API contract, tests, public Supabase client
  src/styles.css
backend/
  app/api/health.py        # GET /api/health
  app/core/config.py       # Environment validation and CORS
  app/integrations/        # Unprivileged Supabase client factory
  app/modules/             # Separate packages for upcoming features
  tests/                   # API, CORS, config checks
  pyproject.toml
  uv.lock                  # Reproducible Python dependencies
  .env.example
frontend/.env.example
vercel.json                # Frontend deployment from repository root
render.yaml                # Separate Python service
docs/                     # Architecture, collaboration, security, deployment
```

## Локальный запуск

Нужны Node.js 22.12+ (рекомендуется 24 LTS), Python 3.12+ и uv. На Windows используйте `npm.cmd`, если PowerShell блокирует `npm.ps1`. Команды из корня репозитория, каждый сервер — в отдельном терминале.

```powershell
Copy-Item frontend/.env.example frontend/.env
Copy-Item backend/.env.example backend/.env
npm.cmd --prefix frontend ci
uv sync --project backend --extra dev --frozen
```

Терминал 1 (backend; запуск из backend обеспечивает чтение backend/.env):

```powershell
cd backend
uv run --frozen uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Терминал 2:

```powershell
npm.cmd --prefix frontend run dev
```

Открыть http://127.0.0.1:5173. На главной отображается результат настоящего запроса `/api/health` через Vite proxy. Backend: http://127.0.0.1:8000/api/health, Swagger: http://127.0.0.1:8000/docs.

Если uv установлен локально при подготовке проекта, используйте `C:\Users\User\Desktop\LocalLens\.tools\uv\uv.exe` вместо `uv`. `.tools` и виртуальное окружение исключены из Git. Альтернатива без uv: `python -m venv backend/.venv`, затем `backend/.venv/Scripts/python.exe -m pip install -e './backend[dev]'`; запускать uvicorn из backend через `.venv/Scripts/python.exe -m uvicorn ...`.

## Проверки

```powershell
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
cd backend
uv run --frozen pytest -q
uv run --frozen ruff check .
```

Сборка не требует ключей Supabase. `/api/health` возвращает `status`, `service`, `version`, `supabase_configured`. Последнее означает наличие настроек, а не успешный запрос к базе. При недоступном backend интерфейс показывает ошибку и кнопку повторной проверки.

## Supabase

Заполнить обе пары URL/ключ в соответствующих `.env`. Используются только современные публичные `sb_publishable_` ключи; service_role и secret ключи запрещены. Не добавлять приватные ключи в `VITE_*`: эти значения доступны браузеру. Без настроек приложение запускается, Supabase client равен `null` / `None`.

Подключение к настоящему проекту и проверка RLS требуют ваших настроек и выполняются на следующем этапе. Текущий backend не использует привилегированную PostgreSQL-роль и не предоставляет endpoints приватных данных.

## Документация

- [Архитектура](docs/ARCHITECTURE.md)
- [Работа двух разработчиков и следующие задачи](docs/DEVELOPMENT.md)
- [Требования безопасности](docs/SECURITY.md)
- [Развёртывание Vercel + Render](docs/DEPLOYMENT.md)
- [Результаты проверки](docs/VALIDATION.md)

Push, деплой и изменения внешней базы автоматически не выполняются.
