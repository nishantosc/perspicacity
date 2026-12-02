#!/usr/bin/env sh
# Push to GitHub using the GitHub CLI login for this repo's account (no stored passwords).
# Usage: sh tools/push.sh
TOKEN=$(gh auth token -u nishantosc 2>/dev/null || gh auth token -u NishantIyer2609)
git -c credential.helper= -c "credential.helper=!f() { echo username=x-access-token; echo password=$TOKEN; }; f" push "$@"
