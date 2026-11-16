# LocalLens

Windows Desktop-приложение для изучения мест и культуры. Основной язык — Python 3.12; бизнес-логика и AI находятся в FastAPI. Интерфейс — React + TypeScript + Vite, desktop shell — Tauri 2, база и авторизация — Supabase PostgreSQL/Auth. Совместная разработка двух человек через GitHub.

Работающие страницы, Layout, Sidebar, маршрутизация и `/api/health` сохранены. Пока React и FastAPI запускаются локально, Python отдельно от Tauri. Подключены Gemini AI Guide, WildLens, рекомендации и пояснения Route Planner; есть вход в существующий Supabase аккаунт. MapLibre-карты и локальные сохранения на устройстве реализованы; облачная синхронизация и автономная упаковка backend остаются следующими этапами. Серверный каталог пока содержит два публичных объекта с источниками UNESCO. Подготовлен read-only `/api/auth/me` для серверной проверки Supabase access token; таблицы и данные не менялись.

## Структура

```text
frontend/
  src/app/                  # Layout, navigation, routing
  src/components/           # ApiStatus, SectionPage
  src/features/             # home, explore, hidden-gems, culture,
                            # saved, route-planner, ai-guide, wildlens
  src/lib/                  # API, Supabase, desktop runtime, tests
  src-tauri/                # Tauri 2 Rust shell, config, capabilities, icon
    binaries/               # Future Python sidecar (no binary yet)
backend/
  app/api/                  # health and authenticated identity
  app/core/                 # validated config, Auth dependency
  app/integrations/         # public and request-scoped JWT Supabase clients
  app/modules/              # Separate functional packages, including home
  tests/                    # API, CORS, auth and token-isolation checks
  pyproject.toml, uv.lock, requirements.txt, .python-version
docs/                      # Architecture, Windows setup, security, collaboration
```

## Установка

Нужны Node.js 22.12+ (рекомендуется 24 LTS), Python 3.12 и uv. Команды из корня репозитория. `npm.cmd` работает и при запрете PowerShell-скриптов. Создавайте .env из примеров только если своих файлов ещё нет:

```powershell
if (!(Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm.cmd --prefix frontend ci
uv sync --project backend --extra dev --frozen
```

В этой рабочей копии uv находится в `.tools/uv/uv.exe`; его можно использовать вместо `uv`. Python окружение — `backend/.venv`, uv и окружение в Git не входят.

## Локальный запуск сейчас

Терминал 1 — backend (из корня перейти в backend, чтобы читался backend/.env):

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Терминал 2 — React в браузере:

```powershell
npm.cmd --prefix frontend run dev
```

Открыть http://127.0.0.1:5173. Главная показывает результат настоящего frontend → FastAPI запроса. Health: http://127.0.0.1:8000/api/health, Swagger в development: http://127.0.0.1:8000/docs.

## Tauri на Windows

После установки Rust MSVC toolchain, Microsoft C++ Build Tools с Windows SDK и WebView2 вместо отдельного Vite запустить:

```powershell
npm.cmd --prefix frontend run desktop:dev
```

Tauri сам запускает Vite; второй Vite на 5173 не нужен. FastAPI по-прежнему запускать в терминале 1. Диагностика: `npm.cmd --prefix frontend run desktop:info`. На текущем компьютере WebView2 есть, Rust/Cargo и MSVC/SDK не обнаружены: native launch/build не подтверждены.

```powershell
npm.cmd --prefix frontend run desktop:build
```

Это сборка shell/NSIS, пока не автономного продукта: Python backend в installer не включён. В packaged UI API по умолчанию `http://127.0.0.1:8000`; для backend установить `APP_ENV=desktop`, а в CORS_ORIGINS добавить `http://tauri.localhost` (точный origin). В dev применяется прежний Vite proxy. Для desktop используется HashRouter, browser-маршруты сохранены.

## Gemini

Ключ задаётся только в backend/.env как GEMINI_API_KEY; модель — GEMINI_MODEL=gemini-3.8-flash. React/Tauri ключ не получают. [Подключение, диагностика и API](docs/GEMINI.md). Все AI POST требуют Supabase login и явного согласия на передачу данных Google. Тесты используют mocks и не расходуют Gemini-квоту.

## Supabase и секреты

В `.env` backend: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`. Во frontend — соответствующие `VITE_SUPABASE_*`, если нужен Supabase Auth client. Только публичные `sb_publishable_` ключи. Для Auth в Tauri потребуется также добавить точный HTTPS host вашего проекта в connect-src обеих CSP в tauri.conf.json; внешняя сеть по умолчанию закрыта.

`GET /api/auth/me` требует `Authorization: Bearer <access_token>`: токен проверяется через Supabase Auth, ответ содержит только ID. Без credentials — 401, без конфигурации/при недоступном Auth — 503. Не отправляйте token в query string. Приватные feature endpoints должны использовать require_session и RLS-клиент из зависимости, а user ID брать из подтверждённой сессии.

Без Supabase настроек health и интерфейс работают. `supabase_configured` означает наличие настроек, а не проверку сети/RLS. Реальное подключение и политики пока не проверены. Миграции и изменения базы требуют вашего подтверждения.

Не встраивать AI/service_role ключи в VITE, Rust binary, Python sidecar или installer. Desktop находится на пользовательском компьютере: общий секрет невозможно спрятать в приложении. Для AI понадобится пользовательский ключ с защищённым локальным хранением либо отдельный авторизованный gateway.

## Проверки и документация

```powershell
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
cd backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\ruff.exe check .
```

- [Архитектура](docs/ARCHITECTURE.md)
- [Установка и сборка Windows](docs/DEPLOYMENT.md)
- [План Python sidecar](docs/SIDECAR.md)
- [Два разработчика](docs/DEVELOPMENT.md)
- [Безопасность](docs/SECURITY.md)
- [Проверки и ограничения](docs/VALIDATION.md)
- [Изменённые файлы](docs/FILES.md)

Push, публикация installer и изменения внешней базы автоматически не выполняются.

## UI/UX: казахский интерфейс

Основной и единственный язык — kk-KZ. Статические тексты: frontend/src/locales/kk.json; helper/форматирование — frontend/src/shared/i18n; общие компоненты и токены — frontend/src/shared. Home и Sidebar обновлены как образец. Компоновка остальных разделов ждёт подтверждения; их тексты уже переведены. [Premium Map-First Discover: изменения, превью и проверки](docs/MAP_FIRST_DISCOVER.md). История: [Hybrid Travel Experience](docs/TRAVEL_UI_REDESIGN.md). История: [Explorer Dashboard](docs/EXPLORER_DASHBOARD.md). История предыдущего варианта: [международный Home](docs/INTERNATIONAL_REDESIGN.md). Предыдущий вариант сохранён в [отчёте первого редизайна](docs/UI_REDESIGN_STAGE1.md).

## Остальные frontend-страницы

Все восемь разделов оформлены в стиле утверждённого Home. [Файлы, запуск, проверки и ограничения](docs/REMAINING_FRONTEND_PAGES.md). События демонстрационные; сохранения только на устройстве; AI использует существующий FastAPI API без имитации ответов.
