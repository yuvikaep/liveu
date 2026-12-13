#!/bin/zsh
set -eu
cd "${0:A:h}"
umask 077
export PATH="${JAVA_HOME:-/usr}/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
dir="${PROCAST_SIGN_DIR:-${PWD:h}/ProCast-Signing-Private}"
if [[ -e "$dir" ]]; then echo "Signing directory already exists. Keep the existing key for future updates.";exit 1;fi
keytool -help >/dev/null 2>&1 || { echo "Set JAVA_HOME to a JDK installation.";exit 1; }
mkdir -m 700 "$dir"
openssl rand -hex 32 > "$dir/password.txt"
keytool -genkeypair -storetype PKCS12 -keystore "$dir/observer.p12" -storepass:file "$dir/password.txt" -alias observer -keyalg RSA -keysize 3072 -sigalg SHA256withRSA -validity 12000 -dname "CN=ProCast Observer" -noprompt
keytool -exportcert -keystore "$dir/observer.p12" -storepass:file "$dir/password.txt" -alias observer -file "$dir/observer.cer"
chmod 600 "$dir"/{observer.p12,password.txt,observer.cer}
shasum -a 256 "$dir/observer.cer"
echo "Keep $dir private. Move the password to a password manager and back up the keystore separately."
