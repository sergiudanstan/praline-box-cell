# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-12-24

### Changed
- Added CI and license badges, packing flow and simulation limitations to the README.
- Updated Playwright Core to 1.66.0.
- Station model, recipe, robot paths and simulated control logic unchanged.

## [0.1.0] - 2026-12-06

First release: a praline box cell with two Epson T3-401S robots, three praline escapements, box and lid separators, a 3-position box shuttle, a smart camera, a C-frame lid press, an out pusher, a chute with a fail-safe diverter and a light curtain on a 1.6 × 0.8 m table. Published at https://sergiudanstan.github.io/praline-box-cell/.

### Added
- Simulator of the box sequence and five side sequences of the PLC, two robot programs, 13 valves and their actuators, the camera check and all parts; five runs (normal, wrong flavour, empty magazine, lid separator jam, light curtain).
- 3D replay with air and electrical views, ISO 1219 diagram and P&ID generated from the valve list, PLC / robot I/O, two SPEL+ listings, recipe and camera tab, quiz and run log.
- Tools that fetch the FabKit parts, build the station model and plan both robots' paths; 61 checks, a perturbed run that must fail and a headless page test; CI, CodeQL, OpenSSF Scorecard, a tag-triggered release with build provenance and Dependabot.

[Unreleased]: https://github.com/sergiudanstan/praline-box-cell/compare/v0.1.1...HEAD
[0.1.0]: https://github.com/sergiudanstan/praline-box-cell/releases/tag/v0.1.0

[0.1.1]: https://github.com/sergiudanstan/praline-box-cell/compare/v0.1.0...v0.1.1
