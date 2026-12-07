> Final Fix 30.11.2026: новый бюджет 10/10 исчерпан. Plain-запросы после исправления схемы вернули 503/504, omni-1.2 — 429 с quota=0; models.list успешен. Генерация не подтверждена. Ограниченный настраиваемый fallback протестирован; .env не менялся. [Результаты](BACKEND_STAGE4.md).

# Gemini в LocalLens

Основной AI-провайдер — Gemini Developer API через официальный Python SDK `google-genai` (lock: 2.34.0). Прежний адаптер `backend/app/integrations/gemini_client.py` сохранён для совместимости. Stage 4 добавляет streaming-сервис `backend/app/modules/ai_guide/gemini_service.py`; см. [отчёт Stage 4](BACKEND_STAGE4.md). React и Tauri обращаются только к FastAPI, не к Gemini.

Настройка по умолчанию — gemini-3.8-flash; успешный live-ответ пока не подтверждён. Резервы по умолчанию пусты; модели из списка API нельзя считать рабочими без успешной генерации. Политика ограниченного fallback описана в BACKEND_STAGE4.md.

## Подключение ключа

1. Создать свой ключ в [Google AI Studio](https://aistudio.google.com/app/apikey). Не присылать ключ в чат и не добавлять в код.
2. Открыть только `backend/.env`. Файл уже создан с пустым ключом, если раньше отсутствовал; существующие .env не перезаписываются. Для нового checkout скопировать backend/.env.example только если .env нет.
3. Добавить локально:

```dotenv
GEMINI_API_KEY=ваш_локальный_ключ
GEMINI_MODEL=gemini-3.8-flash
GEMINI_FALLBACK_MODELS=[]
GEMINI_MAX_ATTEMPTS=2
GEMINI_BACKOFF_INITIAL_SECONDS=0.5
GEMINI_BACKOFF_MAX_SECONDS=4
GEMINI_TIMEOUT_SECONDS=60
GEMINI_MAX_OUTPUT_TOKENS=4096
AI_REQUESTS_PER_MINUTE=6
AI_REQUESTS_PER_DAY=50
AI_GLOBAL_REQUESTS_PER_MINUTE=30
AI_GLOBAL_REQUESTS_PER_DAY=200
AI_MAX_CONCURRENT_REQUESTS=2
```

Не записывать ключ в frontend/.env, VITE_*, Tauri config, .env.example, тесты, screenshots, GitHub или installer. `backend/.env` игнорируется Git. Settings читает именно backend/.env независимо от текущего каталога; ключ — SecretStr с выключенным repr. SDK получает его явно, без fallback на GOOGLE_API_KEY/Vertex.

Это локальный development/BYOK-сценарий. При будущей упаковке sidecar нельзя включать .env или общий ключ команды в приложение. Desktop binary не защищает встроенные секреты. Для общего production ключа нужен отдельный авторизованный gateway; база/авторизация по-прежнему Supabase.

## Установка и запуск

Из корня (если uv не в PATH, вместо него использовать .\.tools\uv\uv.exe):

```powershell
uv sync --project backend --extra dev --frozen
npm.cmd --prefix frontend ci
```

Терминал 1:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Терминал 2:

```powershell
npm.cmd --prefix frontend run dev
```

Открыть http://127.0.0.1:5173. После изменения ключа/модели перезапустить backend; .env не обязана отслеживаться reload. Frontend rebuild для Gemini-настроек не нужен.

Tauri: после установки Rust/MSVC/SDK вместо Vite запустить npm.cmd --prefix frontend run desktop:dev. Backend всё ещё запускается отдельно. Gemini-host в Tauri CSP добавлять не нужно: Google вызывается Python, не WebView.

## Как проверить Gemini

Проверка конфигурации без сети и расхода квоты, из корня:

```powershell
.\backend\.venv\Scripts\python.exe -m app.check_gemini
```

Либо GET http://127.0.0.1:8001/api/ai/status. configured показывает только наличие ключа, не валидность/доступность модели. Ключ никогда не возвращается.

После добавления ключа ОДИН явный живой запрос (может расходовать деньги/квоту):

```powershell
.\backend\.venv\Scripts\python.exe -m app.check_gemini --live
```

Эта диагностика не требует Supabase, отправляет только фиксированный общий вопрос и не печатает ответ/ключ. Она запускается вручную, не входит в тесты. Её квота процесса отдельна от работающего API, поэтому не использовать как публичный endpoint или обход API лимитов.

Для проверки в интерфейсе нужны также Supabase URL/publishable key на backend и frontend и существующий аккаунт. В AI Guide/WildLens/Route Planner появится форма входа по email/password. SDK сохраняет сессию; регистрация и восстановление через email OTP описаны в BACKEND_STAGE3.md. OAuth отсутствует. Backend проверяет user JWT через Supabase Auth; права/база не изменяются приложением без отдельной реализации feature endpoints.

В Tauri для входа добавить точный HTTPS host своего Supabase проекта в connect-src у csp/devCsp, как описано в DEPLOYMENT.md. Для browser dev это не нужно.

Пример проверки UI: войти → AI Guide → вопрос «Как подготовиться к культурной поездке?» → подтвердить передачу запроса Google → отправить. WildLens: выбрать собственное изображение публичного объекта → подтвердить обработку → проверить. Если нет совпадения с каталогом, нормальный ответ — «Место не определено».

## API

Все POST требуют `Authorization: Bearer <Supabase access token>`. Token — только в заголовке, не в URL/логах. Идентичность из тела/заголовка user_id не принимается. Без входа — 401; без настроенного Supabase Auth — 503. Не отключать auth ради проверки Gemini: для неё есть локальная явная CLI-команда.

- GET /api/catalog/places — открытый каталог подтверждённых публичных мест, без AI-запроса.
- GET /api/ai/status — provider/model/configured, без ключа и сетевого вызова Gemini.
- POST /api/ai-guide/ask — JSON `{ "question": "Как подготовиться к поездке?", "external_processing_consent": true }`.
- POST /api/recommendations — JSON `{ "interests": ["culture"], "preferences": "Интересует архитектура", "external_processing_consent": true }`. Python ранжирует по совпадению tags, Gemini добавляет персональный текст. `personalize:false` — только Python, без Gemini/consent.
- POST /api/route-planner/plan — JSON `{ "place_ids": ["unesco-1103", "unesco-1145"], "external_processing_consent": true }`. Python использует nearest-neighbor с фиксированным первым пунктом и haversine. Gemini поясняет результат. `explain:false` — без Gemini/consent. Это опорные расстояния по прямой, НЕ дороги, оптимальный TSP, время в пути или инструкции по проезду.
- POST /api/wildlens/analyze — raw bytes JPEG/PNG/WebP с Content-Type и `X-AI-Consent: true`. Не multipart, base64 JSON или URL. До 5 MiB, 16 MP, один кадр. Декодирование/проверка MIME, удаление метаданных/EXIF/GPS, уменьшение до 1600px и JPEG re-encode выполняются ДО отправки. Файл/имя не сохраняются, Files API/публичный Storage не используются.

В рекомендациях и Route Planner при отказе Gemini возвращается Python-результат с ai_warning (включая status/retry_after), а персонализация/пояснение — null. Guide/WildLens возвращают обычный HTTP error. Клиент не должен автоматически повторять запросы.

## Ошибки и лимиты

401 — нужна сессия; 413 — превышен размер/пиксели; 415 — неподходящий фактический формат; 422 — некорректный ввод/нет согласия; 429 — локальный лимит или квота Gemini (Retry-After); 502 — пустой/повреждённый/недопустимый ответ модели; 503 — отсутствует конфигурация, неверный ключ/model или провайдер недоступен; 504 — тайм-аут.

Подробности ошибок SDK и пользовательские prompts не логируются и не возвращаются. По умолчанию: 6 запросов/мин и 50/rolling 24h на подтверждённого пользователя, 30/мин и 200/rolling 24h на весь один backend-процесс, 2 одновременных SDK-вызова. Квота общая для четырёх AI-функций. Неудавшиеся/отменённые вызовы тоже учитываются; автоматических SDK retries нет. JSON тела ограничены 64 KiB, upload — 5 MiB, приём тела — 10 секунд.

Limiter хранится в памяти одного локального процесса, сбрасывается после перезапуска; это НЕ финансовый hard cap и НЕ distributed limiter. Использовать один worker. Для нескольких процессов/сервера нужен общий limiter/budget в Redis/БД и лимиты проекта Google, согласованные отдельно. Кроме обычного JWT, перед автономным sidecar/чувствительными локальными API ещё нужен per-run process token по SIDECAR.md.

## Проверенные места и пределы достоверности

Starter catalog содержит всего два публичных объекта, без изменений Supabase:

- Мавзолей Ходжи Ахмеда Ясави: [описание UNESCO](https://whc.unesco.org/en/list/1103/), [координаты UNESCO](https://whc.unesco.org/en/list/1103/maps/).
- Петроглифы Танбалы: [описание UNESCO](https://whc.unesco.org/en/list/1145/), [координаты UNESCO](https://whc.unesco.org/en/list/1145/maps/).

Координаты пересчитаны из DMS источника в Python; это reference points UNESCO, не входы/подъезды. URLs/names/coordinates в ответах берутся из серверного каталога. Модель может выбирать только известные ID; неизвестные/дублированные ID, поля sources/координат и URL/числовые координаты в narrative отклоняются. Изображения сравниваются только с этим каталогом, без глобального Google Maps поиска. Новые реальные места нужно добавлять с проверенным источником; не брать их из свободного ответа модели.

Свободный текст Gemini — генеративный совет/пояснение с предупреждением, не верифицированный факт. Prompt/schema/проверки снижают галлюцинации, но не доказывают истинность каждого предложения. Если доказательств нет, требуется отказ от фактического ответа. Не использовать AI для цен, расписаний, частных адресов или чувствительной геолокации. WildLens не определяет человека/частное жильё и не устанавливает место съёмки: возвращает только возможное совпадение публичного landmark, qualitative low/medium либо unknown. Детекция приватности моделью может ошибаться, поэтому точные координаты из изображения не принимаются вообще.

## Тесты без расхода квоты

```powershell
.\backend\.venv\Scripts\python.exe -m pytest -q backend/tests
.\backend\.venv\Scripts\ruff.exe check backend
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
```

Autouse fixture запрещает создание настоящего genai.Client. Тесты используют mock SDK/HTTP: ошибки, дедлайн, квоты, изоляцию auth, недопустимые ответы, image MIME/EXIF/animation/size, Python ranking/route. Live CLI в тестах не вызывается.

[Модель Flash](https://aistudio.google.com/docs/models/gemini-3.8-flash) · [Официальный Python SDK](https://googleapis.github.io/python-genai/).

## Fallback Stage 4

Общий GEMINI_MAX_ATTEMPTS (1–5, default 2) ограничивает все модели вместе; SDK retries выключены. 503/504 допускают повтор, 404/410 требуют следующий резерв; 429 требует резерв или короткий Retry-After. Длинный cooldown не сокращается ради повтора. После provider text, при валидации, отмене и клиентском timeout повторов нет. Полная серверная валидация сохранена. Резервы задаются JSON-массивом только после реального smoke совместимых stable Flash-моделей.
