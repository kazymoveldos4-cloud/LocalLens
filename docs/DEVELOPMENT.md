# Совместная разработка двух человек

## Разработчик 1: React и Windows shell

Зона: frontend/src/features, UI-компоненты, карта, Tauri config/capabilities и frontend-интеграция. Сохранять отдельные папки разделов. Rust здесь только для native lifecycle/IPC; бизнес-логика остаётся на Python.

Следующие задачи:
1. Установить Windows toolchain и проверить desktop:dev с существующим UI и health.
2. Проверить реализованный login UI Supabase существующим аккаунтом: in-memory session, конкретный CSP host и Bearer к Python; OAuth/deep links согласовать отдельно.
3. Explore: карта, реальные публичные места и атрибуция; Hidden Gems/Culture.
4. Совместно с разработчиком 2 — sidecar handshake, готовность/ошибки и завершение дочернего процесса. Не добавлять общие shell permissions.

## Разработчик 2: Python/FastAPI и Supabase

Зона: backend, API contracts, права, будущие данные/AI. Зависимости фиксируются uv.lock, Python 3.12. Миграции/изменения настоящей базы — только после подтверждения владельца.

Следующие задачи:
1. Подключить credentials в локальном .env и проверить реальный read-only Auth flow; dependency require_session уже подготовлена.
2. Предложить модель публичных мест и приватного сохранения, RLS/owner policies и тесты двух пользователей. Сначала согласовать, потом менять базу.
3. Расширить проверенный каталог и оценить качество Gemini/изображений на своих примерах. Guide/WildLens/recommendations/route explanation уже реализованы; route пока по прямой, не по дорогам.
4. Подготовить сборку sidecar по SIDECAR.md: Python binary, loopback-only, per-run token, portable config и health protocol.

## Общие правила

Ветки feat/frontend-*, feat/backend-*, feat/desktop-*. Контракты и изменения lib/api.ts, Layout, auth, CSP/CORS согласовывать вдвоём. Каждый раздел имеет свой каталог во frontend и backend, общая логика — в components/core/integrations.

Перед merge: npm tests/build, pytest, ruff; для native изменений — cargo check и desktop smoke на настроенной Windows. Cargo.lock создать/зафиксировать при первом успешном native resolve; package-lock.json и uv.lock уже под Git. После изменения Python dependencies обновить uv.lock и экспорт requirements.txt.

Никаких .env, JWT, AI keys, DB dumps, пользовательских файлов и sidecar binaries в PR. Не логировать приватные запросы. Никаких push/публикаций без разрешения владельца. Не удалять функции ради перехода архитектуры.

## Что пока отсутствует

Нет карты, сохранений, глобального поиска мест, дорожной маршрутизации и автономной упаковки backend. Login, Gemini и inline-анализ изображений реализованы; starter catalog содержит два подтверждённых объекта. Настоящие RLS/storage policies не проверены. Эти функции не имитируются стартовыми страницами.
