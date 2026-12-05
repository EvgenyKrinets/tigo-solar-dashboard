# Changelog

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
