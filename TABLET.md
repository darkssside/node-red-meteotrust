# Управление планшетом MeteoTrust

Версия плагина 0.2.0. Подходит для Android-приложения MeteoTrust 1.2.1 и новее. Обновление APK для этих команд не требуется. Погодный экран получает интерфейс и погоду с MeteoTrust самостоятельно; плагины отправляют локальные команды. Ключ погодного API и подписка на API для команд не нужны; условия доступа к самому экрану сохраняются.

## Сначала на планшете

1. Откройте настройки погодного экрана → **Подключения планшета**.
2. Выберите **MQTT: подключение и сообщения** или **Управление Loxone / HTTP** и включите управление/приём команд.
3. Для открытия приложений и включения экрана разрешите показ поверх других приложений. Для выключения экрана разрешите MeteoTrust блокировать устройство (администратор устройства). Исключите приложение из ограничений батареи, если Android останавливает сервис.
4. Установите и настройте приложение Loxone. PIN-код или пароль экрана команды не обходят.

## Выберите подключение

| | HTTP | MQTT |
|---|---|---|
| Адрес в плагине | Локальный IPv4 **планшета**, например `192.168.1.50` | Адрес **брокера**; IP планшета не нужен |
| Порт | `8765` по умолчанию | `1883` без TLS; обычно `8883` с TLS |
| Доступ | Ключ HTTP из APK, 64 шестнадцатеричных символа | Учётные данные брокера |
| Идентификация планшета | IP + порт | Базовый топик, например `meteotrust/tablet/hall` |
| Несколько контроллеров | APK разрешает один IP отправителя | HA и Node-RED могут работать одновременно |

В поле APK «IP Минисервера» для HTTP укажите **IP сервера Home Assistant или Node-RED**, с которого фактически приходят запросы, а не IP самого планшета. При контейнерах/NAT это может быть адрес хоста. Настройте резервирование IP в DHCP. Для одновременного доступа разных серверов выберите MQTT. Не публикуйте порт HTTP в интернете.

MQTT: у планшетов должны различаться базовые топики и client ID в APK. Брокер должен разрешать плагину публиковать `BASE/command` и читать `BASE/state`, `BASE/availability`, а Node-RED также `BASE/result`. Используйте доверенный TLS-сертификат; отключения проверки сертификата в плагине нет.

## Команды и состояние

| Действие | MQTT-сообщение | HTTP (POST, пустое тело) |
|---|---|---|
| Открыть MeteoTrust | `meteotrust` | `/api/v1/apps/meteotrust` |
| Открыть Loxone | `loxone` | `/api/v1/apps/loxone` |
| Включить экран | `screen_on` | `/api/v1/screen/on` |
| Выключить экран | `screen_off` | `/api/v1/screen/off` |

HTTP-ключ передаётся в заголовке `X-MeteoTrust-Key`. Состояние — `GET /api/v1/status`. Плагины формируют запросы сами.

Для спящего планшета сначала включите экран, дождитесь `screen_on=true` и `keyguard_locked=false`, затем открывайте нужное приложение. Не связывайте узлы/действия открытия с выключением экрана. Если требуется PIN, разблокируйте планшет вручную.

Состояние обновляется примерно раз в 30 секунд. После MQTT-подключения кнопки ждут **новое** сообщение состояния: сохранённые брокером старые значения не подтверждают доступность. При отсутствии свежего состояния 90 секунд или отключении связи команды отклоняются. Команды плагинов используют QoS 0, retain=false, без очереди и повторов после reconnect. Это сознательный выбор: при разрыве сети команда может не дойти; проверьте состояние перед ручным повтором. Старый пример с обычным MQTT Out остаётся отдельным вариантом с QoS 1.

HTTP `accepted` подтверждает передачу команды Android, а MQTT `sent` — только отправку сообщения. Это **не подтверждение**, что Loxone оказался на экране. APK сообщает `screen_on`, `keyguard_locked`, `meteotrust_visible`, разрешения, `last_command` и `last_result`. Отдельного достоверного признака «Loxone сейчас на экране» нет. MQTT `result` не содержит идентификатора запроса, поэтому не связывается с конкретным нажатием при нескольких контроллерах.

## Ошибки

| Код / состояние | Что проверить |
|---|---|
| Нет связи / unavailable | Сервис включён, планшет доступен в сети; для MQTT дождитесь до 30 секунд нового состояния; проверьте топик и ACL |
| `ip_denied` / HTTP 403 | Разрешённый IP отправителя в APK |
| HTTP 401 / `unauthorized` | Ключ HTTP из APK, а не погодный API-ключ |
| `overlay_required` | Разрешение показа поверх приложений |
| `admin_required` | Разрешение блокировки экрана |
| `screen_off` | Сначала включите экран |
| `unlock_required` | Разблокируйте PIN/паролем вручную |
| `loxone_missing` | Установите Loxone на планшет |
| `rate_limited` | Снизьте частоту; не создавайте цикл обратной связи из состояния в команду |

Проверки выполняются на тестовом HTTP-сервере, изолированном MQTT-брокере и в средах HA/Node-RED. Физический планшет этим выпуском не проверялся; ограничения производителя Android могут влиять на фоновый запуск и пробуждение.

## Node-RED: готовые узлы

Обновление в каталоге пользователя Node-RED:

```sh
npm install @meteotrust/node-red@0.2.0
```

Перезапустите Node-RED. В палитре **MeteoTrust** появятся:

| Тип | Название |
|---|---|
| `meteotrust-open-meteotrust` | Открыть MeteoTrust |
| `meteotrust-open-loxone` | Открыть Loxone |
| `meteotrust-screen-on` | Включить экран |
| `meteotrust-screen-off` | Выключить экран |
| `meteotrust-tablet-state` | Состояние планшета |

1. Добавьте узел команды и в поле **Планшет** создайте подключение **meteotrust-tablet**.
2. Выберите MQTT или HTTP. В режиме HTTP поля **IP планшета**, **Порт HTTP**, **Ключ HTTP** находятся здесь. В MQTT заполните сервер, порт, TLS при необходимости, логин/пароль и базовый топик из APK.
3. Используйте одно подключение во всех узлах этого планшета. У другого планшета создайте отдельное. MQTT-соединения имеют уникальные client ID; пароли и ключ сохраняются в credentials Node-RED.
4. Подайте любое сообщение из Inject/автоматизации. Узел всегда выполняет указанное в его названии действие; `msg.payload`, `msg.topic`, URL или retain входящего сообщения не меняют команду и адрес.
5. Подключите Debug к выходу и Catch для ошибок. Готовая схема: **Import → Examples → @meteotrust/node-red → 04 Tablet control nodes**. Inject в примере не срабатывают автоматически при Deploy.

Ответ узла: `msg.payload={command:"screen_on",status:"sent",confirmed:false}` для MQTT или `status:"accepted"` для HTTP. `msg.meteotrust` содержит `event:"command"`, транспорт и ID подключения. Остальные поля входящего сообщения сохраняются.

Узел состояния без входного сообщения выдаёт `msg.topic="state"`, `msg.payload.screen_on`, `msg.payload.keyguard_locked`, `msg.payload.meteotrust_visible` и разрешения. Через MQTT также выдаёт `msg.topic="result"` с общим результатом планшета, `msg.meteotrust.correlated=false`. Входное сообщение запрашивает `status`: ответ на команду и последующее событие состояния — разные сообщения. При HTTP состояние дополнительно опрашивается раз в 30 секунд. Потеря связи видна в статусах узлов; устаревшее состояние не делает планшет доступным.

Для сценария пробуждения используйте ожидание **состояния**, а не только выхода команды: после `screen_on` дождитесь `state` с `screen_on=true` и `keyguard_locked=false`, затем один раз подайте сообщение на узел открытия. Не подключайте непрерывный поток `state` напрямую к узлу команды.

## English quick setup

Use APK 1.2.1+, enable tablet control in weather settings → Tablet connections, grant overlay and device-admin screen-lock permissions. A weather API key is not used for control.

HTTP: configure the tablet private IPv4, port 8765 and the 64-hex control key. In the APK allow the **controller server IP**. The APK allows only one HTTP sender; choose MQTT for multiple controllers.

MQTT: use the same broker/base topic as the APK. HA reuses its standard MQTT integration; Node-RED's tablet config contains broker/TLS/credentials. Commands are non-retained QoS 0, never queued/replayed. Allow up to 30 seconds for live state after reconnect; retained state is ignored for liveness; state expires after 90 seconds.

Wake first, wait for `screen_on=true` and `keyguard_locked=false`, then launch the app. PIN/password is not bypassed. Accepted/sent does not prove the target app is foreground. Only screen, lock and MeteoTrust visibility are reported. MQTT result messages are shared, not request-correlated. Physical Android hardware was not tested in this release.
