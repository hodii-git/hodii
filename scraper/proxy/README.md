# Our own proxy for the scraper

The scraper can send all its traffic out through a server we run, so the site sees that server's address instead of the machine the
scraper is started on. It is one fixed proxy: no rotating, no pools, and nothing "from somewhere else" after a refusal. The scraper
keeps its honest `User-Agent` (with our contact address), obeys robots.txt and the shared pace, and still **stops on a 401/403**. If the proxy
cannot be reached the run **stops**; it never quietly goes out from your own address.

## 1. The server (once)
Any small Linux VPS you control (1 vCPU is plenty) in a region you are happy for the site to see, with Docker installed and SSH access.

```bash
git clone https://github.com/hodii-git/hodii.git && cd hodii/scraper/proxy
docker compose up -d
curl -s -x http://127.0.0.1:3128 https://api.ipify.org     # prints the server's address; run on the server
```
The proxy listens on the server's loopback only (`127.0.0.1:3128`), so it is not reachable from the internet, and it forwards only to the
scraped site (`.buyrentkenya.com`) and the address check. Nothing else needs opening in the firewall except SSH.

## 2. Reach it from your machine
Open an SSH tunnel and leave it running (Windows PowerShell, macOS and Linux all have `ssh`):
```bash
ssh -N -L 3128:127.0.0.1:3128 you@YOUR_SERVER
```

## 3. Use it
```bash
cd scraper
python -m brk.cli --proxy http://127.0.0.1:3128 check-ip          # shows your address and the server's: they must differ
python -m brk.cli --proxy http://127.0.0.1:3128 listings --all     # all 10 workers share the one proxy
# or set it once:   export HODII_PROXY=http://127.0.0.1:3128      (PowerShell:  $env:HODII_PROXY="http://127.0.0.1:3128")
```
Works with plain HTTP and with `--browser` (the scraper's own Chromium window goes through the proxy too, so a person clears any human check
in that window, from the same address the run uses). `--cdp` (attaching to a Chrome you already have open) cannot be pointed at a proxy from here: start that
Chrome with `--proxy-server=http://127.0.0.1:3128` yourself.

## Running the whole scraper on the server instead
Even simpler: run the scraper itself on the server (same polite settings, `python -m brk.cli ... listings --all` inside `tmux`) and copy `out/` back
with `rsync`. A headless server cannot show a human check to a person, so use the proxy route (above) if the site asks for one.

## Good to know
- The proxy is shared by all workers; the global rate cap (`--rate`, default 2 requests a second) still applies in total.
- Logs are in `scraper/proxy/logs/` on the server (which pages were requested, nothing else). Delete them when the run is done.
- The proxy's address list lives in `squid.conf` (`scraper_targets`). Add a domain there if the scraper ever needs one.
- Keep the server's address stable for a whole run: a cleared human check usually belongs to the address it was cleared from.
