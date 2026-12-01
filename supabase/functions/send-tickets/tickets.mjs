export class TicketError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

const legacyShowtimeOptions = {
  morning: { time: '10:30', delta: -20 },
  day: { time: '14:00', delta: -10 },
  evening: { time: null, delta: 0 },
  late: { time: '21:15', delta: 20 },
};

export function validateOrder(input, catalog) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TicketError('invalid_order');
  const { requestId, movieId, seats, showtime } = input;
  if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) throw new TicketError('invalid_order');
  if (typeof movieId !== 'string' || !Object.hasOwn(catalog, movieId)) throw new TicketError('invalid_order');
  const movie = catalog[movieId];
  const options = movie.showtimes || legacyShowtimeOptions;
  const selectedShowtime = showtime || 'evening';
  if (!Object.hasOwn(options, selectedShowtime)) throw new TicketError('invalid_order');
  if (!Array.isArray(seats) || !seats.length || seats.length > 5 || new Set(seats).size !== seats.length) throw new TicketError('invalid_order');
  const availableSeats = options[selectedShowtime].availableSeatIds;
  if (seats.some((id) => typeof id !== 'string' || !Object.hasOwn(movie.seats, id)
    || (Array.isArray(availableSeats) && !availableSeats.includes(id)))) throw new TicketError('invalid_seat');
  return { requestId: requestId.toLowerCase(), movieId, seats: [...seats].sort(), ...(showtime ? { showtime } : {}) };
}

export async function buildTickets(order, userId, catalog) {
  const movie = catalog[order.movieId];
  const option = (movie.showtimes || legacyShowtimeOptions)[order.showtime || 'evening'];
  return Promise.all(order.seats.map(async (id) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId}/${order.requestId}/${order.movieId}/${id}`));
    const number = 'KADR-' + [...new Uint8Array(digest)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
    return { number, seat: movie.seats[id].label, price: movie.seats[id].price + (option.delta || 0),
      sessionName: `${movie.title} · ${option.time || movie.time}`, durationMinutes: movie.durationMinutes };
  }));
}

export async function loadCinemaCatalog(admin) {
  const [moviesResult, showtimesResult, seatsResult, availabilityResult] = await Promise.all([
    admin.from('movies').select('id,title,duration_minutes').eq('is_active', true),
    admin.from('movie_showtimes').select('id,movie_id,showtime_key,starts_at,price_uah,is_active').eq('is_active', true),
    admin.from('seat_layout').select('seat_id,seat_type,display_label'),
    admin.from('showtime_seats').select('showtime_id,seat_id').eq('is_available', true),
  ]);
  const error = moviesResult.error || showtimesResult.error || seatsResult.error || availabilityResult.error;
  if (error) throw error;

  const availableByShowtime = new Map();
  for (const row of availabilityResult.data || []) {
    if (!availableByShowtime.has(row.showtime_id)) availableByShowtime.set(row.showtime_id, []);
    availableByShowtime.get(row.showtime_id).push(row.seat_id);
  }
  const showtimesByMovie = new Map();
  for (const row of showtimesResult.data || []) {
    if (!showtimesByMovie.has(row.movie_id)) showtimesByMovie.set(row.movie_id, []);
    showtimesByMovie.get(row.movie_id).push({
      id: row.id,
      key: row.showtime_key,
      time: String(row.starts_at).slice(0, 5),
      price: Number(row.price_uah),
      availableSeatIds: availableByShowtime.get(row.id) || [],
    });
  }

  const catalog = Object.create(null);
  for (const movie of moviesResult.data || []) {
    const sessions = showtimesByMovie.get(movie.id) || [];
    const eveningPrice = sessions.find((session) => session.key === 'evening')?.price;
    if (eveningPrice === undefined) continue;
    catalog[movie.id] = {
      title: movie.title,
      durationMinutes: Number(movie.duration_minutes),
      time: sessions.find((session) => session.key === 'evening')?.time,
      seats: Object.fromEntries((seatsResult.data || []).map((seat) => [seat.seat_id, {
        label: seat.display_label,
        price: eveningPrice + (seat.seat_type === 'vip' ? 100 : 0),
      }])),
      showtimes: Object.fromEntries(sessions.map((session) => [session.key, {
        time: session.time,
        delta: session.price - eveningPrice,
        availableSeatIds: session.availableSeatIds,
      }])),
    };
  }
  return catalog;
}

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

export function ticketFields(ticket) {
  return [
    ['Номер квитка', ticket.number],
    ['Номер місця', ticket.seat],
    ['Вартість', `${ticket.price} ₴`],
    ['Назва сеансу', ticket.sessionName],
    ['Тривалість', `${ticket.durationMinutes} хв`],
  ];
}

export function renderTicketEmail(tickets) {
  const note = 'Демонстраційні квитки. Оплата не здійснювалася, місця не заброньовано.';
  const text = tickets.map((ticket) => ticketFields(ticket).map(([label, value]) => `${label}: ${value}`).join('\n')).join('\n\n') + `\n\n${note}`;
  const html = `<!doctype html><html lang="uk"><body style="margin:0;background:#f4f4f6;padding:24px;font-family:Arial,sans-serif;color:#19191f"><main style="max-width:600px;margin:auto">
    ${tickets.map((ticket) => `<table role="presentation" width="100%" cellspacing="0" style="background:white;border:1px solid #dddde4;border-radius:12px;margin-bottom:20px;padding:20px">${ticketFields(ticket).map(([label, value], index) => `<tr><td style="padding:10px 0;${index === 0 ? 'font-size:18px;font-weight:bold;color:#c82823;' : ''}"><div style="font-size:12px;color:#62626e;margin-bottom:4px">${escapeHtml(label)}</div><div style="overflow-wrap:anywhere">${escapeHtml(value)}</div></td></tr>`).join('')}</table>`).join('')}
    <p style="font-size:12px;color:#62626e">${note}</p></main></body></html>`;
  return { html, text };
}
