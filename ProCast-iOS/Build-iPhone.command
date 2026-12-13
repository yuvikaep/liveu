#!/bin/zsh
set -eu
cd "${0:A:h}"
if ! xcrun --sdk iphoneos --show-sdk-path >/dev/null 2>&1; then
  echo "Full Xcode and the iOS platform are required. Install Xcode from Apple's Mac App Store, open it and finish platform setup."
  exit 1
fi
if [[ ! -f ProCastObserver.xcodeproj/project.pbxproj ]] || grep -q AAAAAAAAAA ProCastObserver.xcodeproj/project.pbxproj; then python3 configure.py; fi
exec xcodebuild -project ProCastObserver.xcodeproj -scheme ProCastObserver -configuration Debug -sdk iphoneos -derivedDataPath "$PWD/build/DerivedData" CLANG_MODULE_CACHE_PATH="$PWD/build/ModuleCache" SWIFT_MODULE_CACHE_PATH="$PWD/build/ModuleCache" build
