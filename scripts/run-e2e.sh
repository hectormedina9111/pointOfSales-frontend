#!/usr/bin/env bash
# Pruebas de extremo a extremo (Playwright): un navegador real usa esta web contra el sistema completo. Levanta la
# central y las dos tiendas con sus webs (con el docker compose del backend) sobre bases limpias, corre las pruebas de
# e2e/ en Chromium y al final borra todo (contenedores y bases). Igual en la máquina virtual de Vagrant y en el CI.
#
# Uso, desde la raíz de este repositorio (el backend debe estar clonado al lado, en ../pointOfSales; en la máquina
# virtual está en /vagrant y se encuentra solo):
#   scripts/run-e2e.sh                     todas las pruebas
#   scripts/run-e2e.sh tests/e2e-01-*.ts   solo algunas (argumentos de "playwright test")
# En la máquina virtual (desde Windows, en la carpeta del backend):
#   vagrant ssh -c "cd /pointOfSales-frontend && scripts/run-e2e.sh"
#
# No toca el entorno de desarrollo: usa su propio proyecto de compose ("pos-e2e"), sus propias bases y las IPs de
# loopback 127.0.0.10, .11, .12 y .13 (la .13 es una tercera tienda solo de pruebas). El reporte queda en e2e/playwright-report y, de cada fallo, la traza, el video y la
# captura en e2e/test-results.
set -euo pipefail

cd "$(dirname "$0")/.."
frontend="$PWD"

backend="${POS_BACKEND_DIR:-$(cd .. && pwd)/pointOfSales}"
if [[ ! -f "$backend/docker-compose.yml" && -f /vagrant/docker-compose.yml ]]; then
  backend=/vagrant
fi
if [[ ! -f "$backend/docker-compose.yml" ]]; then
  echo "Falta el backend en ../pointOfSales (su docker compose levanta central, tiendas y webs)" >&2
  exit 1
fi

export COMPOSE_PROJECT_NAME=pos-e2e
export POS_CENTRAL_IP=127.0.0.10
export POS_STORE1_IP=127.0.0.11
export POS_STORE2_IP=127.0.0.12
# Tercera tienda (e2e/compose.store3.yml), que E2E-10 conecta como tienda nueva.
export POS_STORE3_IP=127.0.0.13
# Valor de prueba, solo para este ambiente que se crea y se borra en cada corrida.
export POS_ADMIN_INITIAL_PASSWORD=E2e-Initial-123

compose=(docker compose -f "$backend/docker-compose.yml" -f "$frontend/e2e/compose.store3.yml" --profile web)
cleanup() { "${compose[@]}" down -v --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT

cleanup
# El CI construye las imágenes antes, con caché, y pone POS_E2E_SKIP_BUILD=1.
if [[ "${POS_E2E_SKIP_BUILD:-}" == 1 ]]; then
  "${compose[@]}" up -d --no-build
else
  "${compose[@]}" up -d --build
fi

# Espera a que las APIs y las webs de todos los nodos respondan.
wait_for() {
  local url=$1
  for _ in $(seq 1 120); do
    if curl -fsS -o /dev/null "$url"; then
      return 0
    fi
    sleep 2
  done
  echo "No respondió a tiempo: $url" >&2
  "${compose[@]}" logs --tail 80 >&2
  return 1
}
for ip in "$POS_CENTRAL_IP" "$POS_STORE1_IP" "$POS_STORE2_IP" "$POS_STORE3_IP"; do
  wait_for "http://$ip:8080/actuator/health"
  wait_for "http://$ip/"
done

# El socket de Docker permite a E2E-07 cortar y devolver el internet de una tienda (e2e/support/outage.ts),
# igual que scripts/simulate-outage.sh del backend.
status=0
docker run --rm \
  --network host \
  -v "$frontend":/web \
  -v pos-e2e-node-modules:/web/e2e/node_modules \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -e COMPOSE_PROJECT_NAME \
  -e POS_ADMIN_INITIAL_PASSWORD \
  -e CI \
  -w /web/e2e \
  mcr.microsoft.com/playwright:v1.66.0-noble \
  bash -c 'npm ci --no-audit --no-fund >/dev/null && npx playwright test "$@"; s=$?; chown -R '"$(id -u):$(id -g)"' playwright-report test-results 2>/dev/null || true; exit $s' \
  run-e2e "$@" || status=$?

if [[ $status -ne 0 ]]; then
  echo "Fallaron pruebas E2E. Logs de los nodos:" >&2
  "${compose[@]}" logs --tail 200 central-api store1-api store2-api store3-api >&2 || true
fi
exit $status
