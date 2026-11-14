Актуальный отчёт следующего этапа: [интеграция Gemini](GEMINI_VALIDATION.md). Ниже сохранён исторический отчёт подготовки Windows Desktop.

# Проверка перехода на Windows Desktop

Дата: 2026-11-14. Исходное дерево было чистым, commit a7d55b8. Существующие Layout, Sidebar, страницы/разделы, frontend health-запрос и Python health API сохранены. База данных не менялась; Git commit/push не выполнялись.

## Изменения

- Добавлен Tauri 2 Rust shell, CLI/scripts, конфигурация NSIS, native icon и main capability без разрешений. Нет shell/fs plugins, invoke handlers или автозапуска backend.
- BrowserRouter сохранён для browser; для desktop используется HashRouter. Dev использует прежний proxy, production bundle — прямой http://127.0.0.1:8000 по умолчанию.
- Стандартный origin Windows shell: http://tauri.localhost, useHttpsScheme:false. Это согласовано с локальным HTTP backend и официальным ограничением mixed content для HTTPS-схемы. CORS допускает этот точный origin без wildcard/null/credentials.
- Supabase Auth dependency выполняет сетевой get_user, формирует ID из проверенной сессии и предоставляет request-scoped JWT client для RLS. Добавлен read-only /api/auth/me. AI/service_role ключи не добавлялись.
- Frontend сессия Supabase только в памяти. Реальный host для будущего Auth нужно явно разрешить в Tauri CSP; login UI/OAuth не реализованы.
- Добавлен app/desktop.py: loopback-only entrypoint, без reload. Подготовлена папка binaries и план sidecar; externalBin пока не включён.
- Планы развёртывания заменены локальной desktop-инструкцией, README/архитектура/безопасность/разделение работы обновлены. Корневые hosting-конфиги выведены из использования; предыдущий backend-hosting config сохранён только в archive/hosting/*.disabled.

## Результаты

| Проверка | Результат |
| --- | --- |
| Frontend Vitest | 6 passed, включая выбор API transport |
| TypeScript + Vite build | Успешно; JS 278.80 kB / gzip 89.40 kB |
| Backend pytest | 24 passed |
| Backend Ruff | All checks passed |
| npm audit | 0 vulnerabilities |
| Tauri config | Проверен по bundled CLI JSON Schema; permissions пустые, sidecar не включён |
| Python desktop entrypoint | Запущен локально на 127.0.0.1:8000; --help работает |
| Browser dev smoke, Edge | Health через Vite и прямой CORS; 7 разделов, deep link, 404, мобильное меню, 503/retry; 0 page errors |
| Production bundle smoke, Edge | Настоящий static server без proxy, включённая CSP, прямой health на :8000; 7 hash-маршрутов и reload; 0 page errors |
| Supabase Auth mock HTTP tests | Missing/invalid token → 401; unconfigured/network/429 → 503; ответ только ID; 2 JWT не смешиваются |
| Tauri info | CLI 2.12.4 и WebView2 157 доступны; Rust/Cargo и MSVC/Windows SDK отсутствуют |
| Native build --no-bundle | Не выполнен: cargo metadata сообщает program not found |

## Ограничения

- Native Tauri окно/NSIS installer не собраны и не проверены. Нужно установить Windows prerequisites и выполнить desktop:dev/build на настроенной машине. Cargo.lock ещё не создан: Rust dependency resolution не выполнен.
- Production-bundle smoke имитирует только desktop marker в браузере, не native IPC/WebView2 origin. Проверка настоящего http://tauri.localhost, local-network access и lifecycle остаётся обязательной после установки toolchain.
- Первичная проверка bundle через перехват HTML в Playwright упёрлась в browser loopback address-space restriction; итоговая проверка выполнена через настоящий локальный static server без перехвата. Защита браузера не отключалась.
- Реальные Supabase credentials отсутствуют; база, RLS, Auth с настоящим JWT и storage не проверены/не изменены. HTTP-тесты используют только MockTransport.
- Pytest выдаёт одно StarletteDeprecationWarning о тестовом httpx transport. Тесты проходят; переход на httpx2 проверить при обновлении test dependencies.
- Текущий installer-план содержит только shell/UI. Python sidecar, per-run process token, безопасное хранение refresh token/AI key, login UI и бизнес-функции — следующий этап.

После тестов временный static server остановлен, Vite возвращён на http://127.0.0.1:5173. Python desktop API оставлен на http://127.0.0.1:8000. Оба процесса локальные, Swagger в desktop mode выключен.

## Официальные источники

- [Windows prerequisites](https://v2.tauri.app/start/prerequisites/)
- [Tauri Vite integration](https://v2.tauri.app/start/frontend/vite/)
- [useHttpsScheme и mixed content](https://v2.tauri.app/reference/config/#usehttpsscheme)
- [Capabilities](https://v2.tauri.app/security/capabilities/)
- [Sidecar](https://v2.tauri.app/develop/sidecar/)
- [Supabase Python get_user](https://supabase.com/docs/reference/python/auth-getuser)
