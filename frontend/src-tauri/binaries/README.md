# Python sidecar (future)

This directory deliberately contains no executable. Do not add externalBin until
an actual tested binary exists. Normal desktop dev/build does not start Python.

Future Windows x64 naming:
`locallens-api-x86_64-pc-windows-msvc.exe`.
Then add `bundle.externalBin = ["binaries/locallens-api"]` in a separate packaging
configuration and implement Rust-owned startup/health/shutdown, not arbitrary
frontend shell execution. See ../../../docs/SIDECAR.md from repository root docs.

Never package .env, AI API secrets, service_role keys or user files in a binary.
