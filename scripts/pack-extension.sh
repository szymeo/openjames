#!/bin/sh
# Zips the new-tab extension into public/ so the site can offer it for download.
set -e
cd "$(dirname "$0")/../extension"
rm -f ../public/openjames-newtab.zip
zip -qrX ../public/openjames-newtab.zip . -x '.*'
