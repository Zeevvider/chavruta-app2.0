// server.js
import express from "express";
import cors from "cors";
import { AccessToken } from "livekit-server-sdk";

const app = express();
app.use(cors());
app.use(express.json());

// LiveKit credentials come from the environment, never from this file.
// Set LIVEKIT_API_KEY and LIVEKIT_API_SECRET before starting the server.
const apiKey = process.env.LIVEKIT_API_KEY;
const apiSecret = process.env.LIVEKIT_API_SECRET;
if (!apiKey || !apiSecret) {
  console.error("Missing LIVEKIT_API_KEY or LIVEKIT_API_SECRET");
  process.exit(1);
}

app.post("/get-token", (req, res) => {
  const { identity, roomName } = req.body;

  if (!identity || !roomName) {
    return res.status(400).json({ error: "identity and roomName required" });
  }

  const at = new AccessToken(apiKey, apiSecret, { identity });
  at.addGrant({ roomJoin: true, room: roomName });

  const token = at.toJwt();
  res.json({ token });
});

app.listen(3001, () => {
  console.log("🚀 LiveKit token server running at http://localhost:3001");
});
