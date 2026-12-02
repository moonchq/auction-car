#!/bin/bash
# tg.sh <method> '<params js object>' — вызов Bot API через ops
cd /home/user/auction-car; export NODE_USE_ENV_PROXY=1 TGCLOUD_TOKEN="app9098990437:proxy-injected"
out=$(timeout 120 npx tgcloud run endpoints/ops "{ action: 'tg', method: '$1', params: ${2:-{\}} }" --ctx '{ initData: { user: { id: 777000 } } }' < /dev/null 2>&1)
b=$(echo "$out" | grep -oE "b64:'[^']+'" | sed "s/b64:'//;s/'$//")
if [ -n "$b" ]; then echo "$b" | base64 -d; else echo "$out" | grep -E "^<|error|✗" | head -5; fi
