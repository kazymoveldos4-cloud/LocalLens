# LocalLens — Groq / Gemini: финализация Stage 4/5

Дата: 5 декабря 2026. Ветка: `feature/stage6-top-events`; все изменения Stage 6 сохранены. Stage 7 не начат. Push/merge, миграции и production-записи не выполнялись. Системные инструменты не переустанавливались.

**Готовность:** настоящий короткий казахский ответ и JSON streaming Groq подтверждены. Настоящий AI-маршрут пока не подтверждён: ответы отклонялись строгими проверками либо провайдером. Постоянная история проверена автоматическими тестами, но новый Groq-диалог в живой Supabase не записан. WildLens ожидает указания пользователем согласованного тестового файла. Полностью закрывать Stage 4/5 нельзя.

## Архитектура

- `app/integrations/ai_provider.py`: структурные Protocol для Guide.stream и Vision.analyze. Существующие GuideGemini/WildLensService и новый GroqService совместимы с контрактами.
- `ai_dispatch.py`: выбранный primary, только явно настроенные compatible model/provider fallbacks, один logical rate-limit reservation, общий timeout и максимум попыток. После любых provider content/reasoning tokens переключение запрещено, даже если UI ещё не получил delta. 400/422/валидация/неверный UUID не вызывают fallback; длинный Retry-After не обрезается. Отмена закрывает генераторы/SDK streams и освобождает слот. В текущем .env Gemini fallback выключен, Gemini-вызовов за эту работу 0.
- `groq_client.py`: официальный **groq==1.7.0**, AsyncGroq, фиксированный endpoint, max_retries=0, timeout, no redirects; никаких API-ключей на frontend. Все models/chat/vision HTTP attempts учитываются durable SQLite hook до передачи транспорта.
- `groq_service.py`: обычный чат — настоящий SSE Groq в JSON Object mode, затем строгая Pydantic/domain validation; маршруты — отдельный strict JSON Schema nonstream request, затем та же серверная проверка. Plan delta выдаётся только после полной проверки: это не токеновый streaming маршрута. Provider schema не заменяет ограничения Pydantic.
- `ai_guide/validation.py`: прежние проверки Gemini извлечены без ослабления и используются обоими провайдерами. UUID только из retrieved Supabase catalog; проверяются дубликаты, длительность плана, URLs/координаты/секреты и размеры. Добавлено распознавание gsk_-подобных секретов.
- `legacy_ai.py`: старые ask/recommend/route-explanation endpoints тоже следуют выбранному provider; не отправляют запрос Gemini неявно при Groq primary. Их схемы Narrative/VisualResult и проверки legacy строковых ID сохранены; они не смешиваются с UUID нового каталога.
- История Conversations, generation lease/version RPC, Supabase Auth/RLS и маршруты сохранения не менялись. Groq использует прежний API-path prepare → retrieve → validate → finish. Новый результат не объявляется успешным до подтверждённого commit истории.

Весь SDK output, system prompts и raw error bodies не возвращаются пользователю и не логируются. Live diagnostic outputs содержат только синтетические вопросы/публичный каталог, лежат в ignored `.tools/`; ключ только backend/.env. Локализация изменилась только в названиях AI-провайдера и согласии на Groq/Google; дизайн/CSP/RLS/порты не менялись.

## Официальная документация

Проверены [SDK](https://console.groq.com/docs/libraries), [модели](https://console.groq.com/docs/models), [Free Plan limits](https://console.groq.com/docs/rate-limits), [Structured Outputs](https://console.groq.com/docs/structured-outputs), [Vision](https://console.groq.com/docs/vision).

Существуют текущие документированные Free Plan кандидаты `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`; все три также возвращены настоящим models.list для ключа. Это не означает, что все три проверены генерацией. **Рабочий по тексту/streaming: openai/gpt-oss-20b.** 120b не генерировал ни одного ответа в этой работе. Qwen — документированная мультимодальная **preview** модель с Free Plan лимитами, но её vision generation ещё не проверялась. Enterprise/устаревшие модели не выбирались.

Structured Outputs не поддерживает streaming: поэтому strict-план и потоковый JSON-чат разделены явно. Free Plan подтверждён пользователем; аккаунт/billing не менялись. Доступность модели и локальный limiter не являются гарантией бесплатности при последующей самостоятельной смене тарифа. Никакого апгрейда или paid service tier код не запрашивает.

## Конфигурация

Локальный backend/.env обновлён после успешного казахского ответа, остальные значения/секреты и Stage 6 сохранены:

```dotenv
AI_PROVIDER=groq
GROQ_API_KEY=<только локально>
GROQ_MODEL=openai/gpt-oss-20b
GROQ_FREE_PLAN_CONFIRMED=true
AI_FALLBACK_PROVIDERS=[]
GROQ_FALLBACK_MODELS=[]
AI_PROVIDER_MAX_ATTEMPTS=2
GROQ_TIMEOUT_SECONDS=60
GROQ_MAX_OUTPUT_TOKENS=4096
GROQ_REQUEST_LIMIT=10
WILDLENS_PROVIDER=groq
GROQ_VISION_MODEL=
WILDLENS_FALLBACK_PROVIDERS=[]
```

WildLens model остаётся пустой: /api/wildlens/status configured=false честно блокирует непроверенную генерацию и случайное использование Gemini. После отдельно согласованного изображения и успешного smoke можно включить qwen/qwen3.8-27b. Ключи Gemini и старые model settings сохранены; для выбора альтернативы есть AI_PROVIDER=gemini, но реальные Gemini-вызовы в рамках этого задания запрещены. Cross-provider fallback включается только явно и с понятным согласием на обоих обработчиков.

Пример в .env.example по умолчанию оставляет Gemini и неподтверждённый Free Plan=false: новое окружение не объявляет Groq рабочим без проверки.

**Жёсткий текущий бюджет:** `backend/.local/groq-finalization.sqlite3`, максимум 10 суммарных обращений, без сброса при рестарте/наступлении суток/смене провайдера. Учтено **9**, осталось **1**. Модельный список, ошибки и ручные повторы включены; SDK retries отключены. До нового разрешения нельзя удалять/пересоздавать ledger или увеличивать envelope для обхода лимита. После исчерпания runtime тоже остановится. Обычные UI retry-кнопки расходуют этот же бюджет. Автоматические тесты работают только с временными ledger и mock transports.

## Живые проверки: 9 обращений

| № | Проверка | Результат |
|---|---|---|
| 1 | Models.list | Три Free Plan кандидата доступны ключу |
| 2 | Короткий текст, 20b | Некорректный тест из-за Unicode stdin PowerShell; ответ на русском, finish=length. Учтён |
| 3 | Исправленный короткий текст, 20b | Казахский ответ, finish=stop |
| 4 | GroqService JSON streaming, 20b | Настоящий stream, 1 answer-delta, полный ответ прошёл серверную валидацию |
| 5 | Stream-план, реальные места Supabase | 502: incorrect trip duration; результат не сохранялся |
| 6 | Уточнённый planning contract, stream-план | 502: invalid structured data; без автоматической регенерации |
| 7 | Strict nonstream-план | 502: invalid structured data; исправлена конвертация schema properties.title |
| 8 | Исправленный strict-план | 502: unverified place identifier; защита отклонила UUID вне каталога |
| 9 | Strict-план с enum реальных UUID | 502: нормализованная ошибка провайдера; настоящий маршрут не подтверждён |

Вызовы 5–9 читали только public Supabase catalog через anon RLS, не пользовательские данные. Нельзя выдавать эти отклонённые планы за рабочий маршрут. После №9 provider-schema/совместимость strict enum остаётся live-ограничением; точное raw provider error body не сохранялось. Следующая диагностика требует нового разрешённого бюджета после тестового изображения, не бесконечных повторов.

Настоящий ответ №3:

> Қуанышқа толы саяхатта жүріп, әр моменттен ләззат алам!

Ответ №4 — казахский совет по подготовке к поездке; медицинская часть является непроверенным AI-текстом, не медицинской рекомендацией. Проверялся формат и язык, а не достоверность этой рекомендации. Ни одного вымышленного результата или mock вместо live-response runtime не выдавал.

## Проверки кода и хранения

- **381 backend tests passed**, включая **24 новых** Groq tests: SDK MockTransport/no hidden retries, hard cap до транспорта, restart budget, shared logical quotas, compatible fallback, no fallback after output, Retry-After, cancel, structured schema field title, enum UUID, safety/vision, legacy selection, история через прежний commit RPC и изоляция аккаунтов после пересоздания app. Одно прежнее предупреждение Starlette/httpx.
- Ruff: pass. **102 frontend tests passed**, TypeScript и production build pass; прежний Vite chunk-size warning.
- Локальный history SQL/RLS suite pass: database restart, atomic generation/regeneration, cancellation/leases, A/B/anon и SECURITY INVOKER.
- WildLens SQL: **25 assertions pass**. Stage 6 events **44** + SeatGeek **24** assertions pass. Все disposable local harnesses, не production.
- Реальные Gemini / Ticketmaster / SeatGeek API-запросы за эту работу: **0**. Реальные Groq **9/10**.

## Запуск и native

Запущены FastAPI `http://127.0.0.1:8001` и Tauri dev/Vite `http://127.0.0.1:5173`. Реальные GET health, ai/status, wildlens/status и frontend вернули HTTP 200. ai/status сообщает provider=groq, model=20b, configured=true; live_connection_tested остаётся false по прежнему контракту status, а результаты smoke описаны отдельно. WildLens configured=false до проверки модели.

```powershell
cd backend
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

В другом терминале: `cd frontend`, затем `npm run desktop:dev` (или npm run dev для браузера, не второй Vite одновременно). В существующие запущенные процессы не вмешиваться; в этой работе перезапущен только созданный агентом backend.

Tauri cargo dev compile завершился, запущен locallens-desktop.exe. GUI-приёмка не выполнена: computer-use node_repl повторно упал с Cannot find module временного kernel.js. Пользователь сообщил, что до запуска приложение не было открыто. Нельзя считать компиляцию доказательством нативного AI-чата, login или живого сохранения истории. Пароли/JWT в чат не запрашивались.

## Оставшиеся шаги

1. Пользователь указывает конкретный локальный файл для уже согласованной передачи Groq. Изображение должно пройти прежнюю очистку EXIF/resize/re-encode; оригинал/метаданные не отправляются. На него зарезервирован последний вызов. Пока файла нет — запрос не выполняется.
2. После проверки vision решить, можно ли включать preview Qwen в WildLens; не объявлять модель production-stable.
3. Диагностика strict-плана после нового согласованного бюджета: получить безопасную категорию provider-schema error, не ослабляя enum/server validation. Проверить реальный валидный маршрут.
4. Войти вручную тестовым аккаунтом в Tauri; проверить новый настоящий диалог, commit/readback, закрытие/открытие и другой аккаунт. Не отправлять дополнительные AI-запросы сверх остатка бюджета. Сейчас живое хранение Groq не подтверждено.
5. Выполнить native UI-приёмку, когда доступен работающий UI-инструмент или ручной проверяющий. Не менять CSP/RLS/порты для обхода этой проблемы.

Stage 4 и Stage 5 остаются незакрытыми по указанным live-проверкам. Stage 6 сохранён, Stage 7 не начат.
