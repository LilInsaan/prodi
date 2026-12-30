#!/bin/zsh
# One-time setup: a permanent local code-signing identity for Prodi, so every new build is recognised by macOS as the same app.
# After this, the keychain "Always allow" and the microphone permission survive every reinstall.
set -e
NAME="Prodi Local Signing"
if security find-identity -v -p codesigning | grep -q "$NAME"; then echo "Already set up: $NAME"; exit 0; fi
D=$(mktemp -d); cd "$D"
cat > cfg <<CFG
[req]
distinguished_name=dn
x509_extensions=ext
prompt=no
[dn]
CN=$NAME
[ext]
basicConstraints=critical,CA:false
keyUsage=critical,digitalSignature
extendedKeyUsage=critical,codeSigning
CFG
openssl req -x509 -newkey rsa:2048 -nodes -days 7300 -keyout key.pem -out cert.pem -config cfg >/dev/null 2>&1
P=$(openssl rand -hex 12)
openssl pkcs12 -export -legacy -inkey key.pem -in cert.pem -name "$NAME" -out id.p12 -passout pass:$P 2>/dev/null \
  || openssl pkcs12 -export -inkey key.pem -in cert.pem -name "$NAME" -out id.p12 -passout pass:$P
security import id.p12 -k ~/Library/Keychains/login.keychain-db -P "$P" -T /usr/bin/codesign
echo
echo "Now macOS asks for your password once to trust the certificate for code signing:"
security add-trusted-cert -r trustRoot -p codeSign -k ~/Library/Keychains/login.keychain-db cert.pem
rm -rf "$D"
security find-identity -v -p codesigning | grep "$NAME" && echo && echo "Done. You can close this window."
