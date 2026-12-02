#!/bin/bash
# render.sh <uid> <name> <yaw> '<opts json>' — metal/rough + рендер в r/<name>.png
SF=/tmp/claude-0/-home-user/36e32f9c-270c-53bd-8240-dc51d209a411/scratchpad/sf; W=$PWD; mkdir -p mr r
uid=$1; name=$2; yaw=${3:-0}; opt=${4:-'{}'}
[ -f mr/$uid.glb ] || (cd $SF && npx gltf-transform metalrough $W/models/$uid.glb $W/mr/$uid.glb >/dev/null 2>&1) || cp models/$uid.glb mr/$uid.glb
(cd $SF && timeout 500 node render.mjs "[[\"$W/mr/$uid.glb\",\"$W/r/$name.png\",$yaw,$opt]]" 2>&1 | grep -o "ok.*\|fail.*" | cut -c1-140)
