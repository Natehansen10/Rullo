#!/bin/bash
# scripts/landing/pack.sh <name> <where the rider is across the picture, 0 to 1>, run where shoot.cjs was run.
# Makes the film, its tall cut for phones and their first frames. The last second dissolves into the first, so it loops.
n=$1; x=$2; F=$(dirname "$0")/../../src/landing/film; G="hqdn3d=1:1:3:3,curves=all='0/0 0.22/0.31 0.5/0.62 0.8/0.89 1/1',colorbalance=rm=-0.05:gm=0.012:bm=0.01:rh=-0.03:gh=0.012,eq=saturation=1.2"
S=0; [ $n = finish ] && S=66; L=$(ls out/$n | wc -l); O=$(python3 -c "print((($L-$S)-60)/30)")
C="[0]split[a][b];[a]trim=start_frame=$((S+30)):end_frame=$L,setpts=PTS-STARTPTS,fps=30[x];[b]trim=start_frame=$S:end_frame=$((S+30)),setpts=PTS-STARTPTS,fps=30[y];[x][y]xfade=transition=fade:duration=1:offset=$O,$G,format=yuv420p"
E="-c:v libx264 -preset slow -crf ${Q:-27} -maxrate 9M -bufsize 14M -movflags +faststart -an"
if [ $n = ghosts ]; then ffmpeg -v error -y -framerate 30 -i out/$n/%04d.jpg -filter_complex "$C,scale=1600:-2" $E $F/$n.mp4
else ffmpeg -v error -y -framerate 30 -i out/$n/%04d.jpg -filter_complex "$C,split[p][q];[q]crop=864:1440:'min(max(2560*$x-400,0),1696)':0[t]" -map "[p]" $E $F/$n.mp4 -map "[t]" $E $F/$n-tall.mp4
ffmpeg -v error -y -i $F/$n-tall.mp4 -frames:v 1 /tmp/$n-t.png; convert /tmp/$n-t.png -quality 82 $F/$n-tall.webp; fi
ffmpeg -v error -y -i $F/$n.mp4 -frames:v 1 /tmp/$n.png; convert /tmp/$n.png -quality 82 $F/$n.webp; ls -l $F/$n*
