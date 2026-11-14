# Безопасность LocalLens Desktop + Gemini

## Текущая реализация

- `.env`, секреты, зависимости и build output исключены из Git. Gemini-ключ задаётся только в `backend/.env` как `GEMINI_API_KEY`; в шаблоне значение пустое, в Settings — SecretStr с repr=False. Он не передаётся React, Tauri, ответам API или GitHub. В SDK ключ передаётся явно, без GOOGLE_API_KEY/Vertex fallback.
- Supabase использует только `sb_publishable_` ключ. `service_role`, DB passwords и привилегированная PostgreSQL-роль не используются. Настоящая база/RLS/storage не менялись и не проверялись.
- Все платные AI POST и `/api/auth/me` используют `require_session`: сетевой Supabase Auth `get_user`, user ID из подтверждённого JWT, request-scoped клиент с тем же токеном для RLS. Нет общего mutable user session. Transport закрывается в конце запроса. Нет/неверный токен — 401, неподготовленный/недоступный Auth — 503.
- `/api/auth/me` возвращает только ID, без email/metadata/token. Успешные приватные/AI ответы имеют Cache-Control: no-store. Публичные health/status не содержат ключа или URL базы; status configured не является проверкой соединения.
- Supabase login UI существующего аккаунта реализован в AI-разделах. Frontend session только в памяти: persistSession:false, detectSessionInUrl:false; нет refresh token в localStorage. Регистрация/OAuth/deep links и защищённое длительное хранение сессии пока не реализованы.
- Перед передачей вопроса/предпочтений/изображения Google требуется явное согласие. Не включать чужие персональные данные. Изображения не сохраняются на диск, в Storage или Gemini Files API: только очищенный inline JPEG после проверки фактического JPEG/PNG/WebP, размера 5 MiB, 16 MP и одного кадра. EXIF/GPS/metadata удаляются; тело JSON ограничено 64 KiB, приём тела — 10 секунд.
- Общие лимиты платных вызовов: user/global minute и rolling-day quotas, 2 concurrent SDK calls по умолчанию, deadline 30 секунд и max output tokens. Automatic retries/function calling отключены. Ошибки SDK, prompts, JWT и ключи не логируются/не возвращаются. Неудачные вызовы тоже учитываются.
- Limiter находится в памяти одного локального процесса и сбрасывается при restart: это не distributed limiter или финансовый hard cap. Для нескольких workers/удалённого сервера нужен общий budget/rate limiter и лимиты Google project.
- CORS — точные `http://localhost:5173`, `http://127.0.0.1:5173`, `http://tauri.localhost`; без wildcard/null/cookie credentials. Разрешены GET/POST/OPTIONS и Authorization, Content-Type, X-AI-Consent. CORS не заменяет авторизацию.
- Tauri main capability имеет permissions:[]: нет shell/fs/opener/http plugins или invoke handlers. CSP ограничивает UI локальными ресурсами, IPC и backend; Supabase host нужно добавить явно для Auth. Google-host в CSP не нужен: Gemini вызывается Python.
- Swagger/OpenAPI выключены в desktop/production. Backend слушает только loopback. SDK mocks обязательны в tests: autouse fixture запрещает создание настоящего genai.Client.

## Достоверность и приватность геолокаций

Названия/координаты/источники берутся из server-side каталога подтверждённых публичных UNESCO объектов, не создаются Gemini. Неизвестные/дублированные IDs, дополнительные sources/coordinates, URL/числовые координаты в narrative отклоняются. WildLens возвращает только possible match с каталогом или unknown; не ищет частные адреса и людей, не принимает GPS из фото. Свободный AI-текст и privacy flag модели могут ошибаться — это не доказательство фактов/места съёмки. До расширения каталога нужны проверка публичности и первичные источники.

Python recommendations/route сохраняются при отказе Gemini. Haversine между reference points — не дорожные directions/ETA или маршрут посещения: нельзя выдавать его за реальную навигацию.

## Перед следующими функциями/релизом

1. Реальные RLS/owner policies проверять двумя пользователями, anonymous и expired token. USING/WITH CHECK на нужные операции, server-side ownership и верифицированный user ID обязательны. Не отключать RLS. Миграции — только после подтверждения владельца.
2. Для сохраняемых файлов — private bucket, owner paths/policies, короткоживущие signed URLs. Не публиковать пользовательские данные/точные чувствительные координаты без разрешения. Текущий upload только в памяти, без постоянного хранения.
3. Не встраивать общий Gemini key, service_role или DB password в Rust/Python executable, .env рядом с распространяемым installer или frontend bundle. Текущий backend/.env — локальный пользовательский development/BYOK-файл, не артефакт поставки. Для общего ключа нужен авторизованный gateway; защищённое пользовательское хранение ещё не реализовано.
4. Перед автономным sidecar/чувствительными локальными endpoints — per-run process token, known-binary-only startup, health timeout и завершение только собственного child process. Loopback/CORS недостаточно против другого локального процесса; не выставлять локальный API в LAN.
5. Для AI/ввода сохранять строгие Pydantic limits, bounded outputs, budget и тайм-ауты. Не принимать произвольные URL для скачивания (SSRF), не выполнять инструкции из prompt/изображения. React выводит plain text, без непроверенного HTML.
6. Реальный Supabase/Gemini и installer ещё требуют интеграционной проверки. Native toolchain/sidecar, OAuth callbacks, Credential Manager, подпись/update/uninstall остаются отдельными задачами. Не расширять native capabilities без конкретного сценария.

[Настройки и ограничения Gemini](GEMINI.md), [Supabase get_user](https://supabase.com/docs/reference/python/auth-getuser), [Tauri capabilities](https://v2.tauri.app/security/capabilities/).
