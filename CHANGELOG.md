# Changelog

## 2.24.0

- **Roof history** — expand the timeline under the roof, hover or drag to see all mapped panels at one minute. Pin a time, step by one minute, play, or return to LIVE. Available on desktop and touch devices in the sidebar and roof/full cards.
- **История крыши** — проведите по графику под картой, чтобы увидеть показания всех панелей за выбранную минуту. Доступны фиксация времени, шаг ±1 мин, воспроизведение и LIVE.
- **היסטוריית הגג** — עברו על הגרף בעכבר או גררו באצבע כדי לצפות בכל הפאנלים בדקה שנבחרה. אפשר לקבע זמן, להתקדם בדקה, להפעיל ניגון ולחזור למצב LIVE.
- The overview estimates available power. A separate bounded archive query returns last readings through each minute, with a 15-minute freshness limit except for same-day energy. Missing values remain blank. Added duty cycle history where mapped. Existing permissions, mappings, archive format and retention are unchanged.
- After upgrading through HACS, restart Home Assistant, open Tigo Solar as administrator and reload your dashboards.
- Documentation review: updated README, Dashboard Help and archive Help in English, Russian and Hebrew. Reviewed RTL, existing banner, widget editor, managed resource refresh and config-flow strings. No new editor settings. Preserved legacy element aliases.

## 2.23.55

- Fix mixed manual/automatic roof layout: reserve manual marker footprints, including rotation, before choosing automatic slots; preserve saved positions and show a warning for layouts too crowded to fit.
- Support registry-validated RS485 slugified labels such as A_12 and DACH_LINKS_3; keep existing IDs and legacy discovery priority.
- Use source-aware RSSI units for readings, trends, statistics and CSV. Keep raw and dBm statistics separate; do not fabricate output current.
- Distinguish unconfirmed zero-power RS485 sensors from confirmed online panels without treating every zero as a connection failure.
- Add targeted regression tests and a CI matrix for HA Core 2026.1.3 and 2026.12.2; upgrade checkout/setup-python actions.
- Documentation review: README and built-in Dashboard Help updated in English, Russian and Hebrew; archive Help clarifies raw RSSI CSV units; widget editor and config-flow translations reviewed and retained. Updated version references and preserved all prior sidebar aliases. Storage schema and archived readings unchanged.

## 2.23.54

- Fix issue #1 follow-up: natural numeric panel ordering in the automatic roof layout and panel selectors, even when saved panels were added in multiple discovery sessions.
- Preserve explicit roof coordinates, stored panel order, entity mappings, history, and legacy TapTap/RS485 compatibility. Existing panels do not require re-discovery.
- Add regression coverage for the reported A4–A9, A1–A3, A10–A12 sequence, multiple strings, manual coordinates, and shuffled RS485 discovery.
- Documentation review: updated README (also rendered by HACS) and dashboard Help in English, Russian and Hebrew; reviewed archive Help, widget editor and config-flow translations, which are unchanged. Updated all active version references and kept the previous sidebar alias.

## 2.23.53

- Aligned the manifest, sidebar custom element, resource cache keys and displayed frontend version. Preserved legacy element names for existing dashboards.
- Added versioned in-app Help in Russian, English and Hebrew, including RS485 mapping, optional Current Out, archive and upgrade guidance. Localized the Lovelace card editor using the Home Assistant language.
- Added release consistency and frontend regression checks, a maintainer release checklist and a publication gate requiring successful validation of the current main commit.
- Documentation review: README, in-app Help, widget translations and changelog updated; existing archive Help and HA config-flow translations reviewed and retained; stored settings and archive schema unchanged.

## 2.23.52

- Fixed the dashboard's displayed frontend version and managed dashboard resource cache key, which still referenced 2.23.50 in release 2.23.51.
- Added a regression test ensuring manifest, panel resource and JavaScript version numbers agree before release.
- RS485 compatibility and existing panel mappings are unchanged.

## 2.23.51

- Added Tigo RS485 discovery and source selection (issue #1), with registry validation and legacy priority on collisions.
- Mapped input current and daily energy; output current remains optional without fabricated readings.
- Updated English, Russian and Hebrew UI and README; added regression tests for discovery.

## 2.23.50

- Added a banner to GitHub and the HACS repository overview illustrating the panel color map, per-panel metrics, and historical comparison.

## 2.23.49

- Tigo Solar Dashboard stores numeric readings from mapped panel sensors in a permanent SQLite archive in Home Assistant's `.storage` directory.
- On upgrade and restart, the archive imports the retained Recorder history, including records older than 14 days if they are still available. Repeating the import does not duplicate samples. The chart shows the earliest available reading for the selected sensors.
- Day, Week, Month, Year, Lifetime and Custom trends use the archive. Large charts use averaged display points. CSV exports the original timestamps and values for the selected panels and dates.
- Updated the installation and upgrade instructions and added archive help in English, Russian and Hebrew.

## 2.23.48

- Moved roof images to private storage and served them only to authenticated Home Assistant users.
- See the [GitHub release history](https://github.com/EvgenyKrinets/tigo-solar-dashboard/releases) for earlier versions.
