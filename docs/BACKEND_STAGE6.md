# LocalLens — Stage 6: Top Events

## Актуальное состояние — собственный каталог, 7 декабря 2026

Основной режим **EVENTS_PROVIDER=catalog**. Ticketmaster и SeatGeek сохранены, ключи/одобрение внешнего API для каталога не нужны. Ветка feature/stage6-top-events; Stage 7 не начат; push/merge не выполнялись. Старые отчёты ниже сохранены как история прежних режимов; настройки этого раздела имеют приоритет.

Подготовлены **50 реальных предстоящих событий/сеансов из 7 стран**: Австралия, Исландия, Германия, Франция, Норвегия, Великобритания, Сингапур. Все даты начала после 07.12.2026; 16 записей имеют документированную цену или бесплатный вход (4 бесплатных сеанса). 50 — число записей каталога, а не 50 разных фестивалей: отдельные сеансы Das Rheingold и Orchids After Hours имеют разные даты/ID, а оперные серии представлены одним явно помеченным интервалом.

Данные: [events.catalog.v1.json](../backend/data/events.catalog.v1.json). Полный список и координатные источники: [EVENTS_CATALOG_SOURCES.md](EVENTS_CATALOG_SOURCES.md). Использованы официальные афиши Sydney Opera House, Harpa, Berliner Philharmoniker, Philharmonie de Paris, Norwegian Opera, Kew, Gardens by the Bay и пресс-релиз Centre Pompidou/Louvre. Названия оригинальные, описания/оговорки на казахском. Не копировались рекламные тексты, изображения или закрытые базы; антибот-защиты не обходились и crawling не реализован.

**Фотографий пока нет:** разрешения на распространение не установлены. Существующий нейтральный placeholder не выдаётся за фото события. Координаты — центр/ориентир общественного комплекса, не точный вход или зал. Цена — опубликованный тариф на дату проверки, не гарантия наличия; early-bird, 18+, membership и booking fee вынесены в примечания. Неизвестные цены/время/статус продаж остаются неизвестными.

### Импорт: точные ручные действия

Обе миграции **202612050001 / 202612050002 уже применены, повторять их нельзя**. К реальной БД запись не выполнялась. Подготовлены два готовых файла:

1. **Один раз** проверить и вручную выполнить в Supabase SQL Editor только новую [202612070001_stage6_catalog.sql](../backend/migrations/202612070001_stage6_catalog.sql). Она добавляет restrictive read policy для собственного каталога, индекс и admin-only hide helper. Старые owner policies/права не ослабляет.
2. Проверить и вручную выполнить [events.catalog.import.sql](../backend/data/events.catalog.import.sql) — около 153 KB, 50 upsert-записей в транзакции. Содержит только публичные факты, без credentials/пользовательских данных. При конфликте с посторонним UUID транзакция откатывается. Сам скрипт не запускается приложением.
3. Открыть Іс-шаралар в LocalLens, войти в существующий тестовый аккаунт при необходимости и нажать Жаңарту. До импорта реальная страница честно пуста; bundled JSON не подставляется в runtime.
4. Проверить 5 страниц по 12 записей (последняя 2), страну Норвегия — 8 сеансов, бесплатный фильтр — 4, GBP до 20 — 6. Наличие событий зависит от даты проверки: завершённые скрываются автоматически.
5. Сохранить событие и добавить в день маршрута; убедиться, что оно появилось в Таңдаулылар/Маршрут құру. Другой аккаунт не должен видеть чужие сохранения и маршруты. Эти операции проверены локально, но не выполнялись с новыми событиями в production до ручного импорта.

Дополнительно можно выполнить read-only audit_stage6_schema.sql: он теперь показывает helper hide_ended_catalog_events и definitions RPC. Не содержит пользовательских строк.

### Конфигурация и запуск

В backend/.env изменено только EVENTS_PROVIDER=catalog; остальные ключи/AI и настройки сохранены:

```dotenv
EVENTS_PROVIDER=catalog
EVENTS_LIVE_ENABLED=false
```

Catalog игнорирует vendor live-switch и API-ключи; ему нужны только прежние SUPABASE_URL и publishable key/JWT. Административные ключи не добавлены в Python runtime, React или Tauri. GET /api/top-events остаётся под прежним JWT guard; публичные данные читаются через caller RLS. Внешние режимы выбираются через ticketmaster/seatgeek и требуют своей прежней явной настройки; код адаптеров сохранён.

```powershell
# из корня — проверка данных без сети и без записи БД
backend/.venv/Scripts/python.exe backend/scripts/import_events_catalog.py
# сформировать/обновить SQL, не выполнять его
backend/.venv/Scripts/python.exe backend/scripts/import_events_catalog.py --output backend/data/events.catalog.import.sql
```

Backend: `cd backend`, затем `.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001`.
Desktop: `cd frontend`, затем `npm run desktop:dev`; он запускает Vite на 5173. Для браузера — npm run dev вместо второго desktop dev. Уже запущенные серверы дублировать не нужно.

### Хранение, обновление и завершённые события

Схема уже ограничивает SQL events.source двумя внешними провайдерами. Собственные записи используют **source=NULL**, а **event_payload.source=catalog**. Это документированное использование разрешённой ветки для curated/legacy, без повторного изменения применённых constraints. API отдаёт source=catalog. Legacy NULL-source строки без такого payload не подмешиваются и не изменяются.

IDs — UUIDv5 от locallens:catalog:<stable slug>. Upsert по id не переписывает source/external_id, не трогает чужую provider/legacy запись и не затирает более свежий snapshot. Повторный импорт не создаёт дублей. Менять slug при переносе уже созданного события нельзя: редактировать дату/статус/афишу и checked_at после повторной проверки источника.

expires_at для каталога — известная граница видимости: точное опубликованное время окончания, когда оно есть; иначе начало дня ПОСЛЕ последней подтверждённой даты в часовом поясе комплекса. Это **не выдуманное время окончания концерта**: ends_at остаётся null при неизвестном времени. Интервалы серии и отдельные сеансы различаются в schedule_note; добавление серии в маршрут предупреждает, что конкретный сеанс нужно сверить.

Новая RLS policy скрывает истёкшие/отменённые catalog rows из anon/authenticated SELECT и проверок сохранения/остановок. Даже без cron они не видны. Backend дополнительно проверяет expiry/status. У curated details нет RAM publication cache: каждая загрузка перечитывает RLS, поэтому отменённая запись не остаётся доступной через старый cached detail.

[Поддерживающий SQL](../backend/scripts/catalog_maintenance.sql) дополнительно снимает is_published с таких записей; необязательный cron-пример закомментирован и автоматически не устанавливается. UUID/данные saved_events/trip_stops не удаляются. Избранное может содержать честное «недоступное событие», которое владелец может удалить.

Обновление содержимого — редактор проверяет официальную афишу, меняет manifest и checked_at, выполняет dry-run, генерирует новый SQL и применяет вручную. Кнопка Жаңарту перечитывает Supabase, **не скачивает сайты и не делает вид, что перепроверила даты/цены**. Для полного авторитетного snapshot есть отдельный явный --retire-missing: он снимает публикацию только отсутствующих curated IDs; по умолчанию удалённые из файла записи не скрываются молча. Отмены лучше указывать status=cancelled. Проверка источников автоматическим scraping не реализована.

### Поиск и UI

Поиск по названию/стране/городу/описанию, country/category/date-range/currency/price/free filters и sort применяются ко всему доступному curated набору ДО пагинации, total точный. Пользовательский текст не интерполируется в SQL/PostgREST filter DSL. Обработка поиска ограничена 5000 строками; если Supabase ограничил ответ и count больше полученных строк, возвращается явная ошибка вместо неполного результата. Для значительно большего каталога потребуется индексированный DB search/RPC; для начальных 50 это не препятствие.

Существующие карточки, MapLibre, flyTo, избранное, versioned trip save и казахская локализация сохранены. Наличие цен не означает бесплатность; free_confirmed выставлен только для четырёх официально бесплатных lunch concerts. Ссылки открываются прежней узкой Tauri-командой: добавлены ровно 8 проверенных официальных hosts, без общих shell permissions. CSP/devCSP и порты не изменены. Маркеры одного комплекса могут совпадать по координатам; выбирать нужный сеанс можно карточкой, искусственный сдвиг координат не используется.

### Результаты проверок

- Backend: **396 passed**, Ruff pass; прежнее предупреждение Starlette/httpx.
- Frontend: **104 passed**, TypeScript/production build pass; прежний Vite chunk warning.
- SQL: **31 новых + 44 Ticketmaster + 24 SeatGeek = 99 assertions pass**. Локальный PostgreSQL-совместимый PGlite: чистая схема, импорт дважды, 50 записей, 7 стран, A/B/anon, смешанные place/event маршруты, expiry/cancel, UUID collision rollback, сохранность ссылок. Реальный Supabase не изменён.
- Browser: **22 сценария pass**, JS/CSP errors=0. Дополнительный сценарий берёт все 50 записей из настоящего подготовленного manifest, но использует mock API/Auth; проверяет страницы, страну NO, маркеры, 1440/390. Это не доказательство production-импорта.
- Rust: **1 test passed**, cargo dev compile/launch успешны, прежнее incremental lock warning.
- Native Tauri **проверен через Windows UI**: открыт Home, переход в Іс-шаралар, виден catalog notice и честное empty state; переключён и восстановлен free filter. В реальных backend-логах соответствующие GET /api/top-events и free_only=true — HTTP 200 через 8001. Инструмент computer-use на этот раз работает. Новые 50 карточек, их сохранение и маршрут внутри нативного production-сеанса ещё требуют ручного импорта; они не объявляются проверенными до него.
- Не делались вызовы Groq/Gemini/Ticketmaster/SeatGeek API, платные подключения, реальные миграции или импорты. AI ledger сохранён.

[Browser screenshot — подготовленный каталог/mock API](previews/stage6-catalog-1440.png) · [390px](previews/stage6-catalog-390.png). [Машинный отчёт](verification/stage6-catalog.json).

### Изменённые/созданные файлы этого продолжения

backend: core/config.py, events schemas/catalogue/router/links, providers/factory.py и новый providers/catalog.py; catalog_import.py; scripts/import_events_catalog.py, catalog_maintenance.sql, audit_stage6_schema.sql, sync_events.py; data/events.catalog.v1.json, events.catalog.import.sql; новая migration 202612070001_stage6_catalog.sql; .env.example; test_events_catalog.py, tests/sql/catalog.cjs и явные provider settings в прежних vendor tests. Локальный ignored .env: только EVENTS_PROVIDER.

frontend: lib/events.ts и tests, events/EventsPage.tsx, EventDetails.tsx, TicketLink.tsx, EventCard.tsx (исправлен прежний символ-разделитель), presentation.ts, locales/kk.json, shared/data/ticketDomains.json; E2E и Rust URL tests. CSS, Home, Sidebar и общие карты не переписывались. Документация, screenshots и verification reports обновлены.

**Готово к ручному импорту.** После него остаётся выполнить live-приёмку 50 событий, сохранений/маршрутов двумя аккаунтами. До этого Stage 6 не объявляется полностью закрытым.

---

## История предыдущих этапов Stage 6


Дата: 5 декабря 2026. Ветка: `feature/stage6-top-events`. Существующие незакоммиченные изменения сохранены. Push/merge, реальные миграции и импорт не выполнялись.

Реализован проверенный offline путь событий: источник → нормализация → API → карта/карточки → избранное и остановки маршрута. **Живые Ticketmaster и SeatGeek не проверены: 0 запросов API/CDN. Gemini: 0 запросов.** Stage 6 нельзя считать окончательно принятым до ручной миграции, отдельно согласованного live-smoke и native UI-приёмки. Stage 4/5 не объявляются закрытыми этим этапом.

## Архитектура и API

`backend/app/modules/events/` содержит provider protocol, Ticketmaster adapter, schemas, links, durable quota, RAM cache, service, catalogue repository, SQL export и router. Старый events repository и прежний GET `/api/events` сохранены.

- GET `/api/top-events/status`: конфигурация, без обращения к провайдеру; не означает успешное соединение.
- GET `/api/top-events`: JWT, поиск, страна/город, даты, категория, валюта/бюджет, free-only, сортировка и страницы.
- GET `/api/top-events/saved`: собственные сохранения, включая недоступные записи без раскрытия чужих данных.
- GET `/api/top-events/{uuid}`: RAM или свежий опубликованный объект БД; не запускает скрытый provider-запрос.
- GET `/api/top-events/{uuid}/image`: только проверенный фиксированный CDN URL события; ограничение размера, decode/re-encode и blob. Не принимает произвольный URL.
- Сохранение использует существующий POST `/api/saved` с типом event; добавлен DELETE `/api/saved/events/{event_id}`.
- Существующие trip endpoints принимают дополнительный day.event_stops. Пустое поле не посылается старому RPC. Place stops сохраняют прежний контракт.

Идентичность: UUIDv5 от source/external_id; импорт конфликтует по этой паре и никогда не переписывает существующий UUID. Пользовательские запросы используют JWT и RLS, не service_role. Проверки владельца остаются на backend и в SQL. Функции маршрутов SECURITY INVOKER с пустым search_path. Версионный конфликт откатывает запись; UI перечитывает маршрут и требует нового подтверждения.

## Источник и ограничения

Документация проверена 05.12.2026: [Discovery API](https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/), [FAQ](https://developer.ticketmaster.com/support/faq/), [Terms](https://developer.ticketmaster.com/support/terms-of-use/).

Discovery описывает 5000 запросов/день и 5/сек, FAQ — 5000/день и 2/сек. Выбран более строгий темп: интервал не меньше 0.51 сек. Локальный суточный бюджет по умолчанию 1000, максимум настройки 4500. Это ограничитель приложения, а не обещание доступной квоты ключа. Счётчик SQLite переживает рестарт и разделяется процессами; ключ хранится только в виде хеша. Cooldown не сокращается последующим коротким Retry-After и переживает полночь.

Не более двух HTTP-попыток на запрос, общий timeout включает ожидание очереди; 503 без Retry-After допускает один ограниченный retry, 429/Retry-After останавливают обращения на cooldown. Отмена освобождает блокировки. RAM cache 900 сек, singleflight, максимум два параллельных поиска, отдельные пользовательские лимиты. Deep paging: size * page < 1000.

Покрытие Ticketmaster не всемирное. Неподдерживаемая документированная страна возвращает честное пустое состояние. Запросы ограничены source=ticketmaster. Фильтры цены/free и уточнение категории применяются к текущей странице провайдера: total относится к исходному поиску. Нулевая цена не доказывает бесплатный вход; free_confirmed не выдумывается, free-only может быть пустым. Неизвестные координаты, цены, время и URL остаются null. Прошедшее время начала без известного конца не означает завершённое мероприятие. Часовой пояс и локальные даты сохраняются; tzdata добавлена как проектная зависимость для Windows.

Условия требуют разумного срока кеширования и удаления по запросу правообладателя в течение 24 часов. Наши 900 секунд RAM / 24 часа опубликованного snapshot — инженерные ограничения, не указанная провайдером обязательная TTL и не юридическое заключение. До публичного релиза нужны проверка условий использования/изображений и раскрытие передачи поисковых запросов Ticketmaster в privacy notice. Никакие платные планы не активированы.

## Frontend и Tauri

Существующие цвета, Home, Sidebar, карты и CSP сохранены. Top Events использует общий PointMap, синхронизацию выбранной карточки/маркера, debounce, отмену устаревших запросов, skeleton/empty/error/retry и адаптивность. Интерфейс централизован в kk.json; исходные названия/описания организаторов не переводятся вымышленным AI-переводом. Казахские даты форматируются независимо от неполных Windows Intl month names.

Избранное хранится в Supabase; переключение аккаунта маскирует прежние данные до загрузки нового владельца. Добавление события позволяет выбрать день/маршрут либо создать event-only поездку. Предупреждения о датах требуют подтверждения и не меняют даты поездки автоматически. Устаревшие локальные demo IDs сохранены только как архивные неподтверждённые записи с удалением; фиктивные события больше не предлагаются в runtime.

Ticket URL открывается браузером, покупка/банковские данные внутри LocalLens не обрабатываются. Tauri получил единственную узкую команду open_event_ticket с HTTPS allowlist Ticketmaster, без shell plugin/cmd.exe. Запрещены чужие hosts, credentials, query/fragment и нестандартный порт. CDN проксируется backend, поэтому CSP/devCSP не расширены. Cargo.lock и vite.config.ts не изменены.

## Настройка и ручная миграция

Существующий `backend/.env` не менялся. Новые значения находятся в `.env.example`; ключ только на backend:

```dotenv
TICKETMASTER_API_KEY=
EVENTS_PROVIDER=ticketmaster
EVENTS_LIVE_ENABLED=false
EVENTS_TIMEOUT_SECONDS=20
EVENTS_CACHE_TTL_SECONDS=900
EVENTS_RETENTION_SECONDS=86400
EVENTS_DAILY_BUDGET=1000
```

Сначала владелец проверяет и вручную применяет `backend/migrations/202612050001_stage6_events.sql` в Supabase SQL Editor. Предполагаются существующие Stage 1/3; повторно применять старые миграции не требуется. Миграция расширяет events/trip_stops и RPC, сохраняет owner policies и старые данные. Содержит ограничение свежести публичных Ticketmaster snapshots. Реальная совместимость production-схемы здесь не подтверждена.

Dry-run из корня, без сети и записи БД:

```powershell
backend/.venv/Scripts/python.exe backend/scripts/sync_events.py --query '{}'
```

**Только после отдельного согласования ключа и бюджета:** включить EVENTS_LIVE_ENABLED и запустить ограниченный экспорт, например:

```powershell
backend/.venv/Scripts/python.exe backend/scripts/sync_events.py --fetch --max-requests 2 --output .tools/events-import.sql
```

Скрипт лишь создаёт SQL для просмотра, не применяет его. Владелец проверяет и запускает SQL вручную. Экспорт содержит vendor content: не коммитить, удалить после проверки/применения, не хранить неопределённо долго.

**Важное ограничение:** обычный поиск/Refresh обновляет только live RAM snapshot, не публикует публичный каталог в Supabase. Новое неимпортированное событие имеет catalogued=false: сохранение и добавление в маршрут честно недоступны. Для устойчивых deep links, сохранений и обновления persisted snapshot нужен административный sync. После рестарта неимпортированные детали из RAM исчезают.

Владелец должен организовать очистку через `backend/scripts/events_retention.sql`: ручной запуск либо отдельно одобренный admin scheduler (пример pg_cron закомментирован). Автоматически ничего не установлено. prune_ticketmaster_events скрывает и редактирует истёкший vendor content, оставляя UUID/источниковую идентичность и ссылки saved/trips; старые source=NULL события не затрагиваются. Права anon/authenticated на prune отсутствуют.

## Запуск

Из корня, используя существующее окружение:

```powershell
cd backend
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

Во втором терминале:

```powershell
cd frontend
npm run dev
```

Для native вместо отдельного Vite: `cd frontend; npm run desktop:dev` (см. scripts package.json). Backend остаётся отдельным процессом на 8001. Для нового checkout сначала синхронизировать Python lock через `uv sync --frozen` в backend; существующие системные инструменты переустанавливать не нужно. В этом этапе серверы для реального пользовательского сеанса не запускались; browser E2E запускал изолированный production preview.

## Проверки

| Проверка | Результат |
|---|---|
| Backend pytest, без настоящих ключей/сети | 331 passed, 1 предупреждение Starlette/httpx |
| Ruff app/tests/sync_events | pass |
| PostgreSQL-совместимый локальный SQL/RLS suite | 44 assertions pass; без реального Supabase |
| Frontend tests | 101 passed, 12 файлов |
| TypeScript / production build | pass / pass; предупреждение Vite о размере chunk |
| Production browser E2E | 19 сценариев pass; errors=[], csp=[] |
| Cargo check --offline | pass |
| Cargo test --offline --lib | 1 passed; системные зависимости не переустанавливались |
| Секреты | заданные private keys не найдены в проверенных source/dist/docs/tests |
| Ticketmaster API/CDN / Gemini | 0 / 0 |

Browser проверил фильтры, страницы, loading/cancellation, карту/карточки, детали/timezone/status, saved, event-only и существующий маршрут, подтверждение после 409, Saved/Planner, account switch, empty/error/no-key и размеры 1440/390. Auth/API/provider/CDN/map requests перехвачены тестовыми fixtures. Это не доказательство настоящих событий или живой Supabase-интеграции. Фото в fixture — существующий каталоговый asset, не подтверждённая фотография мероприятия.

Скриншоты: [desktop](previews/stage6-events-1440.png), [mobile](previews/stage6-events-390.png). Отчёты: [browser](verification/stage6-browser.json), [сводка и список изменённых файлов](verification/stage6.json).

Native UI-проверка не состоялась: computer-use node_repl завершился с Cannot find module временного kernel.js. Rust compile/unit не выдаются за GUI-приёмку или настоящее открытие билета. Переустановка/обход ограничений не выполнялись.

## Следующие ручные задачи

Разработчик backend: review production schema, ручная миграция, правообладательские/privacy условия, согласовать небольшой live-бюджет, проверить источник и импорт, настроить retention и подтвердить RLS настоящими тестовыми аккаунтами без production-записей.

Разработчик frontend/desktop: нативная приёмка фильтров/карты/ссылки/отмены/аккаунтов, после импорта проверить реальные сохранения и смешанные маршруты. Не переходить к Stage 7 до отдельного задания.

## Файлы Stage 6

Ниже — изменения относительно снимка перед Stage 6 (не все старые незакоммиченные файлы ветки).

- `.gitignore`
- `README.md`
- `backend/.env.example`
- `backend/app/api/data.py`
- `backend/app/core/config.py`
- `backend/app/main.py`
- `backend/app/models/catalog.py`
- `backend/app/models/saved.py`
- `backend/app/models/trips.py`
- `backend/app/modules/events/cache.py`
- `backend/app/modules/events/catalogue.py`
- `backend/app/modules/events/ingestion.py`
- `backend/app/modules/events/links.py`
- `backend/app/modules/events/providers/base.py`
- `backend/app/modules/events/providers/ticketmaster.py`
- `backend/app/modules/events/quota.py`
- `backend/app/modules/events/router.py`
- `backend/app/modules/events/schemas.py`
- `backend/app/modules/events/service.py`
- `backend/app/modules/route_planner/repository.py`
- `backend/app/modules/saved/repository.py`
- `backend/migrations/202612050001_stage6_events.sql`
- `backend/pyproject.toml`
- `backend/scripts/events_retention.sql`
- `backend/scripts/sync_events.py`
- `backend/tests/conftest.py`
- `backend/tests/sql/events.cjs`
- `backend/tests/test_events_stage6.py`
- `backend/uv.lock`
- `docs/BACKEND_STAGE6.md`
- `docs/previews/stage6-events-1440.png`
- `docs/previews/stage6-events-390.png`
- `docs/verification/stage6-browser.json`
- `docs/verification/stage6.json`
- `frontend/src-tauri/capabilities/main.json`
- `frontend/src-tauri/gen/schemas/acl-manifests.json`
- `frontend/src-tauri/gen/schemas/capabilities.json`
- `frontend/src-tauri/gen/schemas/desktop-schema.json`
- `frontend/src-tauri/gen/schemas/windows-schema.json`
- `frontend/src-tauri/permissions/events.toml`
- `frontend/src-tauri/src/lib.rs`
- `frontend/src/features/events/EventCard.tsx`
- `frontend/src/features/events/EventDetails.tsx`
- `frontend/src/features/events/EventImage.tsx`
- `frontend/src/features/events/EventTripAction.tsx`
- `frontend/src/features/events/EventsPage.tsx`
- `frontend/src/features/events/LegacySavedEventCard.tsx`
- `frontend/src/features/events/SavedEventsPanel.tsx`
- `frontend/src/features/events/TicketLink.tsx`
- `frontend/src/features/events/TripEventStops.tsx`
- `frontend/src/features/events/events.css`
- `frontend/src/features/events/presentation.ts`
- `frontend/src/features/events/useEventLibrary.ts`
- `frontend/src/features/route-planner/RoutePlannerPage.tsx`
- `frontend/src/features/saved/DeviceSavedPage.tsx`
- `frontend/src/features/saved/SavedPage.tsx`
- `frontend/src/lib/account.ts`
- `frontend/src/lib/events.test.tsx`
- `frontend/src/lib/events.ts`
- `frontend/src/locales/kk.json`
- `frontend/src/shared/data/ticketDomains.json`
- `frontend/src/shared/features/data.ts`
- `frontend/src/shared/features/library.ts`
- `frontend/tests/e2e/events.cjs`
- `frontend/tests/fixtures/event.json`
- `frontend/tests/fixtures/legacy-events.ts`

## Финализация: SeatGeek Public Catalog (05.12.2026)

Заявка пользователя ожидает одобрения; Ticketmaster временно недоступен из-за требования корпоративной почты. Ticketmaster adapter и исходная миграция `202612050001_stage6_events.sql` сохранены. Настоящий backend/.env не изменялся. Платные тарифы не подключались. Gemini-код не менялся.

### Документация и границы подтверждения

Изучены официальные [Platform v2 docs](https://seatgeek.github.io/), [Developer Portal](https://developer.seatgeek.com/), [API Terms, 17.03.2025](https://seatgeek.com/api-terms). Portal возвращает JavaScript shell; доступ к одобренному Public Catalog contract отсутствует. Старый публичный Platform v2 документ содержит поля stats и ценовые примеры; **они не считаются возможностями Public Catalog**. Новый адаптер подготовлен по опубликованному v2 контракту, а соответствие выдаваемому Public Catalog доступу требуется сверить после одобрения. Историческое заявление о бесплатности старого API не является обещанием условий нового доступа.

Используются документированные `/2/events`, `/2/events/{id}`, Basic Auth client_id с пустым паролем, query q/venue.country/venue.city/datetime_local и 1-based pagination. Основное покрытие США/Канады, международная полнота не обещается. Документация старого API описывает TBD sentinel time: при неопределённых/отсутствующих флагах время не показывается. visible_until ограничивает свежесть, не трактуется как время окончания события.

**Цен нет:** stats полностью игнорируется; prices=[], free_confirmed=false. Сервер запрещает price/free filters для SeatGeek до обращения к провайдеру, включая cache hit. Frontend отключает эти контролы и поясняет ограничение на казахском. Изображения SeatGeek пока не загружаются: проверенный Public Catalog photo contract/CDN allowlist отсутствует. Используется существующее пустое состояние изображения без подстановки чужой фотографии.

### Конфигурация

Оставить источник выключенным до одобрения и отдельно согласованного live-бюджета:

```dotenv
EVENTS_PROVIDER=seatgeek
SEATGEEK_CLIENT_ID=
EVENTS_LIVE_ENABLED=false
```

Ticketmaster: `EVENTS_PROVIDER=ticketmaster`, прежний TICKETMASTER_API_KEY. Перезапустить backend после смены .env. Ключи только backend; VITE_* не используются. Credentials выбранного источника определяют /status.configured; configured не означает проверенное соединение. Переключение не удаляет сохранения другого источника.

SeatGeek adapter реализует существующий protocol. Один HTTP attempt на логическую provider-операцию; redirect запрещён, timeout/response size bounded, 429/503 Retry-After сохраняется durable quota, отмена не запускает retry. Локальный бюджет/темп остаются ограничителями приложения, **не подтверждённой квотой SeatGeek**: перед включением сверить с выданными лимитами. Ticketmaster quota scope сохранён байт-в-байт совместимым с прежним hash ключа, чтобы обновление не сбрасывало дневной счётчик; SeatGeek имеет отдельный scope. UUID namespace включает имя провайдера.

В allowlist добавлен ровно seatgeek.com (bare/www HTTPS), общий для Python, React и Rust; CSP/devCSP не расширены. Проверка безопасных ссылок не превращает их в подтверждение продажи билетов.

### SQL и production-схема

Подготовлен **read-only** `backend/scripts/audit_stage6_schema.sql`. Выполнить его в Supabase SQL Editor и сохранить единственную JSON-ячейку stage6_schema_audit. Скрипт читает только системные metadata: columns, constraints, indexes, RLS policies, table/column grants, role bypass flags и определения/хеши trip RPC. Не читает events/user rows, не вызывает RPC и ничего не изменяет. Прогнан внутри READ ONLY транзакции на чистой локальной схеме до/после миграций.

Проверка репозиторных Stage 1/3 → Stage 6 успешна. **Совпадение текущей production-схемы не подтверждено: JSON из неё не получен и подключения не выполнялись.** Boolean stage6_columns_present — индикатор состояния, а не полный сертификат совместимости. Перед применением сравнить фактические constraints/policies/RPC с миграциями; нестандартные названия/дополнительные policies требуют review. Особое внимание: owner ALL policies, restrictive target checks, отсутствие authenticated/anon catalog writes, false bypass_rls и SECURITY INVOKER/empty search_path.

Порядок только ручного применения после проверки:

1. Если Stage 6 ещё не применялся: `202612050001_stage6_events.sql`, затем `202612050002_stage6_seatgeek.sql`.
2. Если 001 уже применена: только 002. Не запускать 001 повторно.
3. 002 расширяет source constraint и freshness policy на SeatGeek; сохраняет UUID, saved_events, owner policies, FKs и RPC. Старое имя prune_ticketmaster_events сохранено для совместимости retention job, теперь оно редактирует истёкшие snapshots обоих провайдеров. SECURITY INVOKER и admin-only execute сохранены. Прежние RPC freshness checks дополнительно защищены caller RLS для SeatGeek.

Скрипт sync_events по умолчанию остаётся сетевым dry-run=0. **SeatGeek bulk fetch/export намеренно запрещён**, даже при наличии ключа: официальные Terms ограничивают систематическое скачивание/хранение материалов. Не интерпретировать 24h SQL cap как разрешение SeatGeek на хранение. Требования retention/attribution/privacy/EULA и допустимые минимальные bookmarks необходимо согласовать с условиями одобренного доступа. Это ограничение следует из прочитанных условий, не из выдуманной квоты или запрета пользователя на работу.

### Предложение: сохранение без ручного импорта каждого события

Это проект следующего изменения в Stage 6, **не реализованный и не применённый endpoint**:

- Пользователь явно нажимает сохранить или добавить в маршрут; frontend посылает только source/external_id и idempotency key, а не произвольный публичный event_payload.
- Доверенный remote backend проверяет JWT, разрешённый source и ID, получает свежий уже нормализованный provider snapshot из собственного cache либо делает ограниченный provider-detail запрос в согласованной квоте. При недоступности не публикует непроверенные данные.
- Отдельный узкий publisher с минимальным DB grant/RPC делает upsert по (source,external_id), не меняя UUID и не перезаписывая более свежий snapshot. Прямые catalog INSERT/UPDATE для anon/authenticated остаются запрещены; publisher RPC не доступен этим ролям. Никакой service_role в обычных пользовательских операциях.
- Сохранение/маршрут затем пишется прежним user-JWT/RLS механизмом только своему владельцу. Повторные клики идемпотентны; возможный orphan public snapshot при сбое сохранения безопасно истекает. Нельзя объявлять эти две операции атомарными без отдельной транзакционной реализации.
- Привилегированная publisher credential **не должна попадать в распространяемый desktop или локальный Python sidecar**. Для Tauri это отдельный доверенный remote service, а не административный ключ в .env пользователя. До появления такого сервиса текущая модель не может безопасно предоставлять локальному клиенту глобальные права публикации.
- Для SeatGeek предпочтительно согласовать хранение только минимального source/external_id bookmark и повторное получение метаданных при просмотре. Если условия запрещают persistent shared snapshot, нужна отдельная user-owned reference схема и новая проверенная миграция, а не обход запрета через events. Текущий events FK требует catalog UUID, поэтому это не обещается без изменения схемы.

В этой финализации существующий барьер catalogued=false сохранён: нельзя выдавать предложенный механизм за уже работающий auto-import. Никаких повышенных прав или новых production-записей не создано.

### Результаты повторных проверок

- Backend: **357 passed**, одно прежнее предупреждение Starlette/httpx. Ruff: pass.
- Frontend: **102 passed**, TypeScript и production build: pass. Сохранилось предупреждение Vite о больших chunks.
- SQL: **44** прежних + **24** SeatGeek/RLS/read-only-audit assertions = **68 pass**, disposable in-memory PostgreSQL-compatible harness, без Supabase.
- Browser: **20** mock-сценариев pass, JS/CSP errors=0. Добавлена проверка SeatGeek unknown price/disabled filters/казахского пояснения. Это fixtures, не live Public Catalog.
- Cargo test --offline --lib: **1 passed**; compile успешен, прежнее предупреждение incremental lock. Нативная GUI-приёмка и реальное открытие сайта не выполнялись.
- Реальные SeatGeek/Ticketmaster API/CDN/Gemini обращения: **0/0/0**. Production writes/migrations: **0**. Dry-run: pass, без сети/БД.

Дополнительные/обновлённые файлы: providers/seatgeek.py, providers/factory.py, events schemas/quota/router/service/catalogue/links/ingestion, core/config.py, main.py, .env.example, sync_events.py; `202612050002_stage6_seatgeek.sql`, audit_stage6_schema.sql, test_events_seatgeek.py, tests/conftest.py, tests/sql/seatgeek.cjs; frontend lib/events.ts и tests, EventsPage.tsx, kk.json, shared/data/ticketDomains.json, browser E2E; эта документация и verification JSON. Исходная 001, Ticketmaster adapter, Gemini, Home, Sidebar, Cargo.lock, Vite config и CSP сохранены.

Для завершения: получить production metadata audit; одобрение SeatGeek и выданный contract/limits; согласовать допустимость сохранения и publisher/reference вариант; выполнить ручные миграции; отдельно разрешённый live-smoke и native UI-приёмка. Stage 7 не начат.
