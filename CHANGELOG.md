# Changelog

Versions follow [Semantic Versioning](https://semver.org): a fix raises the last number, a feature
the middle one, a breaking change the first.

## [Unreleased]

## [0.2.3] - 2026-12-31

### Changed

- The repository starts again with a clean history. The app itself is the same as 0.2.2.

## [0.2.2] - 2026-12-30

### Security

- Linux: `zbus` 5.19.2 and `zvariant` 5.15.2, the libraries that talk to the desktop over D-Bus. Before, another
  program on the same bus could cut Nexpingdesk off from it or make it use up memory (RUSTSEC-2026-0740,
  RUSTSEC-2026-0741). Windows and macOS are not affected.

## [0.2.1] - 2026-12-29

### Fixed

- Linux: when a systemd service of your own runs the agent, it no longer restarts every few seconds
  while the app runs one, as happened after an update. The service's agent waits and takes over
  when the other one ends.

## [0.2.0] - 2026-12-29

### Added

- Nexpingdesk updates itself. It looks for a new version every six hours, says so in a
  notification, in the tray menu and in the sidebar, and installs it from the new Updates page
  with one click. Only files signed with the release key, for exactly the announced version, are
  installed. This works for every kind of install, the portable one too. Version 0.1.2 has no
  updater yet, so install this version by hand once.
- A switch in the sidebar starts and stops sharing from every page.

### Changed

- New look. The Layout page shows the screens as they stand on your desk: lit when a computer is
  online, dark when it is off, joined by a yellow edge where the cursor can cross. Settings are
  plain sheets, computers a list, and a client sees its server next to itself. The app brings its
  own typeface.

### Security

- On Linux the tray icon uses the fixed `zbus` (RUSTSEC-2026-0724), so another program of the same
  user can no longer stop it.
