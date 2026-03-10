#!/usr/bin/env bash
set -euo pipefail

echo "Shell: $SHELL"
echo "Bash version: ${BASH_VERSION:-not-bash}"
echo "Working directory: $(pwd)"

# Remove old files
echo "Removing existing *.pem and *.pfx..."
rm -f -- ./*.pem ./*.pfx

# Prompt for IP/hostname
read -r -p "Enter LAN IP (or hostname) for mkcert (e.g., 192.168.0.102): " IP
IP="${IP// /}"

if [[ -z "$IP" ]]; then
  echo "ERROR: No IP/hostname provided."
  exit 1
fi

# Ensure mkcert exists
if ! command -v mkcert >/dev/null 2>&1; then
  echo "ERROR: mkcert not found. Install with: brew install mkcert"
  exit 1
fi

echo "Running: mkcert $IP"
mkcert "$IP"

KEY="./${IP}-key.pem"
CERT="./${IP}.pem"

if [[ ! -f "$KEY" ]]; then
  echo "ERROR: Expected key not found: $KEY"
  exit 1
fi

if [[ ! -f "$CERT" ]]; then
  echo "ERROR: Expected cert not found: $CERT"
  exit 1
fi

echo "Using key : $KEY"
echo "Using cert: $CERT"
echo "Generating lan.pfx ..."
echo "OpenSSL will now prompt you for the export password."

openssl pkcs12 -export \
  -out lan.pfx \
  -inkey "$KEY" \
  -in "$CERT"

echo "Done: $(pwd)/lan.pfx"
