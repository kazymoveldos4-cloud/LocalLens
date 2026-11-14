# План упаковки Python backend как Tauri sidecar

Это план следующего этапа, не реализованный автозапуск. Пока FastAPI запускается вручную из Python 3.12 environment. Подготовлены app/desktop.py (entrypoint без reload), отдельная папка binaries и минимальный Rust shell без shell permissions.

## Сборка и запуск

1. На Windows x64 зафиксировать Python 3.12 + backend/uv.lock, собрать app.desktop с PyInstaller/Nuitka в отдельном build environment. Проверить сборщик и его лицензии; в runtime dependencies он пока не добавлен.
2. Имя артефакта: frontend/src-tauri/binaries/locallens-api-x86_64-pc-windows-msvc.exe. Не коммитить .exe, .env или ключи. Использовать отдельную packaging config с bundle.externalBin: ["binaries/locallens-api"] только после появления и тестирования файла.
3. Реализовать lifecycle в Rust: проверить/выбрать loopback port, запустить только известный sidecar без произвольного executable/args из frontend, дождаться health с timeout, показывать понятную ошибку запуска. Для переноса адреса/nonce в UI использовать узкий native command с явным разрешением, а не общие shell/fs plugins.
4. Передавать случайный одноразовый process token через унаследованный pipe/окружение; проверять его для локальных запросов дополнительно к Supabase JWT. Не путать process token с user identity. Текущий сервер этого механизма пока не имеет; до чувствительных локальных endpoints он обязателен.
5. При закрытии окна завершать только собственный дочерний процесс, освобождать порт. Не искать/kill все python.exe и не подключаться к произвольному процессу на занятом порту. Учесть crash, timeout, повторный запуск, несколько экземпляров и orphan processes.
6. Отказаться от зависимости на current working directory и исходную .env. User-specific настройки хранить вне installation folder; миграцию настроек проектировать отдельно. APP_ENV=desktop выключает docs, host всегда 127.0.0.1, reload запрещён.

## Секреты и доступ

Любой секрет в desktop executable/sidecar/installer извлекаем. Supabase publishable key публичен, service_role/DB password и общий AI key в приложение не поставляются. Для AI — BYOK с Windows Credential Manager либо отдельный авторизованный gateway; решение ещё не выбрано. Даже зашифрованный файл с ключом расшифрования в binary не решает эту задачу.

Supabase JWT проверяется сервером. RLS должна оставаться включённой, request client несёт JWT пользователя. Проверить owner policies двумя пользователями, anonymous и expired token. Реальные миграции и policies — только после подтверждения.

CORS/CSP дополняют защиту, не заменяют авторизацию: произвольный локальный процесс может вызывать localhost API вне браузера. По умолчанию не разрешать удалённые origins или внешние bind-address. Не логировать JWT, process token, пользовательские промпты и координаты.

## Release acceptance

Чистая Windows VM без Python/Node/Rust → installer → окно → backend health → login → разделы → закрытие завершает backend. Проверить ошибки занятых портов, invalid JWT, недоступного Supabase, crash sidecar, uninstall/update и отсутствие приватных данных в bundle. Текущая shell-only сборка этот критерий ещё не выполняет.

[Официальная документация external binaries](https://v2.tauri.app/develop/sidecar/).
