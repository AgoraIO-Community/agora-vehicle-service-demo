export function serviceRtmEnabled() {
  return Boolean(
    process.env.NEXT_PUBLIC_AGORA_APP_ID &&
    process.env.AGORA_CUSTOMER_ID &&
    process.env.AGORA_CUSTOMER_SECRET,
  );
}

export async function notifyServiceChange(channel: string, id: string, revision: number) {
  const {
    NEXT_PUBLIC_AGORA_APP_ID: app,
    AGORA_CUSTOMER_ID: customer,
    AGORA_CUSTOMER_SECRET: secret,
  } = process.env;
  if (!app || !customer || !secret) return false;
  try {
    const response = await fetch(
      'https://api.agora.io/dev/v2/project/' +
        encodeURIComponent(app) +
        '/rtm/users/auto-service/channel_messages',
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(2500),
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Basic ' + Buffer.from(customer + ':' + secret).toString('base64'),
        },
        body: JSON.stringify({
          channel_name: channel,
          payload: JSON.stringify({ type: 'service.changed', id, revision }),
        }),
      },
    );
    return response.ok && (await response.json())?.result === 'success';
  } catch {
    return false;
  }
}
