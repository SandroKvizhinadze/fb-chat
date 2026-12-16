const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;

const conversations = {};
const userProfiles = {};
const confirmedOrders = [];
const webhookLogs = []; // ბოლო 20 შემოსული Webhook ივენთის სანახავად

const privacyHtml = `<!DOCTYPE html>
<html lang="ka">
<head><meta charset="UTF-8"><title>Privacy Policy</title></head>
<body style="font-family: sans-serif; max-width: 700px; margin: 40px auto; line-height: 1.6;">
  <h1>Privacy Policy (კონფიდენციალურობის პოლიტიკა)</h1>
  <p>წინამდებარე აპლიკაცია გამოიყენება Facebook Messenger-ის საშუალებით მომხმარებლებთან კომუნიკაციისა და წიგნის შეკვეთების დასამუშავებლად.</p>
  <p><strong>შეგროვებული მონაცემები:</strong> მომხმარებლის სახელი, გვარი, საკონტაქტო ტელეფონის ნომერი და მიწოდების მისამართი გამოიყენება მხოლოდ საკურიერო მიწოდების განსახორციელებლად და არ გადაეცემა მესამე პირებს სხვა მიზნით.</p>
  <p><strong>მონაცემთა წაშლა:</strong> მომხმარებელს ნებისმიერ დროს შეუძლია მოითხოვოს საკუთარი მონაცემების წაშლა Messenger-ში მოწერით ან ელ-ფოსტაზე: kvizhinadzesandro9@gmail.com</p>
</body>
</html>`;

app.get('/', (req, res) => res.status(200).send(privacyHtml));
app.get('/privacy', (req, res) => res.status(200).send(privacyHtml));

// დიაგნოსტიკის გვერდი — გვაჩვენებს ზუსტად რა მოვიდა Meta-დან
app.get('/debug-webhook', (req, res) => {
  res.json({
    totalConversations: Object.keys(conversations).length,
    lastWebhooks: webhookLogs,
    conversations,
  });
});

async function getUserName(psid) {
  if (userProfiles[psid]) return userProfiles[psid];
  try {
    const response = await axios.get(`https://graph.facebook.com/v21.0/${psid}`, {
      params: { fields: 'first_name,last_name', access_token: PAGE_ACCESS_TOKEN },
    });
    const fullName = `${response.data.first_name || ''} ${response.data.last_name || ''}`.trim();
    if (fullName) {
      userProfiles[psid] = fullName;
      return fullName;
    }
  } catch (err) {
    console.error('პროფილის შეცდომა:', err.message);
  }
  return `Customer · ${psid.slice(-4)}`;
}

app.get('/sync', async (req, res) => {
  try {
    const meRes = await axios.get('https://graph.facebook.com/v21.0/me', {
      params: { fields: 'id', access_token: PAGE_ACCESS_TOKEN },
    });
    const pageId = meRes.data.id;

    const convRes = await axios.get('https://graph.facebook.com/v21.0/me/conversations', {
      params: {
        fields: 'participants,messages.limit(15){id,message,from,created_time}',
        limit: 20,
        access_token: PAGE_ACCESS_TOKEN,
      },
    });

    let syncedCount = 0;
    for (const conv of convRes.data.data || []) {
      const customer = conv.participants?.data?.find((p) => p.id !== pageId);
      if (!customer) continue;

      const psid = customer.id;
      if (customer.name) userProfiles[psid] = customer.name;

      const existing = conversations[psid] || [];
      const existingById = new Map(existing.map((m) => [m.id, m]));

      const msgs = (conv.messages?.data || [])
        .filter((m) => m.message)
        .reverse()
        .map((m) => {
          const prev = existingById.get(m.id);
          const isPage = m.from?.id === pageId;
          return {
            id: m.id,
            sender: isPage ? 'page' : 'customer',
            senderName: customer.name || `Customer · ${psid.slice(-4)}`,
            text: m.message,
            timestamp: m.created_time,
            ...(prev?.isManualOperator ? { isManualOperator: true, source: prev.source } : {}),
          };
        });

      if (msgs.length > 0) {
        conversations[psid] = msgs;
        syncedCount++;
      }
    }

    res.json({ success: true, syncedConversations: syncedCount });
  } catch (error) {
    res.status(500).json({ error: error.response?.data || error.message });
  }
});

app.get('/webhook', (req, res) => {
  if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === VERIFY_TOKEN) {
    return res.status(200).send(req.query['hub.challenge']);
  }
  res.sendStatus(403);
});

app.post('/webhook', async (req, res) => {
  const body = req.body;

  // ვინახავთ შემოსულ ივენთს შესამოწმებლად
  webhookLogs.unshift({
    time: new Date().toISOString(),
    object: body.object,
    entries: body.entry,
  });
  if (webhookLogs.length > 20) webhookLogs.pop();

  if (body.object === 'page') {
    for (const entry of body.entry || []) {
      const events = entry.messaging || entry.standby || [];
      for (const event of events) {
        if (!event || !event.message) continue;

        const isEcho = Boolean(event.message.is_echo);
        const targetPsid = isEcho ? event.recipient?.id : event.sender?.id;
        if (!targetPsid) continue;

        let text = event.message.text || '';
        if (!text && Array.isArray(event.message.attachments)) {
          const type = event.message.attachments[0]?.type;
          if (type === 'audio') text = '[ხმოვანი შეტყობინება]';
          else if (type === 'image') text = '[ფოტო]';
          else if (type === 'video') text = '[ვიდეო]';
          else text = '[მიმაგრებული ფაილი]';
        }
        if (!text) continue;

        const msgId = event.message.mid || Date.now().toString();
        const senderName = await getUserName(targetPsid);

        if (!conversations[targetPsid]) conversations[targetPsid] = [];

        if (conversations[targetPsid].some((m) => m.id === msgId)) continue;

        if (isEcho) {
          conversations[targetPsid].push({
            id: msgId,
            sender: 'page',
            senderName,
            text,
            timestamp: new Date().toISOString(),
            isManualOperator: true,
            source: 'Business Suite',
          });
        } else {
          conversations[targetPsid].push({
            id: msgId,
            sender: 'customer',
            senderName,
            text,
            timestamp: new Date().toISOString(),
          });
        }
      }
    }
    return res.status(200).send('EVENT_RECEIVED');
  }
  res.sendStatus(404);
});

app.get('/messages', (req, res) => {
  const enriched = {};
  for (const [psid, msgs] of Object.entries(conversations)) {
    const name = userProfiles[psid] || `Customer · ${psid.slice(-4)}`;
    enriched[psid] = msgs.map((m) => ({ ...m, senderName: name }));
  }
  res.json(enriched);
});

app.post('/send-reply', async (req, res) => {
  const { recipientPsid, messageText } = req.body;
  try {
    const fbRes = await axios.post(
      'https://graph.facebook.com/v21.0/me/messages',
      { recipient: { id: recipientPsid }, message: { text: messageText } },
      { headers: { Authorization: `Bearer ${PAGE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' } }
    );
    const msgId = fbRes.data?.message_id || Date.now().toString();
    if (!conversations[recipientPsid]) conversations[recipientPsid] = [];
    if (!conversations[recipientPsid].some((m) => m.id === msgId)) {
      conversations[recipientPsid].push({
        id: msgId,
        sender: 'page',
        senderName: userProfiles[recipientPsid] || `Customer · ${recipientPsid.slice(-4)}`,
        text: messageText,
        timestamp: new Date().toISOString(),
      });
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.response?.data || error.message });
  }
});

app.post('/create-order', (req, res) => {
  const order = {
    id: Date.now().toString(),
    ...req.body,
    personalId: '12345678',
    status: 'pending_easyway',
    createdAt: new Date().toISOString(),
  };
  confirmedOrders.unshift(order);
  res.json({ success: true, order });
});

app.get('/orders', (req, res) => {
  res.json(confirmedOrders);
});

module.exports = app;
