(() => {
  const auth = window.cinemaAuth;
  const demo = window.cinemaAuthConfig?.ticketDelivery !== 'email';
  const demoModule = new URL('./demo-tickets.mjs', document.currentScript.src).href;
  const root = new URL("../../", document.currentScript.src);
  const t = (value) => window.cinemaI18n?.t(value) || value;
  document.querySelectorAll('.cinema-hall').forEach((hall) => {
    const dialog = hall.querySelector('.hall-payment:not(.hall-selection-dialog)');
    const send = dialog.querySelector('.ticket-send');
    const payment = dialog.querySelector('.ticket-payment-actions');
    const confirmPayment = dialog.querySelector('.hall-confirm-payment');
    const emailActions = dialog.querySelector('.ticket-email-actions');
    const login = dialog.querySelector('.ticket-login');
    const status = dialog.querySelector('.ticket-status');
    const preview = dialog.querySelector('.ticket-preview');
    const download = dialog.querySelector('.ticket-download');
    const rows = hall.querySelector('.hall-rows');
    login.href = new URL('pages/register.html', root).href;
    let session = null;
    let busy = false;
    let lastOrder;
    let sentKey = '';
    let paidKey = '';
    let message = '';
    let failed = false;
    let downloadUrl;

    function clearDownload() {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
      download.hidden = true;
      download.removeAttribute('href');
    }
    clearDownload();

    const seatIds = () => [...rows.querySelectorAll('button.hall-seat--selected[data-seat-id]:not(:disabled)')]
      .map((seat) => seat.dataset.seatId).sort();
    const selectedShowtime = () => hall.dataset.showtime || 'evening';
    const orderKey = () => JSON.stringify([demo ? 'demo' : session?.user?.id, hall.dataset.movieId, selectedShowtime(), seatIds()]);

    function render() {
      const signedIn = !!session?.user?.email;
      const paid = Boolean(lastOrder && paidKey === lastOrder.key);
      payment.hidden = paid;
      emailActions.hidden = !paid;
      confirmPayment.disabled = busy || !seatIds().length;
      login.hidden = demo || signedIn;
      send.hidden = !paid || (!demo && !signedIn);
      send.disabled = busy || !paid || sentKey === lastOrder?.key;
      send.textContent = t(demo ? (busy ? 'Генеруємо PDF-квитки…' : 'Згенерувати PDF-квитки') : (busy ? 'Надсилаємо квитки…' : 'Надіслати квитки на пошту'));
      download.textContent = t('Завантажити квитки у PDF');
      status.textContent = t(message || (demo
        ? (paid ? 'Місця заброньовані до кінця київського дня. Згенеруйте PDF-квитки; гроші не списуються.' : 'Натисніть «Оплатити», щоб забронювати вибрані місця до кінця київського дня. Гроші не списуються.')
        : (paid ? (signedIn ? 'Місця заброньовані. Квитки у PDF надійдуть на пошту вашого акаунта.' : 'Увійдіть в акаунт, щоб отримати квитки на пошту.') : 'Натисніть «Оплатити», щоб забронювати місця та перейти до надсилання квитків.')));
      status.dataset.error = String(failed);
    }

    auth?.subscribe((next) => {
      if (!demo && session?.user?.id !== next?.user?.id) {
        clearDownload();
        preview.replaceChildren();
        message = '';
        sentKey = '';
        paidKey = '';
        failed = false;
        lastOrder = null;
      }
      session = next;
      render();
    });

    rows.addEventListener('click', (event) => {
      if (paidKey && event.target.closest('button.hall-seat:not(:disabled)')) {
        clearDownload();
        preview.replaceChildren();
        message = '';
        failed = false;
        paidKey = '';
        sentKey = '';
        lastOrder = null;
      }
      render();
    });

    document.addEventListener('cinema-showtime-change', () => {
      clearDownload();
      preview.replaceChildren();
      paidKey = '';
      sentKey = '';
      lastOrder = null;
      message = '';
      failed = false;
      render();
    });
    document.addEventListener('cinema-language-change', render);

    confirmPayment.addEventListener('click', async () => {
      const selected = seatIds();
      if (busy || !selected.length) return;
      if (!auth?.reserveSeats) {
        failed = true;
        message = 'Не вдалося підключити бронювання. Оновіть сторінку та повторіть.';
        render();
        return;
      }
      const key = orderKey();
      lastOrder = {
        key,
        requestId: crypto.randomUUID(),
        movieId: hall.dataset.movieId,
        seats: selected,
        showtime: selectedShowtime(),
        showtimeId: hall.dataset.showtimeId,
      };
      busy = true;
      failed = false;
      message = 'Бронюємо вибрані місця…';
      render();
      try {
        const result = await auth.reserveSeats({
          reservationId: lastOrder.requestId,
          showtimeId: lastOrder.showtimeId,
          seatIds: lastOrder.seats,
        });
        paidKey = key;
        message = demo
          ? 'Місця заброньовані до кінця київського дня. Згенеруйте PDF-квитки; гроші не списуються.'
          : 'Демонстраційну оплату підтверджено, а місця заброньовані до кінця київського дня. Тепер можна надіслати квитки на пошту.';
        const states = lastOrder.seats.map((seatId) => ({
          show_date: result.show_date,
          showtime_id: result.showtime_id,
          seat_id: seatId,
          is_available: false,
          reserved_at: new Date().toISOString(),
        }));
        if (window.cinemaApplySeatStates) window.cinemaApplySeatStates(states);
        else document.dispatchEvent(new CustomEvent('cinema-seat-state-change', { detail: states }));
      } catch (error) {
        lastOrder = null;
        failed = true;
        if (error.code === 'seat_unavailable') {
          try {
            const states = await auth.refreshSeatStates();
            window.cinemaApplySeatStates?.(states);
          } catch { /* Keep the database conflict message if refresh is unavailable. */ }
        }
        message = error.code === 'seat_unavailable'
          ? 'Одне або кілька місць уже зайняті. Схему оновлено — виберіть інші місця.'
          : error.code === 'showtime_unavailable'
            ? 'Цей сеанс більше недоступний. Оновіть сторінку та виберіть інший.'
            : error.code === 'invalid_seat'
              ? 'Не вдалося перевірити вибрані місця. Оновіть сторінку та спробуйте ще раз.'
              : 'Не вдалося забронювати місця через Supabase. Перевірте підключення та повторіть.';
        console.error('Seat reservation failed:', error);
      } finally {
        busy = false;
        render();
      }
    });

    send.addEventListener('click', async () => {
      if (busy || !lastOrder || paidKey !== lastOrder.key || (!demo && (!auth || !session?.user?.email))) return;
      const key = lastOrder.key;
      if (key === sentKey) return;
      const order = { requestId: lastOrder.requestId, movieId: lastOrder.movieId, seats: lastOrder.seats, showtime: lastOrder.showtime };
      const accountId = session?.user?.id;
      busy = true;
      failed = false;
      message = demo ? 'Генеруємо PDF-квитки…' : 'Надсилаємо квитки…';
      render();
      try {
        const result = demo ? await (window.cinemaDemoTickets || (await import(demoModule)).generateDemoTickets)(order) : await auth.sendTicketEmail(order);
        if ((!demo && session?.user?.id !== accountId) || key !== lastOrder?.key) return;
        if (demo) {
          clearDownload();
          downloadUrl = URL.createObjectURL(new Blob([result.bytes], { type: 'application/pdf' }));
          download.href = downloadUrl;
          download.download = `kadr-demo-tickets-${order.requestId}.pdf`;
          download.hidden = false;
        }
        sentKey = key;
        message = demo
          ? 'PDF-квитки готові. Бронювання діє до кінця київського дня; лист на пошту не надсилався, гроші не списувалися.'
          : 'Квитки передано поштовому сервісу. Перевірте пошту та папку «Спам».';
        preview.replaceChildren(...result.tickets.map((ticket) => {
          const card = document.createElement('article');
          card.className = 'ticket-card';
          const fields = [
            ['Номер квитка', ticket.number],
            ['Номер місця', ticket.seat],
            ['Вартість', `${ticket.price} ₴`],
            ['Назва сеансу', ticket.sessionName],
            ['Тривалість', `${ticket.durationMinutes} хв`],
          ];
          fields.forEach(([label, value]) => {
            const line = document.createElement('p');
            const name = document.createElement('strong');
            name.textContent = `${label}: `;
            const content = document.createElement('span');
            content.textContent = value;
            if (label === 'Номер квитка') content.dataset.noTranslate = '';
            line.append(name, content);
            card.append(line);
          });
          return card;
        }));
      } catch (error) {
        if ((!demo && session?.user?.id !== accountId) || key !== lastOrder?.key) return;
        failed = true;
        if (error.code === 'auth_required') session = null;
        message = demo ? 'Не вдалося сформувати PDF-квитки. Спробуйте ще раз.' : error.code === 'auth_required' ? 'Увійдіть в акаунт, щоб отримати квитки на пошту.'
          : error.code === 'rate_limit' ? 'Забагато запитів квитків. Спробуйте пізніше.'
          : error.code === 'in_progress' ? 'Квитки вже надсилаються. Зачекайте пів хвилини та повторіть.'
          : error.code === 'pdf_generation_failed' ? 'Не вдалося сформувати PDF-квитки. Спробуйте ще раз.'
          : ['ticket_service_unavailable', 'service_unavailable', 'server_not_configured', 'email_not_configured', 'ticket_storage_unavailable'].includes(error.code) ? 'Надсилання квитків поки недоступне. Зверніться до адміністратора сайту.'
          : 'Не вдалося надіслати квитки. Спробуйте ще раз. Якщо помилка повторюється, зверніться до адміністратора.';
      } finally {
        busy = false;
        render();
      }
    });
    render();
  });
})();
