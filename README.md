# Firework Monitor Website

This is a local or public dashboard for the ESP32 + Blynk firework safety monitor.

## Data Mapping

| Blynk Pin | Data |
| --- | --- |
| V0 | Temperature |
| V1 | Humidity |
| V2 | Alarm status |
| V3 | MQ2 raw ADC value |
| V4 | Light level in lux |
| V5 | Flame status |
| V6 | MQ2 gas level percentage |

## MQ2 Gas Logic

The ESP32 maps the MQ2 raw ADC value into a 0-100% gas level.

```text
mq2Percent = map(mq2Raw, 1000, 3500, 0, 100)
```

If the result is below 0, it is clamped to 0. If it is above 100, it is clamped to 100. In this code, gas risk is `LOW` at 0-30%, `MID` above 30%, and `HIGH` above 85%. `HIGH` triggers the alarm.

The alarm is active when any of these conditions is true: temperature above 35°C, humidity above 80%, MQ2 gas level above 85%, light above 2000 lx, or flame detected.

## Run

```bash
npm start
```

If `npm` is not available, run the server directly:

```bash
node server.js
```

Then open:

```text
http://localhost:3000
```

You can enter the Blynk Auth Token in the website, or start the server with an environment variable:

```bash
BLYNK_AUTH_TOKEN="your-real-token" npm start
```

If your Blynk console shows a regional server such as `fra1.blynk.cloud`, enter that address in the `Blynk Server` field.

## Public Website

To make the dashboard available to anyone, deploy this Node app to a public hosting service. The Blynk token field is empty by default, so visitors can enter their own token and click Connect.

See `DEPLOY.md` for deployment settings.
