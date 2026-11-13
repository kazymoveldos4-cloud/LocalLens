# Архитектура

Browser → React Router → features → lib/api.ts → FastAPI /api → modules → Supabase.

В локальной разработке браузер запрашивает `/api/health` на origin Vite; Vite проксирует запрос на 127.0.0.1:8000. При прямом обращении браузера к backend допускаются только localhost:5173 и 127.0.0.1:5173. В production задаются HTTPS backend URL и точные frontend origins.

## Frontend

`app` отвечает за маршрутизацию, общую навигацию и адаптивный Layout. `components` — общие элементы. Каждый раздел имеет собственную папку в `features`. `lib/api.ts` проверяет HTTP-ответ и JSON-контракт, задаёт таймаут и поддерживает отмену запроса. Никаких AI-секретов в браузере.

Маршруты: `/`, `/explore`, `/hidden-gems`, `/culture`, `/saved`, `/route-planner`, `/ai-guide`, `/wildlens`; неизвестный адрес показывает страницу 404. Все страницы, кроме Home, сейчас явно обозначены как заготовки. Иллюстрация Home декоративная, не является картой или реальными геоданными.

## Backend

`create_app` позволяет изолированно тестировать настройки и приложение. `core/config.py` валидирует environment. `api/health.py` содержит публичный liveness endpoint без зависимости от сети. `integrations/supabase.py` предоставляет фабрику непривилегированного клиента. `modules/*` — пустые пакеты для последующих router/service/schema; они пока не добавляют endpoints.

Новые handlers подключать с `/api` prefix. На входе использовать ограниченные Pydantic-схемы, на выходе response models. Auth, ownership и бизнес-логика принадлежат backend, доступ к таблицам также ограничивается RLS. CORS не является авторизацией.

## Контракт текущего API

`GET /api/health` → HTTP 200:

```json
{"status":"ok","service":"locallens-api","version":"0.1.0","supabase_configured":false}
```

Этот endpoint не проверяет сеть, RLS или доступность Supabase. Для реальной readiness базы впоследствии добавить отдельный защищённый/ограниченный механизм.

## Следующий этап

Не добавлять фиктивные бизнес-API ради видимости готовности. Сначала согласовать модель публичных мест с источниками, затем auth и приватное сохранение, карту, один AI endpoint с серверным лимитом. Миграции хранить в `supabase/migrations` при введении схемы. Tauri добавлять отдельно после проверки web-основы, с минимальными capabilities.
