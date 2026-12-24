#!/bin/sh
# Replaces the data branch with a single commit holding the current files,
# so the repository does not grow by one commit per hour.
# Usage: publish.sh <folder with files> <remote url>
set -eu

cd "$1"
rm -rf .git
git init -q
git config core.autocrlf false
git checkout -q -b data
git add -A
git -c user.name="price-mirror" -c user.email="price-mirror@users.noreply.github.com" commit -q -m "Update prices"
git push -q --force "$2" data
