# Проверка интеграции Gemini

Дата: 2026-11-14. Основной провайдер: Gemini Developer API, официальный SDK google-genai 2.34.0. Выбран gemini-3.8-flash по официальному каталогу моделей; модель настраивается GEMINI_MODEL. Исходная незакоммиченная desktop-работа сохранена. База не менялась, Git commit/push не выполнялись.

## Реализовано

- backend/app/integrations/gemini_client.py: асинхронный SDK, явный backend-only ключ, deadline, single attempt, automatic function calling отключён, typed JSON/schema, sanitization ошибок и проверка каталожных IDs.
- POST /api/ai-guide/ask, /api/wildlens/analyze, /api/recommendations, /api/route-planner/plan; GET /api/ai/status и /api/places.
- Подтверждённый Supabase JWT и явное согласие для всех платных запросов; общий user/global limiter с minute/rolling-day/concurrency limits.
- Проверка raw image 5 MiB/16 MP/actual MIME/one frame, декодирование, metadata/EXIF removal, re-encode inline. Приватные файлы не сохраняются, public Storage/Files API не используются.
- Python ranking и fixed-start nearest-neighbor/haversine; независимые результаты при отказе Gemini.
- Три существующих React-раздела подключены к API. Есть вход существующим Supabase email/password аккаунтом; сессии только в памяти. В UI нет Gemini SDK/ключа.
- Малый проверенный каталог двух публичных UNESCO объектов с первичными источниками координат. Нет выдуманных источников/координат из модели.
- CLI app.check_gemini без сети по умолчанию; --live явно расходует один запрос и используется только вручную.

## Проверки

| Проверка | Результат |
| --- | --- |
| Backend pytest | 71 passed, реальные SDK-вызовы запрещены autouse fixture |
| Ruff | All checks passed |
| Frontend Vitest | 10 passed |
| TypeScript/Vite build | Успешно; JS 286.81 kB / gzip 91.53 kB |
| npm audit | 0 vulnerabilities |
| CLI без --live | model gemini-3.8-flash, configured False; network request не выполнялся |
| Живой API | /api/health работает; /api/ai/status configured false; /api/places — 2 подтверждённых объекта; unauthenticated AI POST — 401 |
| Browser UI, Edge | 4 mock-сценария: Guide, рекомендации, Route Planner, WildLens; consent, JWT header, file upload и rendering — успешно |
| Мобильный viewport 390×844 | Нет горизонтального переполнения; скриншоты визуально проверены |
| JavaScript page errors | 0 |
| Вызовы Google в тестах/проверке | 0 |
| Git ignore | backend/.env исключён; ключ пустой, если файл создавался на этом этапе |

Backend coverage: auth, контракты, входная валидация/consent, пустой/некорректный JSON модели, неизвестные/дублированные IDs, поддельные URLs/coordinates/sources, provider/network/quota/timeouts, общий limiter и освобождение concurrent slot, metadata/MIME/animated/pixel/body/chunked limits, математические свойства route, Python fallback.

UI smoke использовал mock-модуль Supabase и mock HTTP responses только в изолированном QA браузере, не в коде продукта. Реальный backend при этом проверялся отдельно без авторизации и без Google. Установленный антивирус пытался вставить два внешних скрипта; browser test заблокировал их, защита ОС не отключалась. Скриншоты в .tools/gemini-guide-desktop.png и .tools/gemini-wildlens-mobile.png — QA fixtures с вымышленным test account, не реальные пользовательские данные.

## Ограничения

- Настоящий GEMINI_API_KEY не предоставлен: нет live-ответа, проверки региональной доступности модели, actual quota/billing или accuracy WildLens. После локального ввода ключа пользователь может выполнить явный app.check_gemini --live.
- WildLens не является глобальным поиском: совпадения только с двумя каталогизированными landmarks, confidence qualitative low/medium, неизвестное/чувствительное изображение → unknown. Не определяется человек, private address или GPS из фото.
- Координаты UNESCO — reference points, не входы/подъезды. Маршрут по прямой не заменяет road directions/ETA/оптимальный TSP.
- Свободные AI-пояснения могут ошибаться: каталог, schema и guards не доказывают истинность каждого предложения. Их нельзя считать проверенными фактами.
- Лимиты в памяти одного backend-процесса, сбрасываются при restart. Для нескольких workers/сервера нужен общий budget/rate limiter; это не финансовый hard cap.
- Настоящие Supabase auth/RLS/storage не проверялись и не изменялись. Login UI требует своих конфигураций и существующего пользователя; Tauri CSP — точного Supabase host.
- Сохраняется одно StarletteDeprecationWarning о test transport httpx; тесты проходят.
- Native Tauri/sidecar ограничения предыдущего этапа сохраняются: нет Rust/MSVC/SDK в этой среде; секреты нельзя включать в installer/sidecar.

[Подключение ключа, команды и API](GEMINI.md). Источники модели и каталога приведены там же.

Дополнительно: frontend/dist bundle проверен — GEMINI_API_KEY и тестового key fixture в нём нет. Финальная вычитка документа безопасности выполнена.
