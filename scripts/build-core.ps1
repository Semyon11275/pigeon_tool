param([switch]$Android, [string]$NdkRoot = $env:ANDROID_NDK_HOME)
$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  New-Item -ItemType Directory -Force '.local' | Out-Null
  cargo test --locked --manifest-path core/Cargo.toml
  if ($LASTEXITCODE) {throw 'Rust tests failed'}
  cargo build --release --locked --manifest-path core/Cargo.toml
  if ($LASTEXITCODE) {throw 'Rust desktop build failed'}
  node scripts/test-core.cjs
  if ($LASTEXITCODE) {throw 'Preview integration failed'}
  if ($Android) {
    if (!$NdkRoot) {throw 'Pass -NdkRoot or set ANDROID_NDK_HOME'}
    $link=Join-Path $NdkRoot 'toolchains\llvm\prebuilt\windows-x86_64\bin\aarch64-linux-android24-clang.cmd'
    if (!(Test-Path -LiteralPath $link)) {throw "Missing Android ARM64 compiler in $NdkRoot"}
    $prev=$env:CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER
    try {
      $env:CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER=$link
      cargo build --release --locked --lib --target aarch64-linux-android --manifest-path core/Cargo.toml
      if ($LASTEXITCODE) {throw 'Android native build failed'}
      $dest='mobile/android/app/src/main/jniLibs/arm64-v8a'
      New-Item -ItemType Directory -Force $dest | Out-Null
      Copy-Item -LiteralPath 'core/target/aarch64-linux-android/release/libpigeon_core.so' -Destination $dest
    } finally {$env:CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER=$prev}
  }
} finally {Pop-Location}
