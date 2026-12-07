# LocalLens

Windows Desktop-приложение для изучения мест и культуры. Основной язык — Python 3.12; бизнес-логика и AI находятся в FastAPI. Интерфейс — React + TypeScript + Vite, desktop shell — Tauri 2, база и авторизация — Supabase PostgreSQL/Auth. Совместная разработка двух человек через GitHub.

Stage 3: Supabase email/password Auth, профиль, облачное избранное и персональные маршруты. Stage 2: 50 мест, 3 категории, 11 Hidden Gems. [Настройка, тесты и ограничения Stage 3](docs/BACKEND_STAGE3.md). Миграция Stage 3 и Email Auth, по контексту пользователя, уже применены; реальные аккаунты при разработке не создавались.

Stage 4: постоянная история Supabase и нативный Tauri проверены 30.11.2026, включая перезапуск и два аккаунта. Существующая схема соответствует миграции; повторно применять её не нужно. [Итоговый отчёт](docs/BACKEND_STAGE4.md). Новый бюджет Gemini Final Fix 10/10 исчерпан: plain-генерация после исправления схемы вернула 503/504 или 429 quota=0. Ограниченный fallback протестирован; рабочая модель и настоящий AI-диалог пока не подтверждены. Стандартные адреса: frontend 5173, backend 8001.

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
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Терминал 2 — React в браузере:

```powershell
npm.cmd --prefix frontend run dev
```

Открыть http://127.0.0.1:5173. Главная показывает результат настоящего frontend → FastAPI запроса. Health: http://127.0.0.1:8001/api/health, Swagger в development: http://127.0.0.1:8001/docs.

## Tauri на Windows

После установки Rust MSVC toolchain, Microsoft C++ Build Tools с Windows SDK и WebView2 вместо отдельного Vite запустить:

```powershell
npm.cmd --prefix frontend run desktop:dev
```

Tauri сам запускает Vite; второй Vite на 5173 не нужен. FastAPI по-прежнему запускать в терминале 1. Диагностика: `npm.cmd --prefix frontend run desktop:info`. На текущем компьютере WebView2 есть, Rust/Cargo и MSVC/SDK не обнаружены: native launch/build не подтверждены.

```powershell
npm.cmd --prefix frontend run desktop:build
```

Это сборка shell/NSIS, пока не автономного продукта: Python backend в installer не включён. В packaged UI API по умолчанию `http://127.0.0.1:8001`; для backend установить `APP_ENV=desktop`, а в CORS_ORIGINS добавить `http://tauri.localhost` (точный origin). В dev применяется прежний Vite proxy. Для desktop используется HashRouter, browser-маршруты сохранены.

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

## Backend Stage 1

Подготовлены Supabase-репозитории, Pydantic-схемы, API мест/событий/маршрутов/избранного и SQL-миграция с RLS. [Аудит, API, подключение и проверки](docs/BACKEND_STAGE1.md). Миграция в реальной базе не выполнялась; без Supabase новые API возвращают 503. Прежний Python/AI-каталог теперь доступен через `/api/catalog/places`. Frontend-дизайн сохранён; облачная синхронизация интерфейса — следующий этап.

## Backend Stage 2

Explore и Hidden Gems подключены к UUID API. Подготовлены 50 проверенных мест из 16 стран и безопасный офлайн-импорт. [Файлы, источники, команды и проверки](docs/BACKEND_STAGE2.md). Read-only проверка 23 ноября 2026 года подтвердила 50 мест, 3 категории и 11 Hidden Gems в рабочем API; Explore и Hidden Gems проверены с реальным API на 8001. Ручной SQL `backend/imports/places.v1.sql` остаётся инструментом владельца, повторно импортировать каталог для запуска не нужно. Dry-run из корня: `backend/.venv/Scripts/python.exe backend/scripts/import_places.py --dry-run`. Дизайн и старый Route Planner сохранены.

Stage 5 WildLens: загрузка/preview/paste/drop, отдельный multimodal service, приватная история и каталог реализованы; [подключение, ручная миграция и проверки](docs/BACKEND_STAGE5.md). Реальных Gemini-вызовов — 0; распознавание и live-история Stage 5 ещё не подтверждены.

Stage 6 Top Events: [настройка, ручная миграция, проверки и ограничения](docs/BACKEND_STAGE6.md).
