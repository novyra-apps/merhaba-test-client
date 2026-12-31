#!/bin/sh
# One coverage window: keep the peer alive until the clock runs out, restarting it if it dies.
cd "$(dirname "$0")" || exit 1
SECS="${1:-105}"
END=$(( $(date +%s) + SECS ))
n=0
while [ "$(date +%s)" -lt "$END" ]; do
  n=$((n+1))
  LEFT=$(( END - $(date +%s) ))
  [ "$LEFT" -le 0 ] && break
  H=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 https://merhaba-server.onrender.com/v1/health)
  echo "[$(date -u +%H:%M:%S)] health $H" >> peer.log
  timeout "$LEFT" node peer.mjs ${DEV_CODE:-} >> run.out 2>&1
  sleep 1
done
echo "window done, $n peer runs"
