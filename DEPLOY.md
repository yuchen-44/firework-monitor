# Public Deployment

This dashboard can be deployed as a small Node.js web service. Public visitors can open the website and enter their own Blynk token in the page.

## Required Environment Variables

```text
BLYNK_SERVER=blynk.cloud
HOST=0.0.0.0
PORT=3000
```

If your Blynk console shows a regional server such as `fra1.blynk.cloud`, use that value for `BLYNK_SERVER`.

`BLYNK_AUTH_TOKEN` is optional. If you leave it empty, each visitor must enter a token in the website.

## Deploy With Any Node Host

Use these settings:

```text
Build command: npm install
Start command: HOST=0.0.0.0 npm start
```

Then add `BLYNK_SERVER` in the host's environment variable settings. Leave `BLYNK_AUTH_TOKEN` empty if visitors should fill in their own token.

## Deploy With Docker

Build:

```bash
docker build -t firework-monitor .
```

Run:

```bash
docker run -p 3000:3000 \
  -e BLYNK_SERVER="blynk.cloud" \
  firework-monitor
```

After deployment, open the public URL from the hosting platform. The Blynk token input is intentionally empty; each viewer can enter their own token and click Connect.
