# Frankie · Roborock S5

A local demo for a voice-enabled, animated-eyes Roborock S5. The backend retains control of the robot and never exposes direct robot access to the language model.

## Getting started

```bash
cp .env.example .env
# Set ROBOT_IP, ROBOT_TOKEN, and OPENAI_API_KEY
python3 -m venv .venv
.venv/bin/pip install python-miio
npm install
npm start
```

`python-miio` provides the `mirobo` CLI used by the server. Open [http://localhost:3000](http://localhost:3000) in a browser that supports the Web Speech API. To test robot connectivity without using the model, run `curl http://localhost:3000/robot/status`.

## Starting Frankie

There is only one application server: `server.js`. It serves both the API and the files in `public/` (the web client).

`npm start` is a shortcut for `bash ./start.sh`; it does not start a separate static server:

```bash
npm start
```

This runs `start.sh` through Bash, so it works even if the script is not marked as executable. The script activates `.venv`, loads `.env`, keeps macOS awake while the server is running, and finally runs `node server.js`. Express then exposes the API and the web UI at `http://localhost:3000`.

To run the script directly, grant execute permission once:

```bash
chmod +x start.sh
./start.sh
```

If `./start.sh` reports a permission error, use `npm start` or run `bash start.sh` instead. The server can start without a configured robot; in that case `/robot/status` returns a controlled error.

## Control safety

The model can only return JSON containing one tool call. Before executing it, the server checks that the tool is included in `available_tools`, validates its arguments, and validates nested queue or timer tasks again. `raw` is never a model tool: `ROBOT_SEGMENT_CMD` is the only configurable raw command, and it can only be run server-side by `segment_clean`.

The room coordinates and IDs in [robot_context.js](robot/robot_context.js) are examples. Replace them with values from your own map before running a real clean.

## iOS

From `ios/`, run `xcodegen generate` if you have XcodeGen installed, or create a SwiftUI project and add `RoborockEyesApp/*.swift` plus `Info.plist` to its target. The default URL is `http://192.168.1.33:3000`; change it in Settings if needed. The included local HTTP mode is intentionally for a LAN demo only—do not expose it outside your home network.
