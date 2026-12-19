![Tigo Solar Dashboard: color-coded rooftop modules, live power and temperature, and a panel comparison chart](https://raw.githubusercontent.com/EvgenyKrinets/tigo-solar-dashboard/main/docs/images/tigo-solar-dashboard-banner.webp)

<h1 align="center">Tigo Solar Dashboard for Home Assistant</h1>

<p align="center">
  <strong>Interactive module-level solar monitoring for Tigo optimizers — on your own roof map.</strong><br>
  Live panel metrics, multi-panel comparison, historical charts and visual array editing, all inside Home Assistant.
</p>

<p align="center">
  <a href="https://github.com/EvgenyKrinets/tigo-solar-dashboard/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/EvgenyKrinets/tigo-solar-dashboard"></a>
  <a href="https://github.com/EvgenyKrinets/tigo-solar-dashboard/issues"><img alt="GitHub issues" src="https://img.shields.io/github/issues/EvgenyKrinets/tigo-solar-dashboard"></a>
  <img alt="Home Assistant integration" src="https://img.shields.io/badge/Home%20Assistant-custom%20integration-41BDF5">
  <img alt="Languages" src="https://img.shields.io/badge/UI-Russian%20%7C%20English%20%7C%20Hebrew-blue">
</p>

> [!IMPORTANT]
> **This integration visualizes existing Tigo optimizer entities; it does not communicate directly with optimizers or a Tigo gateway.** Add an integration or data source that provides Tigo entities to Home Assistant first.

## What you can do

| Feature | Description |
| --- | --- |
| **Automatic discovery** | Organize existing Tigo entities by panel ID and string, with manual mapping when needed |
| **Photo-based roof layout** | Upload a photo of your installation; drag, resize and rotate individual panel markers |
| **Group editing** | Select panels by dragging a rectangle, highlight the selection, adjust spacing and move the group |
| **Live monitoring** | Show power, temperature, input/output voltage, input/output current, energy and RSSI |
| **Interactive panel statistics** | Compare minimum, maximum and average readings for selected strings/panels |
| **Historical trends** | Display several metrics and several panels on the same chart, with period and date-range selection |
| **Export** | Export original archived readings as CSV or the rendered chart as PNG |
| **Color visualization** | Apply a configurable metric-based gradient with offline/no-data indication |
| **Home Assistant dashboard** | Open the dedicated Tigo Solar page or add widgets to Lovelace dashboards |
| **Languages** | Russian, English and Hebrew (RTL) |

## Roof history · v2.24.0

**English** — Expand **Roof history** under the map. Choose a day, the 7 or 30 days ending on the selected date, or a custom range up to 366 days. Hover or drag to inspect all panels. Click to pin or unpin, lift your finger to pin, use ±1 min or the arrow keys for precision and ▶ to play. LIVE or closing the timeline restores current values. The curve estimates total available power. The map, totals and panel readings use the last archived value through the selected minute (up to 15 minutes old), or the last same-day energy reading. A dash means no usable reading. Dates follow the browser timezone.

**Русский** — Раскройте **Историю крыши** под картой. Выберите день, 7 или 30 дней по указанную дату включительно либо свой период до 366 дней. Ведите мышью или пальцем по графику. Щелчок фиксирует или освобождает курсор. На телефоне отпустите палец для фиксации. Для точного выбора используйте ±1 мин или стрелки клавиатуры, для воспроизведения — ▶. Кнопка LIVE или сворачивание вернёт текущие данные. График показывает приблизительную сумму доступных мощностей. Карта, итоги и параметры панели используют последнее измерение до конца выбранной минуты давностью до 15 минут. Для энергии берётся последнее значение за этот день. Прочерк означает отсутствие данных. Время местное для браузера.

<div dir="rtl" lang="he">

**עברית** — פתחו את **היסטוריית הגג** מתחת למפה. בחרו יום, 7 או 30 ימים המסתיימים בתאריך הנבחר, או טווח מותאם של עד 366 ימים. עברו על הגרף בעכבר או גררו באצבע. לחיצה מקבעת את הזמן ולחיצה נוספת משחררת אותו. בטלפון הרימו את האצבע לקיבוע. לדילוג בדקה השתמשו בכפתורים או במקשי החצים. לחצו על ▶ לניגון ועל LIVE או סגרו את הגרף לחזרה לזמן אמת. הגרף מציג אומדן של סכום ההספקים הזמינים. המפה, הסיכומים ופרטי הפאנל מציגים את הקריאה האחרונה עד סוף הדקה שנבחרה, עד 15 דקות אחורה. באנרגיה מוצגת הקריאה האחרונה מאותו יום. מקף מציין שאין נתונים. השעות לפי אזור הזמן של הדפדפן.

</div>

## Requirements

- Home Assistant **2026.1 or newer**, as declared by HACS metadata. CI tests HA Core 2026.1.3 and 2026.12.2.
- An existing source of Tigo optimizer sensors in Home Assistant.
- HACS for simple installation and future updates (recommended).

### Supported entity naming

Automatic discovery supports panel/string naming similar to:

```text
sensor.tigotaptap_a01_power
sensor.tigotaptap_a01_temperature
sensor.tigotaptap_a01_voltage_in
sensor.tigotaptap_a01_voltage_out
sensor.tigotaptap_a01_current_in
sensor.tigotaptap_a01_current_out
sensor.tigotaptap_a01_energy
sensor.tigotaptap_a01_rssi
```

In this example, `A` identifies the string and `01` the panel. Panel counts and string counts are not fixed. Other source integrations may need manual entity mapping.

### Panel ordering / Сортировка панелей / מיון פאנלים

**English:** Since v2.23.54, automatic roof layout and panel selectors use natural numeric order within each string (A1, A2, … A10, A11), including panels added in several discovery sessions. Existing manually positioned roof markers, sensor mappings and history are preserved. The same behavior applies to TapTap and RS485. No re-discovery is required for already mapped panels.

**Русский:** Начиная с v2.23.54 автоматическая схема крыши и списки выбора используют числовой порядок внутри каждого стринга (A1, A2, … A10, A11), даже если панели добавлялись в несколько этапов. Ручные координаты, привязки датчиков и история сохраняются. Работает для TapTap и RS485. Повторное обнаружение уже привязанных панелей не требуется.

**עברית:** החל מגרסה v2.23.54 הפריסה האוטומטית של הגג ורשימות הבחירה ממוינות לפי המספר בכל סטרינג (A1, A2, … A10, A11), גם אם הפאנלים נוספו במספר פעולות איתור. מיקומים ידניים, שיוכי חיישנים והיסטוריה נשמרים. המיון חל על TapTap ועל RS485. אין צורך לאתר מחדש פאנלים שכבר שויכו.

**v2.23.55 — English:** automatic markers avoid already occupied positions, including the footprints of rotated manual markers. Manual positions, saved order and mappings are unchanged. If the roof is too crowded at the current marker size, a warning is shown; reduce marker size or position the remaining panels manually.

**v2.23.55 — Русский:** автоматические маркеры обходят занятые места, учитывая размеры и поворот ручных маркеров. Ручные координаты, сохранённый порядок и привязки не меняются. Если все маркеры не помещаются без наложения, появится предупреждение: уменьшите размер или разместите оставшиеся панели вручную.

<div dir="rtl" lang="he">

**v2.23.55 — עברית:** סמנים אוטומטיים נמנעים ממקומות תפוסים ומתחשבים בגודל ובסיבוב של סמנים ידניים. המיקומים הידניים, הסדר השמור והשיוכים אינם משתנים. אם אין די מקום ללא חפיפה, תוצג אזהרה: הקטינו את הסמנים או מקמו את הפאנלים הנותרים ידנית.

</div>

### Tigo RS485 support / Поддержка Tigo RS485 / תמיכה ב־Tigo RS485

#### English

Install and configure [ha-tigo-rs485](https://github.com/Zwer2k/ha-tigo-rs485) separately. In the dashboard editor, choose **Panel source → Tigo RS485**, click **Find panels**, add detected panels and save. **Auto** detects both sources and prefers legacy mappings on matching panel IDs. Existing mappings are not replaced. RS485 entities must belong to the `tigo_rs485` integration in the HA entity registry. `sensor.panel_a1_current` maps to `current_in`; `sensor.panel_a1_energy_today` maps to `energy` (daily energy resets at midnight). Power is input power. Missing `current_out` is not replaced with zero or an estimate. Existing TapTap setups need no changes.

Since v2.23.55, discovery accepts slugified labels such as `A_12` and `DACH_LINKS_3` without renaming existing IDs. String names are inferred from the numeric suffix; labels without one use Other. RSSI with no declared unit is a raw diagnostic value (CSV unit is blank); enable the sensor in HA if needed. Raw and dBm values are not combined in summary statistics. RS485 can report zero power when messages stop: a zero without confirming temperature/RSSI telemetry is shown as connection unconfirmed, not as a proven fault. Numeric energy and power readings are retained unchanged.

#### Русский

Установите и настройте [ha-tigo-rs485](https://github.com/Zwer2k/ha-tigo-rs485) отдельно. В редакторе выберите **Источник панелей → Tigo RS485**, нажмите **Найти панели**, добавьте найденные панели и сохраните. **Авто** находит оба источника, при совпадении ID предпочитая прежний источник. Существующие привязки не заменяются. Датчики RS485 должны принадлежать интеграции `tigo_rs485` в реестре HA. `sensor.panel_a1_current` соответствует `current_in`, `sensor.panel_a1_energy_today` — `energy` (дневная энергия, сброс в полночь). Мощность — входная. Отсутствующий `current_out` не заменяется нулём или расчётом. Настройки TapTap менять не нужно.

С v2.23.55 обнаружение поддерживает преобразованные имена вроде `A_12` и `DACH_LINKS_3`, не переименовывая существующие ID. Стринг определяется по имени перед числовым суффиксом; имена без него относятся к Other. RSSI без указанной единицы — исходное диагностическое значение (единица в CSV пустая); при необходимости включите датчик в HA. Исходные значения и dBm не объединяются в статистике. RS485 может сообщать 0 W при прекращении сообщений: нулевая мощность без подтверждающих данных температуры/RSSI означает неподтверждённую связь, а не доказанный обрыв. Числовые данные мощности и энергии сохраняются без изменений.

<div dir="rtl" lang="he">

#### עברית

יש להתקין ולהגדיר את [ha-tigo-rs485](https://github.com/Zwer2k/ha-tigo-rs485) בנפרד. בעורך יש לבחור **מקור פאנלים → Tigo RS485**, ללחוץ על **איתור פאנלים**, להוסיף את הפאנלים ולשמור. מצב **אוטומטי** מאתר את שני המקורות ומעדיף את המקור הישן במקרה של מזהים זהים. שיוכים קיימים אינם מוחלפים. ישויות RS485 חייבות להשתייך לאינטגרציה `tigo_rs485` במרשם הישויות. החיישן `sensor.panel_a1_current` משויך ל־`current_in`, והחיישן `sensor.panel_a1_energy_today` ל־`energy` (אנרגיה יומית שמתאפסת בחצות). ההספק הוא הספק כניסה. ערך חסר של `current_out` לא יוחלף באפס או בחישוב. אין צורך לשנות הגדרות TapTap.

החל מ־v2.23.55 האיתור תומך במזהים כגון `A_12` ו־`DACH_LINKS_3`, ללא שינוי מזהים קיימים. שם הסטרינג נגזר מהשם שלפני הסיומת המספרית; שמות ללא סיומת כזו משויכים ל־Other. RSSI ללא יחידה מוגדרת הוא ערך אבחון גולמי (עמודת היחידה ב־CSV ריקה); במידת הצורך הפעילו את החיישן ב־HA. ערכים גולמיים וערכי dBm אינם מאוחדים בסטטיסטיקה. RS485 עשוי לדווח על 0 W כשההודעות מפסיקות: אפס ללא מדידות טמפרטורה/RSSI מאמתות מציין חיבור שלא אומת, ולא בהכרח ניתוק. ערכי ההספק והאנרגיה המספריים נשמרים ללא שינוי.

</div>

## Installation with HACS

Until this project is accepted into HACS's default catalog, add it as a custom integration repository:

1. Open **HACS** in Home Assistant.
2. Open the HACS custom repositories menu.
3. Enter `https://github.com/EvgenyKrinets/tigo-solar-dashboard` and choose **Integration**.
4. Install **Tigo Solar Dashboard** and restart Home Assistant.
5. Open **Settings → Devices & services → Add integration**, then search for **Tigo Solar Dashboard**.
6. Open **Tigo Solar** from Home Assistant's sidebar.

If HACS later accepts the project into its default catalog, the custom-repository step will no longer be needed for new users.

## Getting started

1. Ensure your Tigo sensor entities already update in Home Assistant.
2. Open Tigo Solar and discover available panels.
3. Enter **Edit** mode and upload a roof photo if desired.
4. Drag panels into the correct locations. Configure marker size, rotation, displayed metrics and coloring.
5. For group changes, select **Custom group**, drag a selection rectangle on the roof, then adjust or move the group.
6. Choose **Save** to commit changes or **Cancel** to discard unsaved edits.

### History and comparison

Select a panel, then choose one or more metrics in **Trend**. Use **Compare panels** to add other modules. To view dates older than 14 days, pick **Custom** and enter the dates, or use **Lifetime**. The archive status shows the earliest available reading for the selected sensors, in your browser's local time. The Home Assistant history dialog opened from a sensor tile still uses Recorder.

Use **Export → CSV** for the original readings in that range. The CSV lists timestamps in UTC and groups readings by panel and metric, using stable metric keys such as `power` and `voltage_in`. Large trend charts average readings into time buckets before sending them to the browser. **Export → PNG** saves the displayed graph.

### Where history is stored

The dashboard stores numeric readings from saved panel mappings in `<config>/.storage/tigo_solar_dashboard_history.sqlite3`. It preserves the timestamps and values supplied by Home Assistant. There is no age-based purge. The file is separate from the integration files HACS replaces and remains in place through integration reloads and Home Assistant restarts. Include it in Home Assistant configuration backups. Disk usage grows with the number of sensors and how often their states change.

On first setup after updating, the dashboard copies the mapped sensors' retained raw states from Recorder in batches. It also catches up on subsequent starts and after adding sensor mappings. The dashboard records new states while Recorder history is being copied. Repeating the import does not duplicate entries. Historical data already purged from Recorder is unavailable through this migration. Tigo EI cloud data is separate and requires access through Tigo.

## Dashboard and integration configuration

The integration stores panel mappings, roof positions and presentation settings through Home Assistant. Configuration includes per-panel and per-string overrides, rotation, marker values, gradient colors, mobile behavior and localized labels.

The integration creates a Tigo Solar sidebar panel and can create a Lovelace dashboard and reusable widget cards. Some features require administrator access.

## Updates

Releases are published on the [GitHub Releases page](https://github.com/EvgenyKrinets/tigo-solar-dashboard/releases). See the [changelog](CHANGELOG.md) for version details.

1. In HACS, open **Tigo Solar Dashboard** and install the latest release.
2. Restart Home Assistant and reload the Tigo Solar page.
3. Select a panel. After the Recorder import finishes, check the archive start date in **Trend** and verify a few known readings using **Custom** or **Lifetime**. Use **Export → CSV** to check the original readings.

The version in the Tigo Solar header and in-app **Help** must match HACS. The full Dashboard card uses the same header; compact widgets show their version in the card editor. Open the Tigo Solar sidebar as an administrator to refresh the managed Lovelace JavaScript resource, then reload other dashboards. If the frontend remains stale, restart the Home Assistant mobile application or reload the browser. Report persistent problems in [Issues](https://github.com/EvgenyKrinets/tigo-solar-dashboard/issues).

**Русский:** После обновления и перезапуска откройте Tigo Solar от имени администратора, затем обновите другие Dashboard. Версии в HACS, заголовке и «Справке» должны совпадать. Версия компактного виджета указана в его редакторе. Справка описывает источники, RS485 и архив.

<div dir="rtl" lang="he">

**עברית:** לאחר עדכון והפעלה מחדש, פתחו את Tigo Solar כמנהל ורעננו את לוחות הבקרה האחרים. הגרסה ב־HACS, בכותרת ובעזרה חייבת להתאים. הגרסה מוצגת גם בעורך הכרטיס הקומפקטי. העזרה כוללת הסבר על מקורות הנתונים, RS485 והארכיון.

</div>

## Limitations and notes

- This is an **independent community project**, not an official Tigo Energy or Home Assistant integration.
- Discovery and available metrics depend on the installed Tigo entity source. Recorder history can only be migrated for sensors that it recorded and that are mapped in the dashboard.
- Roof layouts are visual representations, not electrical wiring diagrams.

## Support and development

- [Report a bug or request a feature](https://github.com/EvgenyKrinets/tigo-solar-dashboard/issues)
- [Download a release](https://github.com/EvgenyKrinets/tigo-solar-dashboard/releases)
- [Source code](https://github.com/EvgenyKrinets/tigo-solar-dashboard)

Maintainers must follow the [release checklist](docs/release-checklist.md), including reviewing all three UI languages and Help before bumping a version.

Contributions and reproducible issue reports are welcome. Please include your Home Assistant version, dashboard release version, relevant logs and clear steps to reproduce a problem. Do not post credentials or private gateway data.

---

Made for clear, practical module-level solar monitoring in Home Assistant.
