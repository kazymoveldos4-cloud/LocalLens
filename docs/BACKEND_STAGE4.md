# LocalLens — финальная проверка Stage 4

## Обновление 5 декабря 2026 — Groq + Gemini

Добавлен официальный Groq SDK и общий provider interface; Gemini сохранён. Настоящие казахский текст и JSON streaming подтверждены для `openai/gpt-oss-20b`. Использовано **9 из 10** разрешённых Groq-обращений; Gemini не вызывался. Настоящий маршрут, новая живая запись истории и WildLens ещё не подтверждены. Stage 4/5 не закрыты.

[Актуальная архитектура, конфигурация, журнал запросов и ограничения](AI_PROVIDERS.md). Результаты текущей проверки: **381 backend / 102 frontend tests passed**, Ruff/TypeScript/build pass. Старые отчёты ниже сохранены как история предыдущих проверок, а не описание текущего primary provider.


Дата: **30 ноября 2026**. Ветка: feature/stage4-ai-guide. Существующие незакоммиченные изменения сохранены.

## Gemini Final Fix — 30 ноября 2026, новый бюджет 10/10

**Stage 4 пока закрыть нельзя.** Реальная генерация не дала текста даже без JSON-схемы. Models.list успешен; видимость модели не подтверждает её способность генерировать. После десяти разрешённых обращений проверки Gemini остановлены. Платный тариф не подключался, backend/.env не менялся.

### Реальные обращения после исправления provider_schema

Каждая строка — одна SDK-операция, attempts=1, без автоматических повторов и function calling. Для models.list прочитана одна страница без дальнейшей пагинации. Все девять генераций запрашивали короткий казахский текст без JSON MIME и response_schema. Проверки stream/plan зависели от первого успешного текста, который не был получен.

| № | Операция / модель | Результат |
| --- | --- | --- |
| 1 | Plain, gemini-3.8-flash | 504 DEADLINE_EXCEEDED |
| 2 | models.list, одна страница | Успех |
| 3 | Plain, gemini-3.6-flash | 503 UNAVAILABLE / high demand |
| 4 | Plain, gemini-3.5-flash | 504 DEADLINE_EXCEEDED |
| 5 | Plain, minimal thinking, gemini-3.6-flash | 504 DEADLINE_EXCEEDED |
| 6 | Plain, minimal thinking, gemini-3.5-flash | 503 UNAVAILABLE / high demand |
| 7 | Plain, gemini-3.7-flash | 503 UNAVAILABLE / high demand |
| 8 | Plain, gemini-flash-latest | 503 UNAVAILABLE / high demand |
| 9 | Plain, TEXT modality, gemini-omni-1.2-flash | 429 RESOURCE_EXHAUSTED; free-tier request quota limit=0 для модели/ключа |
| 10 | Plain, low thinking, gemini-3.8-flash | 503 UNAVAILABLE / high demand |

Models.list вернул gemini-2.5-flash, gemini-flash-latest, gemini-3.5-flash, gemini-omni-1.1-flash, gemini-omni-1.2-flash, gemini-3.6-flash, gemini-3.7-flash и gemini-3.8-flash. Идентификаторы взяты из настоящего API. Генерация 2.5 и omni-1.1 в этом бюджете не проверялась. 3.5 и 3.6 повторно проверены после упрощения схемы; structured-проверка не запускалась из-за неуспешного plain smoke.

Диагноз: 5 ответов 503 высокой нагрузки, 3 provider deadline 504, 1 quota 429 и 1 успешный список. Plain-запросы не отправляли provider_schema, поэтому эти отказы не обусловлены её сложностью. Исправленная structured schema всё ещё требует live-подтверждения. Quota=0 относится к omni-1.2 и не переносится на остальные модели. Рабочая основная модель и проверенные резервы не найдены. Прежняя настройка gemini-3.8-flash сохранена, но не объявляется подтверждённой.

### Настраиваемый fallback

```dotenv
GEMINI_MODEL=gemini-3.8-flash
GEMINI_FALLBACK_MODELS=[]
GEMINI_MAX_ATTEMPTS=2
GEMINI_BACKOFF_INITIAL_SECONDS=0.5
GEMINI_BACKOFF_MAX_SECONDS=4
```

Пустой JSON-массив резервов — намеренный default. Заполнять его следует только после успешной проверки стабильных совместимых текстовых Flash IDs; models.list недостаточно. Проверка конфигурации отсекает preview/experimental, image/audio/live/TTS и некорректные IDs, но не заменяет live smoke.

- Один общий предел 1–5 попыток, default 2, на все модели и повторы; SDK retries отключены.
- Ограниченный exponential backoff; один общий asyncio deadline и concurrency reservation охватывают попытки и ожидания.
- 503/504 допускают повтор или следующий резерв. 404/410 — только следующий резерв. 429 — следующий резерв либо короткий явный Retry-After; без обоих неизвестная quota останавливается сразу. Длинный Retry-After не сокращается ради раннего повтора: запрос завершается. Поддержаны секунды и HTTP-дата.
- 400/401/403/422 и прочие неподходящие ошибки, неверный пользовательский запрос, ошибки серверной валидации, клиентский timeout и отмена не переключают модель.
- После любого непустого provider text, включая частичный JSON, повтор/смена запрещены. Отмена backoff закрывает client и освобождает слот.
- Строгие Pydantic, UUID allowlist, длительность маршрута, размеры и запрет выдуманных URL/координат сохранены. Неудачный ответ не сохраняется как завершённый AI-результат.
- Лимитер учитывает логические запросы, включая неудачные; физических обращений может быть до GEMINI_MAX_ATTEMPTS на запрос. Все десять live-проверок выполнялись отдельно с attempts=1.
- Логи содержат status, model ID и номер попытки; без prompts, ответов, JWT, ключей и тел provider ошибок.

### Проверки текущего запуска

| Проверка | Результат |
| --- | --- |
| Полный backend pytest | **225 passed**, включая 32 новых тестовых случая |
| Ruff app tests | PASS |
| Frontend Vitest | **58 passed**, 10 файлов |
| TypeScript tsc -b | PASS |
| Vite production build | PASS |
| Настоящий текст / казахский ответ | Успешного текста нет |
| Настоящий stream, рекомендации и однодневный AI-план | Не подтверждены; дальнейшие live-шаги не запускались |
| Сохранение настоящего AI-диалога | Не проверено: провайдер ответа не дал |
| Настоящий Gemini в native Tauri | Не подтверждён; прежние native/backend/history проверки остаются действительными |

Mock-тесты проверяют общий бюджет, capped exponential backoff, 429/503/504/404/410, Retry-After, ошибки без fallback, неверный output, частичный stream, отмену и timeout. Автотесты не расходовали реальную квоту и не меняли Supabase. Прежние предупреждения: Starlette/httpx deprecation и крупные Vite chunks.

Изменённые файлы текущего запуска: backend/app/core/config.py, backend/app/modules/ai_guide/gemini_service.py, новый backend/app/modules/ai_guide/fallback.py, backend/tests/test_guide.py, backend/.env.example, README.md, docs/GEMINI.md, docs/SECURITY.md, этот отчёт и docs/verification/stage4-gemini-final.json. Существующие незакоммиченные изменения предыдущих этапов сохранены.

Frontend, дизайн, карты, Tauri/CSP, Cargo.lock, Vite config и SQL-миграции в этом запуске не менялись. Supabase-схема/данные не изменялись. Предыдущий storage fixture не является ответом Gemini. Следующая приёмка после восстановления доступности — успешный текст, затем stream, catalog recommendations, plan, сохранение и native AI Guide. Бюджет **10/10 исчерпан**, новых вызовов без нового разрешения не будет. Push/merge и Stage 5 не выполнялись.

Обезличенный журнал: [verification/stage4-gemini-final.json](verification/stage4-gemini-final.json).

---

## Предыдущая проверка — исторический отчёт, отдельный бюджет 5

## 1. Соответствие существующей Supabase-схемы

Повторное применение миграции **не нужно и не выполнялось**. Пользователь выполнил read-only запрос backend/scripts/audit_stage4_history.sql и предоставил JSON метаданных. Результат сравнен с эталоном из чистой локальной PostgreSQL/PGlite после применения исходной 202611240001_stage4_history.sql.

Совпадают:

| Объекты | Количество | Проверка |
| --- | ---: | --- |
| Таблицы с включённым RLS | 2 | PASS |
| Колонки, типы, nullable и defaults | 16 | PASS |
| CHECK/PK/UNIQUE/FK constraints | 13 | PASS |
| Индексы | 6 | PASS |
| Owner policies USING/WITH CHECK | 2 | PASS |
| Права обычных ролей | 8 authenticated CRUD grants, anon/PUBLIC без доступа | PASS |
| RPC: сигнатуры, invoker, search_path, grants, body hashes | 3 | PASS |

При сравнении нормализованы пробелы и квалификация public. Различие версий PostgreSQL в представлении NOT NULL (contype=n у локального движка) учтено через совпадающие is_nullable колонок; это не отличие схемы.

Хеши нормализованных тел RPC совпали с исходным файлом:

| RPC | MD5 тела |
| --- | --- |
| ai_claim_generation | 5f8e6bf71c21ed8b3c4771fd8415eeca |
| ai_complete_generation | e576e88c96c7fc4b2a6afa51e437aa30 |
| ai_release_generation | 92f6b4b463eb9812955e23818c32bcdd |

У всех SECURITY INVOKER, search_path='', authenticated_execute=true, anon_execute=false. Составной FK (conversation_id,user_id) и каскадное удаление совпадают с миграцией. [Метаданные аудита](verification/stage4-20261130-schema.json). SQL Editor здесь использовался пользователем только для SELECT метаданных; агент не применял DDL/DML миграций в Supabase.

## 2. Настоящая постоянная история и два аккаунта

Пользователь вручную вошёл в аккаунт A в уже работающем LocalLens. Проверка выполнилась внутри настоящего Tauri WebView через существующий Supabase SDK, JWT backend dependency и request-scoped клиент с тем же JWT. Пароли/JWT/refresh tokens не выводились и в диагностический отчёт не записывались. service_role не использовался.

Создан один отдельный приватный диалог **Stage 4 сақтау тексеруі 2026-11-30**, два сообщения. Текст явно говорит, что это техническая проверка хранения, **не ответ Gemini**. Это диагностический storage fixture, а не подмена модели в рабочем AI Guide. Существующие диалоги, сохранения и поездки не изменялись. Запись оставлена в первом тестовом аккаунте.

Результаты:

- Настоящие ai_claim_generation → ai_complete_generation → ai_release_generation сохранили валидированную пару сообщений под владельцем A — PASS.
- Затем выполнен настоящий reload backend; дочерний процесс сменился. После перезагрузки Tauri WebView с восстановленной SDK-сессией тот же UUID и полная пара прочитаны из Supabase — PASS.
- Пользователь вручную вышел и вошёл под другим аккаунтом B. Подтверждён другой проверенный Auth user ID без публикации идентификатора — PASS.
- Список B скрывает тестовый диалог A — PASS.
- Чтение диалога A под B возвращает 404 — PASS.
- Попытка B захватить генерацию A через настоящий ai_claim_generation отклонена как 403 — PASS; чужие записи не менялись.

История работает через Supabase, без скрытого memory/localStorage fallback. Консистентность пары и rollback при ошибках/перегенерации дополнительно проверены SQL-тестами. Cancel не сохраняет незавершённый ответ; потерянное подтверждение commit восстанавливается чтением. Lease истекает через 120 секунд, старый stream не перезаписывает новый. Приватный result включает снимки карточек и план, проверенные Pydantic при чтении.

Синхронизация выполняется при загрузке, focus/visibility и явном refresh. Realtime push не включён. Нативная проверка восстановления использовала диагностическую пару; восстановление карточек/планов подтверждено автоматическими unit/browser тестами, не выдаётся за успешный live AI-план.

## 3. Настоящий Gemini — дополнительный бюджет 5/5

Ключ присутствует только в backend/.env. Значение ключа не выводилось, тарифы не подключались. Для каждой операции SDK attempts=1, автоматические повторы отключены. В этом запуске **ровно пять дополнительных обращений**, включая список моделей:

| № | Операция / модель | Реальный результат |
| --- | --- | --- |
| 1 | Обычный generate_content, gemini-3.8-flash | 503 UNAVAILABLE: высокая нагрузка |
| 2 | Одна страница models.list | Получен список stable Flash: 2.5, 3.5, 3.6, 3.7, 3.8 и aliases/omni |
| 3 | Обычный ответ, gemini-2.5-flash | 404 NOT_FOUND: модель недоступна новым пользователям для данного ключа; API рекомендует 3.8 |
| 4 | Потоковый однодневный план, gemini-3.7-flash | 503 UNAVAILABLE: высокая нагрузка |
| 5 | Потоковый однодневный план, gemini-3.5-flash | 400 INVALID_ARGUMENT: constraint schema has too many states for serving |

Для генерационных проверок Python получал реальные публичные места Supabase и отправлял только два релевантных кандидата с UUID. Provider replies не были заменены mocks. Успешный казахский ответ, полезный delta stream и AI-маршрут **настоящим провайдером не подтверждены**. Не делается вывод, что вообще нет доступных моделей: models.list не гарантирует доступность конкретной генерации, а оставшиеся модели не проверялись после исчерпания лимита.

### Найденная и исправленная проблема wire Schema

В backend/app/modules/ai_guide/schemas.py у provider_schema удалены minLength/maxLength/minItems/maxItems из схемы, отправляемой Gemini. Структура, типы, required, enum и nullable сохранены. Это уменьшает сложность finite-state constrained decoder, о которой сообщил HTTP 400. Полная строгая GuideAnswer/TravelPlan Pydantic-валидация **не ослаблялась**: все длины, массивы, UUID, число дней, extra=forbid и проверки каталога остаются на сервере. Также сохраняются max_output_tokens, raw-size cap, timeout, quota и concurrency limits.

Добавлен тест, подтверждающий, что длинный ответ, 9 place_ids/советов и план на 15 дней по-прежнему отвергаются сервером при простой схеме провайдера. После исправления новых real Gemini запросов не было — бюджет исчерпан. Поэтому исправление проверено офлайн/автотестами, но успешная live-генерация не объявляется.

В .env модель не менялась: gemini-3.8-flash остаётся основной. Альтернативы не назначались основными после неуспешных попыток. 24.11 было отдельное разрешение на пять обращений; 30.11 использован новый бюджет пяти дополнительных, без превышения любого из лимитов. Журнал текущей проверки включён в [обезличенный JSON отчёт](verification/stage4-20261130.json).

## 4. Нативный Tauri

Проверено существующее настоящее приложение из frontend/src-tauri/target/debug/locallens-desktop.exe, не отдельная браузерная копия. Его WebView2-процессы связаны с этим Tauri host. В реальном renderer выполнена временная диагностика:

- Нативный Tauri bridge invoke доступен — PASS.
- HashRouter открыл AI Guide, заголовок отображён — PASS.
- Прямой запрос из native WebView к backend http://127.0.0.1:8001/api/health — PASS.
- Настоящая авторизованная история, запись и восстановление после reload — PASS.
- Два настоящих аккаунта: проверки владельца/отказов — PASS.
- За время probe новых событий CSP violation, JS error/unhandled rejection и console.error не зафиксировано.

Диагностика использовала официальный SDK текущей сессии; логин выполнял пользователь. После проверки временные модули и route удалены, backend/app/main.py и frontend/src/main.tsx восстановлены байт-в-байт. Route /api/_stage4/verify теперь возвращает 404. Диагностические auth endpoints не остаются в приложении; CSP/permissions не менялись.

Ограничение: Computer Use runtime падал из-за отсутствующего временного kernel.js. Поэтому полноценный визуальный screenshot/F12 review через инструмент окон не выполнен. Вместо этого проверка шла кодом внутри **настоящего native WebView**, а browser E2E указан отдельно. Успешный live Gemini streaming/cancel в native UI не подтверждён: провайдер не дал успешного ответа в разрешённом бюджете. Это не заменяется storage fixture или mock-тестами.

## 5. Cargo.lock и Vite

- Cargo установлен: **1.100.1**. В процессе проверки использован полный путь / session PATH к C:/Users/User/.cargo/bin; системный PATH не изменялся.
- cargo metadata --locked --offline --no-deps — PASS.
- cargo check --locked --offline — PASS (Windows/MSVC).
- Cargo.lock содержит 404 pinned packages. Tauri 2.13.0, tauri-build 2.8.0, wry 0.58.2. Внешних git/path dependency sources нет; registry dependencies разрешены из имеющегося cache, без скачивания/обновления.
- Хеш Cargo.lock до и после проверки совпадает. Файл новый/untracked в Git; не удалялся и не перегенерировался. Его стоит включить в следующий согласованный коммит desktop-приложения.
- Пользовательская настройка Vite watch.ignored=["**/src-tauri/**"] сохранена. Proxy по-прежнему направлен на 127.0.0.1:8001, port=5173, strictPort=true.
- Vite оставался доступным во время cargo check и HMR/reload в нативной проверке. Стандартный localhost:5173 сейчас отвечает 200. Старый EACCES/обходной 5273 не является ограничением этого запуска; системные диапазоны портов не менялись.

Дизайн, другие frontend-разделы, карты, Sidebar, SQL-миграции и Rust source не менялись. Единственная runtime-правка этого запуска — упрощение provider_schema.

## 6. Автоматические проверки

| Проверка | Результат |
| --- | --- |
| Backend pytest | **193 passed** |
| Ruff | PASS |
| Frontend Vitest | **58 passed**, 10 файлов |
| TypeScript (tsc -b) | PASS |
| Vite production build | PASS |
| Local PostgreSQL/PGlite history/RLS/restart suite | PASS |
| Production bundle browser E2E с mock Auth/API/Gemini | PASS |
| Cargo metadata / cargo check --locked --offline | PASS |

SQL suite проверяет чистую миграцию, A/B/anon, SECURITY INVOKER, owner/FK/size/role, atomic commit/regenerate rollback, отмену/release/expiry/stale generation, cascade и реальный close/open локальной базы. Unit/API tests — сохранённые карточки/план, перезапуск repository/app, отсутствующую схему, lost commit acknowledgement, секреты, неверный provider output, 429/503/timeout/cancel/лимиты. Browser E2E — restore, смену аккаунтов, подтверждение маршрута, остановку без повторного submit, unavailable state, 1024/390 и исходный CSP.

Автотесты не обращались к настоящему Gemini и не меняли реальную Supabase. Browser E2E не выдаётся за live Gemini или native host. Предупреждения: прежнее Starlette/httpx deprecation, Vite main chunk около 687 KB и MapLibre около 1.08 MB. Нативный installer/release package не собирался.

## 7. Изменённые файлы именно этого запуска

- backend/app/modules/ai_guide/schemas.py — упрощена только wire Schema.
- backend/tests/test_guide.py — регрессия серверных ограничений.
- backend/scripts/audit_stage4_history.sql — новый read-only SELECT метаданных, не миграция.
- docs/BACKEND_STAGE4.md, README.md, docs/GEMINI.md, docs/SECURITY.md.
- docs/verification/stage4-20261130.json, stage4-20261130-schema.json — обезличенные результаты.
- docs/previews/stage4-guide-*.png — обновляемые browser mock fixture previews.

Cargo.lock и vite.config.ts — существующие изменения пользователя, проверены и сохранены. Другие незакоммиченные изменения предыдущих этапов не перезаписывались. Временная диагностическая instrumentation удалена. Секреты не записывались в отчёты, .env не менялись.

## 8. Запуск и оставшаяся приёмка

Сейчас frontend и backend уже работают. Для повторного запуска:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

```powershell
npm.cmd --prefix frontend run dev
```

Нативный режим запускает свой beforeDevCommand; не запускайте вторую копию Vite на занятом 5173:

```powershell
npm.cmd --prefix frontend run desktop:dev
```

В существующем процессе достаточно использовать уже открытый Tauri. Сохраняйте Cargo.lock и watcher ignore; системные инструменты переустанавливать не требуется. Конфигурация Gemini — только backend/.env (GEMINI_API_KEY, GEMINI_MODEL, timeout/max_output_tokens). Для публичной поставки общий ключ должен оставаться в авторизованном серверном gateway, не installer/React/Tauri. Credential Manager/sidecar/release signing остаются отдельными релизными задачами.

**Осталось для полного завершения Stage 4:** новый явно разрешённый короткий live smoke после исправления схемы и доступности провайдера: обычный казахский ответ, потоковый ответ, структурированный план и успешный native AI-диалог. Текущий бюджет 5/5 исчерпан, новых вызовов без нового разрешения не будет. Успех модели нельзя вывести только из status configured=true или списка models.

Существующие таблицы не удалялись, миграции автоматически не применялись, RLS/CSP не ослаблялись, системные инструменты не переустанавливались, платные тарифы не подключались. Push/merge и Stage 5 не выполнялись.
