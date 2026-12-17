const express = require("express");

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const processedMessages = new Set();

app.use((req, res, next) => {
  console.log(new Date().toISOString(), req.method, req.path);
  next();
});

app.get("/", (req, res) => {
  res.send("Jasmine webhook is running");
});

async function callJasmine(payload) {
  const text = payload?.message?.text;

  const instructions = `
A new authorized WhatsApp message was received through 2Chat.

Message ID: ${payload.id}
Client name: ${payload.contact?.friendly_name || "Unknown"}
Client phone: ${payload.remote_phone_number}
Business WhatsApp number: ${payload.channel_phone_number}
Conversation/session reference: ${payload.session_key}
Client message: ${text}

Handle this as Jasmine.
Use the attached 2Chat app to inspect recent conversation context when needed.
If this is a routine authorized message, send the best concise reply directly
to this same client from the same connected business WhatsApp number.
Do not reply twice. Do not send anything if human takeover is active.
`;

  const response = await fetch(process.env.JASMINE_API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.JASMINE_API_TOKEN}`,
      "Content-Type": "application/json"
    },

    // Replace this body with the exact body shown in the API channel sample.
    body: JSON.stringify({
      input: instructions
    })
  });

  const responseText = await response.text();

  if (!response.ok) {
    throw new Error(
      `Jasmine API failed: ${response.status} ${responseText}`
    );
  }

  console.log("Jasmine run started successfully:", responseText);
}

async function processIncoming(payload) {
  const messageId = payload?.id;
  const text = payload?.message?.text;

  if (payload?.sent_by !== "user") {
    console.log("Ignored non-client message");
    return;
  }

  if (!messageId || !text) {
    console.log("Ignored unsupported or empty message");
    return;
  }

  if (processedMessages.has(messageId)) {
    console.log("Ignored duplicate message:", messageId);
    return;
  }

  processedMessages.add(messageId);

  try {
    await callJasmine(payload);
  } catch (error) {
    processedMessages.delete(messageId);
    throw error;
  }
}

app.post("/webhook", (req, res) => {
  const payload = req.body;

  console.log("WhatsApp message received:", {
    id: payload?.id,
    sender: payload?.remote_phone_number,
    text: payload?.message?.text,
    sent_by: payload?.sent_by
  });

  // Immediately acknowledge 2Chat so it does not keep retrying.
  res.status(200).send("OK");

  processIncoming(payload).catch(error => {
    console.error("Message processing failed:", error.message);
  });
});

const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
