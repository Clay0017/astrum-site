const CLIENT_ID = process.env.GIGACHAT_CLIENT_ID;
const CLIENT_SECRET = process.env.GIGACHAT_CLIENT_SECRET;
const SCOPE = process.env.GIGACHAT_SCOPE || 'GIGACHAT_API_PERS';

let cachedToken = null;
let tokenExpiresAt = 0;

async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }
  
  const authKey = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');
  
  const response = await fetch('https://ngw.devices.sberbank.ru:9443/api/v2/oauth', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json',
      'Authorization': `Basic ${authKey}`,
      'RqUID': crypto.randomUUID()
    },
    body: new URLSearchParams({ scope: SCOPE })
  });
  
  if (!response.ok) {
    throw new Error('Ошибка получения токена: ' + response.status);
  }
  
  const data = await response.json();
  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + (data.expires_at - 60000);
  return cachedToken;
}

async function generateReading(prompt) {
  const token = await getAccessToken();
  
  const response = await fetch('https://gigachat.devices.sberbank.ru/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      'X-Client-ID': CLIENT_ID,
      'X-Request-ID': crypto.randomUUID().toString(),
      'X-Session-ID': crypto.randomUUID().toString()
    },
    body: JSON.stringify({
      model: 'GigaChat',
      messages: [
        {
          role: 'system',
          content: 'Ты — мудрый астролог. Пиши красиво, поэтично, но конкретно. Используй метафоры. Обращайся на "вы". Отвечай ТОЛЬКО на русском.'
        },
        { role: 'user', content: prompt }
      ],
      temperature: 0.7,
      max_tokens: 2500
    })
  });
  
  if (!response.ok) {
    throw new Error('Ошибка GigaChat: ' + response.status);
  }
  
  const data = await response.json();
  return data.choices[0].message.content;
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json'
  };
  
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }
  
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Метод не разрешён' }) };
  }
  
  try {
    const { natalData, userName } = JSON.parse(event.body);
    
    const prompt = `Напиши глубокий астрологический разбор для ${userName}.

Данные натальной карты:
${natalData.planets.map(p => `• ${p.name} в ${p.sign.name} (${p.degree}°${p.minute}′)`).join('\n')}

Асцендент: ${natalData.ascSign}
Середина Неба (MC): ${natalData.mcSign}

Структура разбора:
1. ✦ Сущность личности (Солнце + Асцендент)
2. ☽ Эмоциональный мир (Луна)
3. ♀ Любовь и отношения (Венера)
4. ◆ Карьера и призвание (MC + Сатурн)
5. ♄ Главный жизненный урок

Пиши конкретно, используя данные карты. Объём: 800-1200 слов.`;
    
    const aiText = await generateReading(prompt);
    
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ success: true, text: aiText })
    };
    
  } catch (error) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ success: false, error: error.message })
    };
  }
};
