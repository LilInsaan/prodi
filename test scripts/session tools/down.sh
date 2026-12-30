#!/bin/zsh
# Stops the test copy cleanly (main process, SIGTERM). Never pkill the helpers by path.
pkill -TERM -f "MacOS/Prodi --remote-debugging-port=${PORT:-9333}"
