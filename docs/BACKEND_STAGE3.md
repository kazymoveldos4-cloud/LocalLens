# Stage 3 — аккаунт, избранное, маршруты

Stage 2 проверен через Vite: 50 мест, 3 категории, 11 Hidden Gems. Ветка feature/stage3-accounts-trips. Предыдущие изменения сохранены. Push/merge, реальные регистрации, письма и применение миграции не выполнялись.

## Реализовано

Supabase email/password: регистрация, подтверждение OTP, вход, выход, восстановление через OTP, восстановление SDK-сессии. Профиль показывает проверенный email, имя profiles/подтверждённого Auth metadata и счётчики собственных мест/поездок. GET профиля ничего не записывает.

UUID-избранное хранится в Supabase. Общий кэш синхронизирует Explore, Hidden Gems, Saved и очищается при смене аккаунта. Поздние ответы другого пользователя игнорируются. Маршруты поддерживают название, страну/город, даты, дни, добавление/перестановку/удаление остановок, создание, редактирование и открытие. Версия защищает от потери параллельных изменений. Старые локальные сохранения и Python planner доступны отдельно через Device-компоненты; автоматического переноса нет, строковые ID не смешиваются с UUID.

JWT проверяется через Supabase get_user, тот же JWT используется для RLS. Owner-фильтры и проверки вложенных владельцев обязательны. Service role не используется. Новые UI-тексты — kk.json. Home, Sidebar, CSS, карты, исходная миграция и импорт Stage 2, Gemini/WildLens не изменены относительно снимка начала Stage 3.

## Файлы

Backend: app/core/auth.py, database.py; app/main.py; app/api/data.py; app/models/saved.py, trips.py; app/modules/saved/repository.py, route_planner/repository.py; migrations/202611230001_stage3.sql; tests/test_data.py, tests/sql/accounts.cjs, tests/sql/package.json.

Frontend: src/lib/auth.ts, auth.test.ts, account.ts, cloud.ts, supabase.ts; features/auth/AuthPage.tsx, profile/ProfilePage.tsx; saved/SavedPage.tsx, DeviceSavedPage.tsx; route-planner/RoutePlannerPage.tsx, DeviceRoutePlanner.tsx; shared/features/AccountRequired.tsx, CloudSaveButton.tsx, FeatureUI.tsx, DiscoveryBrowser.tsx; shared/components/AiControls.tsx (только пояснение сессии); app/App.tsx, Layout.tsx; locales/kk.json; src-tauri/tauri.conf.json (точный Auth origin).

Документация: README.md, SECURITY.md, GEMINI.md, этот отчёт. Скриншоты: previews/stage3-production-*.png. frontend/.env локальный, игнорируется Git, содержит только публичные настройки. В .tools находятся локальные mock-сценарии.

## API

Существующие GET/POST /api/saved и GET/POST /api/trips сохранены. Добавлены GET /api/profile; DELETE /api/saved/places/{place_id} (идемпотентный 204); GET/PUT/DELETE /api/trips/{trip_id}. PUT принимает expected_version. Нет/неверный/просроченный JWT — 401, запрет изменения — 403, скрытая/отсутствующая поездка — 404, конфликт — 409, валидация — 422. Приватные ответы no-store.

## Ручная настройка

1. Проверить проект и резервную копию. Применить backend/migrations/202611230001_stage3.sql через Supabase SQL Editor поверх Stage 1. Приложение этого не делает. Миграция добавляет поля назначения/дат/version в trips, обновляет create_trip/trip_document и добавляет update_trip. Новых таблиц и изменений RLS нет. Функции SECURITY INVOKER, anon не допускается. Без миграции новые поля и редактирование недоступны.
2. Supabase Auth: включить Email provider и Confirm email, пароль минимум 8 символов. Проверить лимиты отправки и разрешённых получателей SMTP; платный SMTP не подключался.
3. Шаблоны Confirm signup и Reset Password должны содержать числовой код `{{ .Token }}`. UI использует OTP, не обработку токена из ссылки. Site URL для разработки: http://127.0.0.1:5173. OAuth/deep links не нужны.
4. backend/.env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY. frontend/.env: VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY. Секретный ключ не копировать. В текущей копии публичные frontend-параметры подготовлены. При смене проекта обновить точный HTTPS host в Tauri CSP/devCSP без wildcard.
5. SDK сохраняет access/refresh session в localStorage, пароль не хранится. Это не системное зашифрованное хранилище: Credential Manager остаётся задачей релиза.

## Запуск

Из корня, отдельные терминалы:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

```powershell
npm.cmd --prefix frontend run dev
```

Открыть http://127.0.0.1:5173/login. Tauri: npm.cmd --prefix frontend run desktop:dev (нужен Windows Rust toolchain).

## Проверки

- Backend: 147 passed; Ruff passed. Frontend: 42 passed; TypeScript и production build passed.
- Чистая локальная PostgreSQL/PGlite: исходная RLS isolation + metadata/create/edit/reorder/remove, конфликт версии, rollback, запрет чужого чтения/изменения/удаления, anon и каскадное удаление — PASS.
- Headless Edge, настоящий Supabase JS SDK с mock Auth/private API: signup/OTP, login/logout, reload session, recovery/password, favorites sync, trip create/update/reopen, profile, смена аккаунта, expired 401 — PASS. Пароль не найден в localStorage.
- Тот же сценарий на production bundle с HashRouter и Tauri CSP — PASS; без нарушений CSP/page errors. Ширины 1024/390 без горизонтального переполнения. Это браузерная проверка, не native EXE.

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check app tests
```

```powershell
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
npm.cmd --prefix backend/tests/sql ci
npm.cmd --prefix backend/tests/sql run test:accounts
```

## Ручная приёмка и ограничения

После настройки использовать разрешённые тестовые аккаунты A/B. Зарегистрировать A, подтвердить OTP, сохранить место в Explore, проверить Saved/Hidden Gems и удалить. Создать поездку с датами/двумя днями, переставить и удалить точки, сохранить и открыть после перезапуска. Проверить профиль/выход. Войти как B: данные A не должны появиться, обращения к UUID чужой поездки отвергаются. Проверить recovery OTP/новый пароль и конфликт одновременного редактирования.

Реальный email/signup/recovery и native Tauri не проверялись; миграция в Supabase не применена. Нет realtime между устройствами: обновление при действиях/входе/перезагрузке/явном повторе. Нет редактирования профиля. События остаются локальными. Системное хранилище токенов, sidecar и подпись installer — задачи релиза. Vite предупреждает о размере основного chunk (~669 KB) и MapLibre (~1.08 MB); сборка проходит. Backend выдаёт предупреждение совместимости Starlette/httpx.
