#!/data/data/com.termux/files/usr/bin/sh
# One-time setup on an Android phone, inside the Termux app (install Termux from F-Droid, not the Play Store).
# Then:  python -m brk.cli phone
set -e
pkg update -y
pkg install -y python git python-lxml libxml2 libxslt
pip install -r requirements-mobile.txt
[ -f .env ] || printf 'HODII_SEND_URL=https://YOUR-SITE/api/import\nHODII_SEND_TOKEN=PASTE-THE-TOKEN\n' > .env
echo "Now edit .env (nano .env) with your site address and token, then run:  termux-wake-lock; python -m brk.cli phone"
