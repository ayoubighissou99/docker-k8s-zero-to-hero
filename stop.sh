#!/usr/bin/env bash
# Stop the course. Your progress and files are kept. (Same as: ./start.sh stop)
exec "$(cd "$(dirname "$0")" && pwd)/start.sh" stop
