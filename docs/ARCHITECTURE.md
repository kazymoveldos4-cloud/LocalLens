# Архитектура LocalLens Desktop

Основной язык: Python 3.12. FastAPI отвечает за бизнес-логику, права доступа, маршруты и AI API. React + TypeScript отвечает за интерфейс. Tauri 2 — минимальная native-оболочка Windows. Supabase PostgreSQL/Auth предоставляет базу и идентификацию.

## Текущий поток

Tauri WebView2 (или браузер) → React Router → features → lib/api.ts → локальный FastAPI → integrations → Supabase.

В development Tauri открывает Vite на http://127.0.0.1:5173 и использует его /api proxy на 127.0.0.1:8000. Браузерный запуск остаётся доступен. В packaged shell статический frontend находится внутри приложения, proxy отсутствует: lib/runtime.ts выбирает http://127.0.0.1:8000, либо явный VITE_API_BASE_URL. При смене API origin нужно согласованно обновить CSP и CORS.

Для Tauri используется HashRouter: навигация по встроенным файлам не зависит от rewrite на сервере. В браузере сохранён BrowserRouter. Все 8 разделов и их папки сохранены: home, explore, hidden-gems, culture, saved, route-planner, ai-guide, wildlens. Декоративный пейзаж Home не является картой или реальными геоданными.

## Python и Supabase

create_app принимает Settings. api/health.py — публичный liveness, api/auth.py — read-only проверка текущей идентичности. core/auth.py проверяет access token сетевым get_user в настроенном Supabase Auth. Собственная подпись JWT без проверки или user_id из запроса не используются.

Доступ к будущим приватным данным: Depends(require_session) → AuthenticatedSession(user_id, client). JWT установлен только на request-scoped Supabase client; HTTP transport закрывается после запроса. Отдельные пользователи не разделяют сессию. Запросы PostgREST выполняются с publishable key + проверенным user JWT, чтобы политики auth.uid() могли применяться. Реальные таблицы/политики не созданы и не проверены.

Публичная фабрика create_public_client сохранена для anonymous access под RLS. Нельзя заменять ей авторизацию приватных endpoints. Service_role и привилегированная PostgreSQL-роль не используются.

## Tauri

frontend/src-tauri содержит Cargo.toml, entrypoints, tauri.conf.json и capability main с permissions: []. Нет shell, filesystem, HTTP или opener plugins, нет пользовательских invoke commands. Сетевые запросы выполняются браузерным fetch под CSP/CORS. Production CSP ограничивает соединения локальным API/IPC; подключение реального Supabase host требует явного изменения allowlist. Локальный HTTP origin Windows shell — http://tauri.localhost.

Сейчас Tauri не запускает Python. Папка binaries и документ SIDECAR.md резервируют следующий этап; externalBin пока отсутствует. Будущий Rust-код должен владеть процессом backend, проверять health и завершать только собственный дочерний процесс.

## API

GET /api/health → 200: status, service, version, supabase_configured. Liveness не проверяет Auth, сеть или RLS.

GET /api/auth/me → 200 {"id":"UUID"} с валидным access token; 401 без/с неверным токеном; 503 если Supabase не настроен или недоступен. Ответ не содержит email, metadata или token, Cache-Control: no-store.

Для feature endpoints оставлены отдельные пакеты app/modules/*. Никакие существующие страницы или функции не удалены. Изменение базы/миграции — только после подтверждения владельца проекта.

## Gemini integration

app/integrations/gemini_client.py — единственный адаптер google-genai. app/api/ai.py подключает Guide/WildLens/recommendations/route endpoints; модули по-прежнему разделены по разделам. Python ранжирует каталог и вычисляет haversine/nearest-neighbor, Gemini только персонализирует/поясняет. WildLens валидирует/очищает raw upload и сравнивает с известными IDs. app/core/ai_limits.py и body_limit.py ограничивают вызовы/ввод. Все платные POST требуют подтверждённый Supabase JWT и согласие. База/схема не менялись. [Контракты, настройки и границы](GEMINI.md).
