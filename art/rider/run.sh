#!/bin/sh
# Blender without a window, three threads: sh run.sh block.py -- all
cd "$(dirname "$0")" && exec "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -t 3 -P "$@"
