# Changelog

All notable changes to `api-mock-core` are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [1.0.0] — 2026-06-01

### Added
- Initial release
- Full CRUD REST API from a single JSON file
- Filtering, sorting, and pagination via query parameters
- Full-text search with `?_q=`
- Hot-reload with `--watch` flag
- CORS enabled by default
- `init`, `validate`, `list` sub-commands
- Internal utility routes: `/__routes`, `/__health`, `/__version`
- Read-only mode with `--read-only`
- Pro: artificial delay simulation with `--delay`
- Pro: API key auth with `--auth`
- Pro: team share tunnel with `--share`
- Pro: license key system with HMAC-SHA256 verification
- Graceful shutdown on SIGINT / SIGTERM
- Automatic `id`, `createdAt`, `updatedAt` field management
- Schema inference for startup dashboard
- Comprehensive test suite (unit + integration)
- GitHub Actions CI for Node 18/20/22
- Automated npm publishing on GitHub release


