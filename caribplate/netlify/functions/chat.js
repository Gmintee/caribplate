// Netlify function: secure proxy between the Carib Plate app and the Anthropic API.
// The API key lives ONLY in the Netlify environment variable ANTHROPIC_API_KEY.
// Never type a key into this file.

const https = require('https');

const HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

function reply(statusCode, obj) {
  return { statusCode: statusCode, headers: HEADERS, body: JSON.stringify(obj) };
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: HEADERS, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return reply(405, { error: 'Method not allowed' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return reply(500, { error: 'ANTHROPIC_API_KEY is not set in Netlify environment variables' });
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (e) {
    return reply(400, { error: 'Invalid JSON' });
  }

  // Safety cap so one request cannot run up a large bill
  if (!payload.max_tokens || payload.max_tokens > 2000) {
    payload.max_tokens = 2000;
  }

  const body = JSON.stringify(payload);

  return new Promise(function (resolve) {
    const req = https.request(
      {
        hostname: 'api.anthropic.com',
        path: '/v1/messages',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        timeout: 9000
      },
      function (res) {
        let data = '';
        res.on('data', function (chunk) { data += chunk; });
        res.on('end', function () {
          resolve({ statusCode: res.statusCode, headers: HEADERS, body: data });
        });
      }
    );
    req.on('timeout', function () {
      req.destroy();
      resolve(reply(504, { error: 'Request to Anthropic timed out' }));
    });
    req.on('error', function () {
      resolve(reply(502, { error: 'Could not reach Anthropic' }));
    });
    req.write(body);
    req.end();
  });
};