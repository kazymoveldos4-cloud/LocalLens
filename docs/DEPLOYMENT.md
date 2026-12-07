# Windows Desktop: локальный запуск и будущая сборка

Основная цель — Windows Desktop. Frontend hosting сейчас не требуется. FastAPI и React запускаются локально; база/авторизация находятся в Supabase. Предыдущие hosting-конфигурации сохранены только как .disabled в archive/hosting, инструменты развёртывания не читают их из корня проекта.

## Требования Windows

- Node.js 22.12+ (24 LTS рекомендуется), Python 3.12, uv.
- Rust через rustup: stable-x86_64-pc-windows-msvc; не GNU toolchain.
- Visual Studio Build Tools: workload Desktop development with C++, MSVC x64/x86 и Windows 10/11 SDK.
- Microsoft Edge WebView2 Runtime.

[Официальные Windows prerequisites](https://v2.tauri.app/start/prerequisites/). После установки перезапустить терминал, проверить rustc --version, cargo --version и npm.cmd --prefix frontend run desktop:info. Системные toolchains автоматически не устанавливаются: подготовка проекта не меняет настройки системы.

## Запуск

1. Из корня: npm.cmd --prefix frontend ci; uv sync --project backend --extra dev --frozen.
2. Подготовить .env по примерам, не перезаписывая свои значения. Ключи необязательны для health/UI.
3. В отдельном терминале из backend: .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001.
4. Для browser: npm.cmd --prefix frontend run dev. Для Windows shell: npm.cmd --prefix frontend run desktop:dev. Одновременно эти два frontend-процесса не нужны.

Tauri запускает Vite автоматически, использует его порт 5173. Backend всегда слушает loopback, не 0.0.0.0.

## Режим packaged shell

npm.cmd --prefix frontend run desktop:build создаёт Rust executable и NSIS installer при наличии toolchain. Артефакты: frontend/src-tauri/target/release и target/release/bundle/nsis. Installer пока содержит только shell/UI: без отдельно запущенного Python будет показан статус Backend недоступен. Не выдавать эту сборку за автономный релиз.

Backend env: APP_ENV=desktop (Swagger выключен), CORS_ORIGINS=["http://tauri.localhost"]. До полного перехода можно оставить также два локальных Vite origins. Точная пара scheme/host/port важна. Не разрешать null origin или wildcard. Production/server mode отдельно сохраняет требование HTTPS CORS.

VITE_API_BASE_URL пустой: dev использует proxy; build использует http://127.0.0.1:8001. Переопределение — публичный адрес, не секрет. После изменения нужен rebuild. Стандартная HTTP-схема Tauri выбрана для локального HTTP API: HTTPS-схема ограничивает mixed content. Проверить соединение на реальном WebView2 до релиза.

## Supabase Auth в desktop

Заполнить SUPABASE_URL/PUBLISHABLE_KEY на backend; VITE_SUPABASE_URL/PUBLISHABLE_KEY на frontend для входа в AI-разделах. В Tauri config добавить точный https://PROJECT.supabase.co в connect-src у csp и devCsp. Не выключать CSP. Для Realtime впоследствии отдельно разрешить точный wss origin.

Сессии frontend сейчас только в памяти, без localStorage persistence и без автоматического чтения callback URL. Повторный вход после перезапуска ожидаем; login по email/password существующего аккаунта уже доступен в AI-разделах. OAuth/deep links, redirect allowlist и хранение refresh token в Windows Credential Manager потребуют отдельного сценария и проверки; эти функции сейчас не реализованы.

## Перед автономным релизом

Следовать SIDECAR.md: Python binary, lifecycle, per-run process authentication, интеграционный smoke на чистой Windows VM без Python. Затем проверить NSIS uninstall/update, подпись installer, SmartScreen, отсутствие ключей/данных в артефактах. Публикация и push — только с разрешения владельца.
