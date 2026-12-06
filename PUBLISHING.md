# Публикация Node-RED

Репозиторий: https://github.com/darkssside/node-red-meteotrust

Описание: `Node-RED nodes for the MeteoTrust weather API: current weather, forecasts and smart-building data, with configurable credentials and example flows.`

Темы: `node-red`, `meteotrust`, `weather`, `forecast`, `mqtt`.

1. Пройдите CI на точном коммите выпуска: npm ci, npm test, npm pack --dry-run. Проверьте список файлов в архиве.
2. Имя пакета — `@meteotrust/node-red`. Для него необходим доступ к организации/scope `meteotrust` в npm. GitHub-аккаунт не даёт этих прав автоматически. Если scope другой, обновите package.json, package-lock.json и названия в инструкциях/примерах до первого выпуска.
3. Войдите в npm через `npm login`. Не добавляйте токены в исходники и публичные workflows. Для автоматических релизов настройте npm Trusted Publishing отдельно на конкретный репозиторий и workflow.
4. Выполните `npm publish --access public`; пройдите запрошенную npm проверку входа. Убедитесь через `npm view @meteotrust/node-red version`, что версия опубликована.
5. Создайте GitHub Release `v0.1.0`, приложите архив из `npm pack` и описание проверок.
6. На https://flows.nodered.org/add/node отправьте точное имя опубликованного npm-пакета. GitHub-ссылка или npm keyword не добавляют пакет в каталог автоматически.
7. После появления записи проверьте поиск через Manage Palette → Install. Обновите на сайте MeteoTrust статус и ссылку на каталог.

Для следующей версии обновите версию и CHANGELOG, снова пройдите тесты, опубликуйте npm и обновите запись Flow Library через Request refresh. Версию, уже опубликованную в npm, нельзя переиспользовать.

Описание для каталога:

> MeteoTrust nodes provide current weather, hourly/daily forecasts and smart-building weather data. A combined weather node shares one request for current conditions and forecasts. Includes a credentials config node, request coalescing, caching, rate-limit handling and example flows. Requires a user-provided MeteoTrust API key and an active API subscription. MQTT transport uses Node-RED's built-in MQTT nodes.

Требования: https://nodered.org/docs/creating-nodes/packaging .
