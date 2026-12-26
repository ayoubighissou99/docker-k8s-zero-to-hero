#!/usr/bin/env bash
# macOS: double-click this file to start the course.
# (If macOS refuses to open it, right-click it and choose "Open" once.)
"$(cd "$(dirname "$0")" && pwd)/start.sh" "$@"
status=$?
echo
if [ $status -ne 0 ]; then read -r -p "Press Enter to close this window. " _; fi
exit $status
