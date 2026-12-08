# Web MP3 converter

Build from the repository root with `docker build -f tools/mp3-converter/Dockerfile -t qnlbc-mp3 .` and run the container on a host that can expose an HTTPS service. Point the host's health check at `GET /health` and set its request timeout to at least five minutes.

Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to the same project as the web app. Set `QNLBC_APP_ORIGIN` to the web origin if it differs from `https://moaedigitals.github.io`. Configure the GitHub repository variable `VITE_YOUTUBE_MP3_ENDPOINT` with the public HTTPS URL ending in `/mp3`, then run the web deployment workflow.

The host checks the signed-in account before conversion. Each instance handles one conversion at a time and accepts single videos up to 30 minutes. Smoke-test an authorized YouTube attachment over HTTPS on the deployed host because some hosting networks cannot retrieve YouTube audio.

With no hosted URL configured, the web app uses the existing Windows helper on localhost. The **Save MP3** link on the attachment provides a direct click if a browser blocks the automatic save.
