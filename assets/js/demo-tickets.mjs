import { PDFDocument, rgb } from '../vendor/pdf-lib.mjs';
import fontkit from '../vendor/fontkit.mjs';
import { validateOrder, buildTickets } from '../../supabase/functions/send-tickets/tickets.mjs';
import { renderTicketsPdf } from '../../supabase/functions/send-tickets/pdf.mjs';

let catalogPromise;

function catalogFromDatabase(data) {
  return Object.fromEntries(data.movies.map((movie) => {
    const evening = movie.showtimes.find((showtime) => showtime.showtime_key === 'evening');
    const seats = Object.fromEntries(data.seat_layout.map((seat) => {
      return [seat.seat_id, {
        label: seat.display_label,
        price: Number(evening.price_uah) + (seat.seat_type === 'vip' ? 100 : 0),
      }];
    }));
    const showtimes = Object.fromEntries(movie.showtimes.map((showtime) => [showtime.showtime_key, {
      time: String(showtime.starts_at).slice(0, 5),
      delta: Number(showtime.price_uah) - Number(evening.price_uah),
      availableSeatIds: showtime.available_seat_ids,
    }]));
    return [movie.id, {
      title: movie.title,
      durationMinutes: Number(movie.duration_minutes),
      time: String(evening.starts_at).slice(0, 5),
      seats,
      showtimes,
    }];
  }));
}

export async function generateDemoTickets(order) {
  let catalog;
  if (typeof window !== 'undefined' && window.cinemaDataReady) {
    await window.cinemaDataReady;
    const data = window.cinemaTicketCatalogData || window.cinemaCatalogData;
    if (data) catalog = catalogFromDatabase(data);
  }
  if (!catalog) {
    catalogPromise ||= fetch(new URL('../../supabase/functions/send-tickets/catalog.json', import.meta.url))
      .then((response) => {
        if (!response.ok) throw new Error('Ticket catalog unavailable');
        return response.json();
      }).catch((error) => { catalogPromise = null; throw error; });
    catalog = await catalogPromise;
  }
  const tickets = await buildTickets(validateOrder(order, catalog), 'demo', catalog);
  const bytes = await renderTicketsPdf(tickets, { PDFDocument, rgb, fontkit });
  return { tickets, bytes };
}
