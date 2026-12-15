import {httpRouter} from 'convex/server';
import {httpAction} from './_generated/server';
import {internal} from './_generated/api';

// Заявки с лендинга AYYOM. Лендинг (сервер Next.js) шлёт POST на
// https://<деплой>.convex.site/landing/order с заголовком `Authorization: Bearer <LANDING_ORDERS_SECRET>`.
// Секрет задаётся командой `npx convex env set --prod LANDING_ORDERS_SECRET <значение>`
// и тем же значением — в переменной CRM_ORDERS_SECRET проекта лендинга на Vercel.

const http = httpRouter();

const str = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Сравнение без утечки по времени. */
function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

http.route({
  path: '/landing/order',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.LANDING_ORDERS_SECRET;
    if (!secret) return Response.json({ok: false, error: 'not_configured'}, {status: 503});

    const auth = request.headers.get('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!sameSecret(token, secret)) return Response.json({ok: false, error: 'unauthorized'}, {status: 401});

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return Response.json({ok: false, error: 'bad_request'}, {status: 400});
    }

    const data = {
      occasion: str(body.occasion, 80),
      date: str(body.date, 10),
      guests: Math.round(Number(body.guests)),
      name: str(body.name, 80),
      phone: str(body.phone, 40),
      comment: str(body.comment, 1000),
    };
    if (
      !data.occasion ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.date) ||
      !Number.isFinite(data.guests) ||
      data.guests < 1 ||
      data.guests > 5000 ||
      data.name.length < 2 ||
      data.phone.replace(/\D/g, '').length < 9
    ) {
      return Response.json({ok: false, error: 'invalid'}, {status: 400});
    }

    const id = await ctx.runMutation(internal.data.createLandingOrder, data);
    return Response.json({ok: true, id});
  }),
});

export default http;
