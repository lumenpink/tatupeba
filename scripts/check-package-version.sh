#!/usr/bin/env bash
# gost#87 (ponto 4): fail-fast na borda — todo pacote em dist/packages
# carrega exatamente o VERSION do commit gerador, sem sufixo.
# Nome valido: tatupeba-<VERSION>-<plataforma>[.tar.gz|.zip], com
# plataforma em {linux-amd64, linux-arm64, windows-amd64}. Qualquer
# resto entre a versao e a plataforma (ex.: -dev.<data>.<sha>) diverge.
# Uso: check-package-version.sh [diretorio-de-pacotes]
set -eo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PKG_DIR="${1:-${ROOT_DIR}/dist/packages}"
VERSION="$(tr -d '[:space:]' < "${ROOT_DIR}/VERSION")"

if [ -z "$VERSION" ]; then
  echo "ERR_PACKAGE_VERSION_DIVERGE: VERSION vazio ou ilegivel" >&2
  exit 1
fi
if [ ! -d "$PKG_DIR" ]; then
  echo "ERR_PACKAGE_VERSION_DIVERGE: diretorio de pacotes ausente: $PKG_DIR" >&2
  exit 1
fi

FAILED=0
COUNT=0
for PKG in "$PKG_DIR"/*; do
  [ -f "$PKG" ] || continue
  COUNT=$((COUNT + 1))
  NAME="$(basename "$PKG")"
  REST="${NAME#tatupeba-}"
  if [ "$REST" = "$NAME" ]; then
    echo "ERR_PACKAGE_VERSION_DIVERGE: $NAME fora do padrao tatupeba-<versao>-<plataforma>" >&2
    FAILED=1
    continue
  fi
  case "$REST" in
    "${VERSION}-linux-amd64"|"${VERSION}-linux-arm64"|"${VERSION}-windows-amd64"|\
    "${VERSION}-linux-amd64.tar.gz"|"${VERSION}-linux-arm64.tar.gz"|"${VERSION}-windows-amd64.zip")
      echo "  [PASS] $NAME" ;;
    *)
      echo "ERR_PACKAGE_VERSION_DIVERGE: $NAME nao carrega exatamente o VERSION do commit ($VERSION)" >&2
      FAILED=1
      ;;
  esac
done

if [ "$COUNT" -eq 0 ]; then
  echo "ERR_PACKAGE_VERSION_DIVERGE: nenhum pacote em $PKG_DIR" >&2
  exit 1
fi
if [ "$FAILED" -ne 0 ]; then
  exit 1
fi
echo "OK: $COUNT pacote(s) com a versao canonica $VERSION"
