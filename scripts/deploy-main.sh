#!/usr/bin/env bash
set -euo pipefail

commit=${WORKERS_CI_COMMIT_SHA:-$(git rev-parse HEAD)}
main_commit=$(git ls-remote --exit-code https://github.com/can-q0/gta7.git refs/heads/main | cut -f1)
if [[ "$commit" != "$main_commit" ]]; then
  echo "Skipping $commit because main now points to $main_commit."
  exit 0
fi

npm exec -- cf deploy --prebuilt --tag "${commit:0:12}" --message "can-q0/gta7@$commit"

public_game="https://nightshift-after-hours.hotel-atlas-can.workers.dev/?release=$commit"
for attempt in {1..12}; do
  if curl --fail --silent --show-error --compressed --max-time 10 "$public_game" | cmp -s dist/index.html -; then
    echo "Verified the public game for $commit."
    exit 0
  fi
  sleep 5
done
echo "The public game does not match the build for $commit." >&2
exit 1
