# LocalLens — Backend Stage 1

Ветка `feature/backend-stage1`. Backend готов к подключению Supabase после проверки и применения миграции. Реальная база не менялась. Commit/push не выполнялись. Платные сервисы и реальные AI-запросы не использовались.

## Аудит исходного состояния

| Область | До этапа |
| --- | --- |
| API | GET `/api/health`, `/api/auth/me`, `/api/places`, `/api/ai/status`; POST `/api/ai-guide/ask`, `/api/recommendations`, `/api/route-planner/plan`, `/api/wildlens/analyze` |
| Каталог | Два публичных объекта UNESCO в Python-коде с источниками. Это ограниченный редакционный снимок, не мировая БД и не поиск |
| Алгоритмы | Ранжирование рекомендаций и nearest-neighbor порядок точек; расстояние по прямой, без дорожного ETA |
| Supabase | Официальный Python SDK уже в зависимостях; проверка access token через Auth get_user и отдельный JWT-клиент на запрос. Таблицы и репозитории отсутствовали |
| Модули | AI Guide, Route Planner и валидация изображений реализованы частично; home/explore/hidden_gems/culture/saved содержали заготовки или локальный каталог |
| Frontend | Девять редакционных направлений, демонстрационные события и device-local сохранения; это не данные Supabase |
| Конфигурация | Pydantic Settings, ограниченный CORS, HTTPS URL, publishable key; секреты в `.env` |
| Зависимости | `pyproject.toml`, зафиксированный `uv.lock`, экспорт `requirements.txt`; Python 3.12, FastAPI, supabase, httpx, Pydantic Settings; существующий SDK Gemini сохранён |
| Тесты | 71 Python-тест; Gemini mock; SQL/RLS проверок не было |

## Архитектура и файлы

```text
backend/
  app/core/
    config.py                # URL, CORS, SecretStr; reserved secret key
    auth.py                  # Supabase Auth JWT verification, request-only client
    database.py              # public client dependency, sanitized provider errors
  app/integrations/
    supabase_client.py       # canonical official SDK factories
    supabase.py              # backward-compatible imports
  app/models/
    base.py, catalog.py, trips.py, saved.py, users.py, wildlens.py
  app/modules/
    explore/repository.py    # public places/categories
    events/repository.py     # public verified events
    route_planner/repository.py # owned trips + transactional RPC
    saved/repository.py      # owned saved places/events
    users/repository.py      # private profiles, prepared for next API stage
    hidden_gems/, culture/   # share places/category/culture_tags; own modules retained
    ai_guide/, wildlens/     # existing functionality retained; not expanded here
  app/api/data.py            # new database endpoints
  migrations/202611160001_stage1.sql
  tests/test_data.py
  tests/sql/                 # isolated PostgreSQL tests, not production migrations
```

Также обновлены `.env.example`, регистрация router в `main.py`, `tests/conftest.py`, ожидаемый статус закрытого `/saved` в `test_health.py`, README и ссылка на каталог в документации Gemini.

Единственное изменение frontend — URL в `frontend/src/lib/ai.ts`: `/api/places` → `/api/catalog/places` для существующего AI/Python-каталога. Дизайн, страницы, Sidebar, карты, токены, локализация и Supabase frontend-клиент не менялись (проверены контрольные суммы). Новый слой БД не переключает frontend автоматически на облачные сохранения или события.

## Контракт API

| Метод и путь | Доступ | Результат |
| --- | --- | --- |
| GET `/api/health` | Публичный | 200, прежний контракт liveness; `supabase_configured` проверяет конфигурацию, не доступность базы |
| GET `/api/places` | Публичный, RLS anon | `{places, limit, offset, source: "supabase"}` |
| GET `/api/places/{id}` | Публичный, UUID | Place или 404 |
| GET `/api/events` | Публичный, RLS anon | `{events, limit, offset, source: "supabase"}` |
| GET `/api/events/{id}` | Публичный, UUID | Event или 404 |
| GET `/api/trips` | Bearer access token | `{trips, limit, offset}` только владельца, дни/остановки упорядочены |
| POST `/api/trips` | Bearer access token | 201, маршрут с днями и остановками, одна транзакция |
| GET `/api/saved` | Bearer access token | `{places, events, limit, offset}` только владельца; пагинация применяется к каждому типу отдельно |
| POST `/api/saved` | Bearer access token | 201, `{id, type, item_id, created_at}`; повторное сохранение — 409 |
| GET `/api/catalog/places` | Публичный | Сохранённый прежний каталог: `source: curated_snapshot`, `storage: in_code`, прежние строковые ID |
| GET `/api/auth/me` | Bearer access token | Прежний проверенный UUID пользователя |

Существующие AI endpoints не изменены по функциональности. При работе с прежним планировщиком ID следует брать из `/api/catalog/places`, а для хранения маршрутов — UUID из `/api/places`. Автоматическое сопоставление этих каталогов отложено.

Пагинация: `limit=20` по умолчанию, диапазон 1–100; `offset` 0–10000. Places: `country`, `category_id`, `hidden_gem`. Events: `country`, `category_id`, `starts_after`, `starts_before` (ISO 8601 с часовым поясом). Неизвестная дата события — `null`; фильтр по дате её исключает. В ответах нет выдуманных дат, цен или времени в дороге.

Ошибки: 401 — отсутствующий/невалидный JWT; 403 — отказ прав; 404 — отсутствующий/неопубликованный объект; 409 — дубликат; 422 — валидация/ссылка; 503 — нет Supabase, схема отсутствует или сервис недоступен. Без подключения API БД возвращает 503, а не пустой успешный список или демонстрационные данные. Текст SQL, тела ошибок провайдера и токены клиенту не возвращаются. Приватные успешные ответы помечены `Cache-Control: no-store`.

Пример POST `/api/trips` (UUID заменить ID опубликованного объекта своей БД):

```json
{"title":"Келесі сапарым","days":[{"stops":[{"place_id":"10000000-0000-4000-8000-000000000001"}]},{"stops":[]}]}
```

Это пример структуры, а не существующий объект в реальной базе. Порядок массива задаёт номер дня/позицию остановки. До 14 дней, 50 остановок на день, хотя бы одна остановка в маршруте; в одном дне дубликаты мест запрещены. `user_id`, идентификаторы чужих дней и другие лишние поля не принимаются.

POST `/api/saved`: `{"type":"place","item_id":"<UUID>"}` либо `type: "event"`. Сохраняются только опубликованные объекты. Если ранее сохранённый объект снят с публикации, строка сохранения остаётся, а вложенный объект в GET `/saved` может быть `null` благодаря RLS.

## Схема и безопасность

Миграция создаёт `profiles`, `places`, `categories`, `saved_places`, `trips`, `trip_days`, `trip_stops`, `events`, `saved_events`, `wildlens_searches`. Идентификаторы UUID, FK с осмысленным cascade/restrict, индексы владельца/дат/категорий, уникальность сохранений и позиций.

- Публичны только справочники, опубликованные события и проверенные публичные места. Нет пользовательских записей в публичный каталог через роли anon/authenticated. Координаты частных домов и чувствительных мест публиковать нельзя; `is_public_landmark` — обязательный административный gate для публикации, но не автоматическая проверка геолокации.
- Пользовательские таблицы закрыты для anon; RLS с `auth.uid()` и `WITH CHECK` действует на чтение/изменение. UUID владельца берётся только из проверенной сессии, а не из тела запроса или заголовка X-User-Id.
- Все 10 таблиц имеют ENABLE/FORCE RLS. Права ролей отозваны и выданы явно для новых объектов. Владельцы дочерних дней/остановок связаны составными FK с владельцами родителей.
- Backend дополнительно фильтрует приватные запросы по владельцу и отказывается отдавать неожиданную чужую строку, включая дочерние записи.
- `create_trip(jsonb)` и `trip_document(uuid)` — SECURITY INVOKER, `search_path = ''`, квалифицированные имена; EXECUTE закрыт для PUBLIC/anon. Частичная запись откатывается целиком. RPC также самостоятельно валидирует вход, потому что его можно вызвать напрямую через PostgREST.
- Нет прямого подключения PostgreSQL привилегированной ролью. SDK использует publishable key + JWT конкретного пользователя, без service_role. `SUPABASE_SECRET_KEY` только зарезервирован и никогда не используется фабриками клиентов.
- `wildlens_searches` подготовлена только как закрытая таблица метаданных без картинок, координат или результатов. Запись клиентским ролям запрещена; нового WildLens persistence/AI здесь нет.
- `profiles` не публикует email. Автоматический trigger на `auth.users` не добавлялся; создание/редактирование профиля через backend — следующий этап.

Выбор JWT-клиента, RLS и invoker-функций соответствует [документации RLS Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security), [Auth get_user](https://supabase.com/docs/reference/python/auth-getuser) и [database functions](https://supabase.com/docs/guides/database/functions).

## Подключение Supabase

1. Использовать свой существующий проект Supabase; платные сервисы для этого этапа не нужны. Не вставлять ключи в Git, переписку, React-код или Tauri config.
2. Если `backend/.env` ещё нет, скопировать `backend/.env.example`. Существующий `.env` не перезаписывать.
3. В `backend/.env` заполнить `SUPABASE_URL=https://<project>.supabase.co` и `SUPABASE_PUBLISHABLE_KEY=sb_publishable_...`. `SUPABASE_SECRET_KEY=` оставить пустым. Gemini для новых API не требуется. В `.env.example` только пустые значения.
4. Перед миграцией проверить существующие таблицы/функции проекта и резервную копию. Миграция использует CREATE без OR REPLACE/IF NOT EXISTS намеренно: конфликт существующего имени должен прервать транзакцию, а не незаметно изменить рабочую схему.
5. **Применять только после отдельного подтверждения владельца проекта:** просмотреть и затем выполнить `backend/migrations/202611160001_stage1.sql` в SQL Editor проекта. В этой задаче миграция к Supabase НЕ применялась. Скрипты `tests/sql/bootstrap.sql` и `isolation.sql` к реальному проекту не применять.
6. В Supabase Auth использовать существующего пользователя и настоящий access token. Backend проверяет его через Auth service на каждом приватном запросе. Не использовать publishable/secret key вместо access token.
7. После подтверждённой миграции `/api/places` и `/api/events` сначала будут пустыми: seed данных отсутствует намеренно. Импорт проверенных источников и публикация — отдельная административная задача. Здоровье `/health` не доказывает наличие таблиц.
8. Проверить два настоящих тестовых аккаунта после подключения: A создаёт маршрут/сохранение, B не видит и не изменяет их. Локальные тесты уже проверяют SQL-политики, но не заменяют проверку настроек конкретного Supabase gateway.

Публичный Supabase publishable key, уже используемый существующим frontend Auth-клиентом, не является административным секретом. Этот этап не добавляет туда новые ключи и не передаёт секретные ключи/токены конфигурации из backend.

## Запуск и проверки

Из корня, терминал 1:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Терминал 2: `npm.cmd --prefix frontend run dev`. Swagger в development: `http://127.0.0.1:8001/docs`. Для desktop shell существующая команда `npm.cmd --prefix frontend run desktop:dev`; backend пока отдельный процесс.

```powershell
backend/.venv/Scripts/python.exe -m pytest -q backend/tests
backend/.venv/Scripts/python.exe -m ruff check backend/app backend/tests
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
# Отдельный тестовый инструмент, без Docker и настоящей БД:
npm.cmd --prefix backend/tests/sql ci --ignore-scripts
npm.cmd --prefix backend/tests/sql test
```

Результаты этого этапа:

- Python: **102 passed**, включая unit/API, JWT, подмену владельца, чужие вложенные записи, конфликты, 503 при ненастроенной БД и санитизацию ошибок. Реальные HTTP-запросы в pytest блокируются, всё внешнее через MockTransport.
- Ruff lint и форматирование нового Python — успешно.
- Изолированный PostgreSQL WASM (PGlite 0.5.16): миграция, все 10 RLS/FORCE, anon/authenticated privileges, приватные профили/маршруты/сохранения, запрет чужих родителей и подмены владельца, публичность объектов, atomic RPC rollback — успешно. Это настоящий SQL engine в памяти с локальной имитацией `auth.uid()`, не реальный Supabase Auth/PostgREST.
- Frontend: **22 passed**, TypeScript и production build успешно. Существующее предупреждение Vite о размере MapLibre chunk сохранено.
- Live smoke: `/health` 200, unconfigured places/events 503, trips/saved без JWT 401. Home отрисовывается, планировщик загружает два прежних объекта через `/catalog/places`; JS-ошибок нет.
- Единственное предупреждение Python: существующая Starlette/httpx deprecation в TestClient.

## Следующие задачи

Для backend-разработчика: после согласования применить миграцию и проверить реальный Supabase; импортировать проверенный международный каталог и события; добавить profile API, изменение/удаление сохранений и маршрутов, при необходимости idempotency и readiness; организовать управляемую публикацию источников.

Для frontend-разработчика: отдельным этапом подключить существующий интерфейс к новым DB endpoints, сохранив дизайн; сопоставить редакционные строковые ID с UUID; мигрировать локальную библиотеку только с ведома пользователя; добавить UI состояний реальной синхронизации и отмены сохранения. Сейчас локальные сохранения и демонстрационные события работают как прежде.

Gemini/WildLens не расширялись. Нативная Windows-сборка и Python sidecar остаются отдельной задачей.
