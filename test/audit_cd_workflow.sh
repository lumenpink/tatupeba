#!/usr/bin/env bash
set -eo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKFLOW="${ROOT_DIR}/.forgejo/workflows/ci.yml"
DELIVERY="${ROOT_DIR}/.gost/delivery.toml"

echo "=== [TEST] Auditoria de Delegacao de CD ao Kombinat (tatupeba) ==="
FAILED=0

if [ ! -f "$WORKFLOW" ]; then echo "  [FAIL] $WORKFLOW ausente"; FAILED=1; else echo "  [PASS] $WORKFLOW presente"; fi
if [ ! -f "$DELIVERY" ]; then echo "  [FAIL] $DELIVERY ausente"; FAILED=1; else echo "  [PASS] $DELIVERY presente"; fi

for forbidden in "watchtower" "WATCHTOWER" "wrangler" "docker compose pull" "docker compose up" "id_obi" "banca.git" "trigger-pratilera"; do
    if grep -qiF -- "$forbidden" "$WORKFLOW"; then
        echo "  [FAIL] Padrao legado de CD direto encontrado na CI: $forbidden"
        FAILED=1
    fi
done

if ! grep -qF "cccp package upload" "$WORKFLOW"; then
    echo "  [FAIL] Workflow deve publicar artefatos via 'cccp package upload'"
    FAILED=1
else
    echo "  [PASS] Publicacao via 'cccp package upload' presente na CI"
fi

if ! grep -qF "[services]" "$DELIVERY"; then
    echo "  [FAIL] Secao [services] ausente em .gost/delivery.toml"
    FAILED=1
else
    echo "  [PASS] Secao [services] declarada em .gost/delivery.toml"
fi

# Ticket #29: a frente [binaries] para a Banca deve estar declarada no
# delivery.toml — é a instrução que o Gossnab/Kombinat consome.
if ! grep -qF "[binaries]" "$DELIVERY"; then
    echo "  [FAIL] Secao [binaries] ausente em .gost/delivery.toml"
    FAILED=1
elif ! grep -A2 -F "[binaries]" "$DELIVERY" | grep -qF 'target = "banca"'; then
    echo "  [FAIL] Secao [binaries] sem target = \"banca\" em .gost/delivery.toml"
    FAILED=1
else
    echo "  [PASS] Secao [binaries] target = \"banca\" declarada em .gost/delivery.toml"
fi

# Ticket #29: o pacote publicado deve incluir os binários puros com os
# nomes do contrato v1 da Banca (plataforma explícita, sem extensão),
# para o Kombinat entregá-los ao R2 e o manifesto de canal enxergá-los.
for pure in 'tatupeba-${VERSION}-linux-amd64"' 'tatupeba-${VERSION}-linux-arm64"' 'tatupeba-${VERSION}-windows-amd64"'; do
    if ! grep -qF -- "$pure" "$WORKFLOW"; then
        echo "  [FAIL] Binario puro nao preparado no workflow: $pure"
        FAILED=1
    else
        echo "  [PASS] Binario puro preparado no workflow: $pure"
    fi
done

if [ $FAILED -ne 0 ]; then
    echo "❌ [RED TEST] Auditoria de delegacao ao Kombinat falhou."
    exit 1
fi
echo "✔ [GREEN TEST] CI limpa (sem deploys/resets diretos) e delegacao declarada em .gost/delivery.toml."
