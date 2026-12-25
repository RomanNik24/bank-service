# Bank Service

[![Проверка банка](https://github.com/RomanNik24/bank-service/actions/workflows/check.yml/badge.svg)](https://github.com/RomanNik24/bank-service/actions/workflows/check.yml)

Банк заданий для занятий по математике и информатике. Преподаватель выбирает экзамен, номер, тему и прототип. Ученик получает постоянную ссылку, решает задачу без регистрации и по желанию открывает ответ или решение.

![Каталог профильной математики](docs/catalog.png)

**Статус** · локальная версия со 117 примерами. Пять направлений, 108 номеров, 116 тем. Классификация тем и прототипов предварительная. Публичный репозиторий содержит исходный код. Облачный стенд ещё не подключён.

## Как устроен проект

- React, TypeScript, Vite, Markdown и KaTeX. Ветка каталога, запрос и страница хранятся в URL.
- FastAPI и psycopg 3. Операции владельца защищены проверкой токена. Версии защищают от потери параллельных изменений.
- PostgreSQL хранит структуру каталога и задачи. Вложения доступны через API по состоянию родительской задачи. Для локальной работы есть отдельная папка. Для стенда предусмотрены Supabase Auth и приватный Storage.
- Импорт создаёт черновики. Привязка файлов и публикация выполняются отдельно в редакторе.

## Быстрый запуск на Windows

Нужны PowerShell 7, PostgreSQL 17 или 18 с psql, initdb, pg_ctl, pg_dump и pg_restore в PATH, uv, Python 3.13.13 и Node 24.15.0. Из корня репозитория выполните

```powershell
uv sync --project backend --locked
npm --prefix frontend ci
./scripts/start.ps1
```

[Открыть каталог](http://127.0.0.1:58201/) · [Редактор](http://127.0.0.1:58201/admin) · [OpenAPI](http://127.0.0.1:58200/docs)

При первом старте скрипт создаёт локальный кластер на 127.0.0.1 с портом 55439 и случайный ключ LOCAL_OWNER в .local/local.env. Это секрет локального редактора. Не отправляйте его в чат и не публикуйте содержимое .local. Повторный запуск сохраняет имеющиеся задачи и дополняет пустые прототипы из стартового набора. Скрипт рассчитан на отдельное окружение без облачных переменных.

Для запуска в отдельных терминалах после установки и подготовки базы

```powershell
./scripts/db.ps1
uv run --project backend python scripts/seed.py
uv run --project backend python -m uvicorn app.main:app --app-dir backend --port 58200 --reload
# Второй терминал
npm --prefix frontend run dev -- --host 127.0.0.1 --port 58201
```

У фонового запуска PID процессов записаны в .local/pids. Для остановки после сверки процессов завершите только серверы проекта. Остановка его отдельного кластера — `pg_ctl -D .local/db stop`.

## Проверки

```powershell
uv run --project backend python -m pytest backend/tests
npm --prefix frontend run test
npm --prefix frontend run build
Push-Location frontend
npx playwright install chromium
Pop-Location
npm --prefix frontend run test:e2e
uv run --project backend python scripts/verify.py
```

Тестам нужен локальный пользователь PostgreSQL с правом создавать временные базы. Браузерные проверки используют порты 58100 и 58101. Последняя команда проверяет p95 на 1000 синтетических публикаций и восстановление дампа с тестовым вложением в новой БД.

## Импорт заданий

Схема записи — Record в backend/app/tasks.py. [Пример пакета](data/example.json) содержит одну запись. Поле prototype указывает на ID прототипа из GET /api/v1/catalog. Используйте JSON в UTF-8. В строках LaTeX удваивайте обратный слеш. Внутреннюю заметку note используйте для основания публикации. Для внешнего источника укажите link с HTTPS и original=false.

```powershell
uv run --project backend python scripts/import.py data/example.json
uv run --project backend python scripts/import.py data/example.json --apply
```

Первая команда проверяет схему, прототипы и формулы, вторая отправляет записи по одной. Повтор того же пакета возвращает прежние ID. При частичном сбое повторите исходный пакет. Изменённая запись имеет другой ключ. Журнал в .local/imports.jsonl содержит хеш, статус и ID. Для внешнего API используются BANK_API без /api/v1 и BANK_TOKEN владельца. Агентам без доверенного окружения поручайте только подготовку JSON. Подтверждение прав на материал и проверка решения остаются за владельцем.

## Документация

[ТЗ и аналоги](TECHNICAL_SPEC.md) · [План](DEVELOPMENT_PLAN.md) · [Прогресс](PROGRESS.md) · [Пробное размещение](docs/staging.md) · [История](CHANGELOG.md)
