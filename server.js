require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;

const conversations = {};
const userProfiles = {};

// მომხმარებლის სახელისა და გვარის წამოღება Graph API-დან
async function getUserName(psid) {
  if (userProfiles[psid]) return userProfiles[psid];

  try {
    const response = await axios.get(`https://graph.facebook.com/v21.0/${psid}`, {
      params: {
        fields: 'first_name,last_name',
        access_token: PAGE_ACCESS_TOKEN,
      },
    });
    const fullName = `${response.data.first_name || ''} ${response.data.last_name || ''}`.trim();
    if (fullName) {
      userProfiles[psid] = fullName;
      return fullName;
    }
  } catch (err) {
    console.error('პროფილის წამოღების შეცდომა:', err.response?.data || err.message);
  }
  return `Customer · ${psid.slice(-4)}`;
}

// 1. Webhook-ის ვერიფიკაცია Meta-სთვის
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('Webhook წარმატებით დადასტურდა!');
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// 2. შემომავალი მესიჯების მიღება ფეიჯიდან
app.post('/webhook', (req, res) => {
  const body = req.body;

  if (body.object === 'page') {
    body.entry.forEach(async (entry) => {
      const webhookEvent = entry.messaging[0];

      // ფეიჯის მიერ გაგზავნილი echo მესიჯების იგნორირება
      if (!webhookEvent || !webhookEvent.message || webhookEvent.message.is_echo) {
        return;
      }

      const senderPsid = webhookEvent.sender.id;

      if (webhookEvent.message.text) {
        const text = webhookEvent.message.text;
        const senderName = await getUserName(senderPsid);
        console.log(`ახალი მესიჯი [${senderName}]: ${text}`);

        if (!conversations[senderPsid]) {
          conversations[senderPsid] = [];
        }
        conversations[senderPsid].push({
          id: webhookEvent.message.mid || Date.now().toString(),
          sender: 'customer',
          senderName,
          text,
          timestamp: new Date().toISOString(),
        });
      }
    });
    res.status(200).send('EVENT_RECEIVED');
  } else {
    res.sendStatus(404);
  }
});

// 3. ყველა მიმოწერის გაცემა ფრონტენდისთვის (სახელებით)
app.get('/messages', (req, res) => {
  const enriched = {};
  for (const [psid, msgs] of Object.entries(conversations)) {
    const name = userProfiles[psid] || `Customer · ${psid.slice(-4)}`;
    enriched[psid] = msgs.map((m) => ({
      ...m,
      senderName: name,
    }));
  }
  res.json(enriched);
});

// 4. პასუხის გაგზავნა საიტიდან მომხმარებელთან
app.post('/send-reply', async (req, res) => {
  const { recipientPsid, messageText } = req.body;

  try {
    await axios.post(
      'https://graph.facebook.com/v21.0/me/messages',
      {
        recipient: { id: recipientPsid },
        message: { text: messageText },
      },
      {
        headers: {
          Authorization: `Bearer ${PAGE_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!conversations[recipientPsid]) {
      conversations[recipientPsid] = [];
    }
    conversations[recipientPsid].push({
      id: Date.now().toString(),
      sender: 'page',
      senderName: userProfiles[recipientPsid] || `Customer · ${recipientPsid.slice(-4)}`,
      text: messageText,
      timestamp: new Date().toISOString(),
    });

    res.status(200).json({ success: true });
  } catch (error) {
    console.error('გაგზავნის შეცდომა:', error.response?.data || error.message);
    res.status(500).json({ error: error.response?.data || error.message });
  }
});

app.listen(PORT, () => console.log(`სერვერი გაეშვა პორტზე ${PORT}`));
