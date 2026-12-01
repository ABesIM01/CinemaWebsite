(() => {
  const pageMovieId = () => document.querySelector('.cinema-hall')?.dataset.movieId;
  const timeText = (value) => String(value || '').slice(0, 5);
  const money = (value) => `${Number(value).toLocaleString('uk-UA')} ₴`;

  function selectedShowtime(movie) {
    const choices = movie.showtimes || [];
    const requested = new URLSearchParams(location.search).get('showtime');
    let saved = null;
    try { saved = localStorage.getItem(`cinema-showtime:${movie.id}`); } catch { /* Optional preference. */ }
    return choices.find((item) => item.showtime_key === requested)
      || choices.find((item) => item.showtime_key === saved)
      || choices.find((item) => item.showtime_key === 'evening')
      || choices[0];
  }

  function setSession(session, choice) {
    if (!session || !choice) return;
    const time = session.querySelector('time');
    const price = session.querySelector('strong');
    const values = session.querySelectorAll(':scope > div');
    const availability = values[1]?.querySelector('span:last-child');
    if (time) time.textContent = timeText(choice.starts_at);
    if (price) price.innerHTML = `${Number(choice.price_uah)} <small>₴</small>`;
    if (availability) {
      availability.textContent = `${choice.available_count} місць`;
      availability.classList.toggle('few-seats', choice.available_count <= 8);
    }
  }

  function renderSeatMap(hall, movie, choice, seatLayout) {
    const container = hall.querySelector('.hall-rows');
    if (!container || !choice) return;
    const available = new Set(choice.available_seat_ids || []);
    const standardPrice = Number(choice.price_uah);
    const vipPrice = standardPrice + 100;
    const grouped = new Map();
    seatLayout.forEach((seat) => {
      if (!grouped.has(Number(seat.row_number))) grouped.set(Number(seat.row_number), []);
      grouped.get(Number(seat.row_number)).push(seat);
    });

    container.replaceChildren();
    const addTier = (isVip) => {
      const tier = document.createElement('p');
      tier.className = `hall-tier${isVip ? ' hall-tier--vip' : ''}`;
      tier.textContent = `${isVip ? 'VIP-дивани' : 'Звичайні місця'} · ${money(isVip ? vipPrice : standardPrice)}${isVip ? ' за місце' : ''}`;
      container.append(tier);
    };

    for (const [rowNumber, seats] of grouped) {
      if (rowNumber === 1) addTier(false);
      if (rowNumber === 7) addTier(true);
      const isVip = seats[0]?.seat_type === 'vip';
      const row = document.createElement('div');
      row.className = `hall-row${isVip ? ' hall-row--vip' : ''}`;
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', isVip ? `Ряд ${rowNumber}, VIP-дивани` : `Ряд ${rowNumber}`);
      const leftNumber = document.createElement('span');
      leftNumber.className = 'hall-row-number';
      leftNumber.setAttribute('aria-hidden', 'true');
      leftNumber.textContent = String(rowNumber);
      row.append(leftNumber);

      seats.sort((a, b) => Number(a.seat_number) - Number(b.seat_number)).forEach((seat) => {
        const seatNumber = Number(seat.seat_number);
        if (seatNumber === (isVip ? 3 : 6)) {
          const aisle = document.createElement('span');
          aisle.className = 'hall-aisle';
          aisle.setAttribute('aria-hidden', 'true');
          row.append(aisle);
        }
        const isAvailable = available.has(seat.seat_id);
        const price = seat.seat_type === 'vip' ? vipPrice : standardPrice;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `hall-seat${isVip ? ' hall-seat--vip' : ''}${isAvailable ? '' : ' hall-seat--occupied'}`;
        button.dataset.price = String(price);
        button.dataset.seatId = seat.seat_id;
        button.dataset.seatLabel = seat.display_label;
        button.title = `${seat.display_label} — ${money(price)}`;
        button.setAttribute('aria-label', `${seat.display_label}, ${money(price)}: ${isAvailable ? 'вільне' : 'зайняте'}`);
        button.textContent = String(seatNumber);
        if (isAvailable) button.setAttribute('aria-pressed', 'false');
        else button.disabled = true;
        row.append(button);
      });

      const rightNumber = document.createElement('span');
      rightNumber.className = 'hall-row-number';
      rightNumber.setAttribute('aria-hidden', 'true');
      rightNumber.textContent = String(rowNumber);
      row.append(rightNumber);
      container.append(row);
    }
  }

  function hydrateHome(movies) {
    const byId = new Map(movies.map((movie) => [movie.id, movie]));
    document.querySelectorAll('.movie-card[id]').forEach((card) => {
      const movie = byId.get(card.id);
      if (!movie) return;
      const poster = card.querySelector('.poster img');
      if (poster) {
        poster.src = movie.poster_url;
        poster.alt = `Постер фільму ${movie.title}`;
      }
      const format = card.querySelector('.poster-tag');
      const age = card.querySelector('.poster-age');
      if (format) format.textContent = movie.format_label;
      if (age) age.textContent = movie.age_rating;
      const genre = card.querySelector('.genre');
      if (genre) {
        genre.replaceChildren(document.createTextNode(movie.genres_uk.join(', ')));
        const duration = document.createElement('span');
        duration.textContent = `${movie.duration_minutes} хв`;
        genre.append(' ', duration);
      }
      card.querySelectorAll('h3 a').forEach((link) => { link.textContent = movie.title; });
      const posterLink = card.querySelector('.poster-link');
      if (posterLink) posterLink.setAttribute('aria-label', `Про фільм: ${movie.title}`);
      setSession(card.querySelector('.session'), movie.evening_showtime);
    });

    const template = document.querySelector('#more-premieres');
    const features = [
      ...document.querySelectorAll('.hero-grid .feature'),
      ...(template ? template.content.querySelectorAll('.feature') : []),
    ];
    features.forEach((feature) => {
      const movie = byId.get(feature.dataset.movieId);
      if (!movie) return;
      feature.dataset.videoId = movie.trailer_video_id;
      feature.dataset.clipStart = String(movie.trailer_clip_start_seconds);
      const image = feature.querySelector('.feature-visual img');
      if (image) {
        image.src = movie.hero_url;
        image.alt = `${movie.title} — зображення з трейлера`;
      }
      const age = feature.querySelector('.feature-top .age');
      const meta = feature.querySelector('.feature-meta');
      const title = feature.querySelector('.feature-content h3');
      const synopsis = feature.querySelector('.feature-bottom > p');
      if (age) age.textContent = movie.age_rating;
      if (meta) meta.textContent = `${movie.genres_uk.join(', ')} ${movie.duration_minutes} хв`;
      if (title) title.textContent = movie.title;
      if (synopsis) synopsis.textContent = movie.synopsis_uk;
      feature.setAttribute('aria-label', `${movie.sort_order} з ${movies.length}: ${movie.title}`);
    });
  }

  function hydrateMoviePage(movies, seatLayout) {
    const id = pageMovieId();
    const movie = movies.find((item) => item.id === id);
    if (!movie) return;
    document.title = `${movie.title} — КАДР`;
    const poster = document.querySelector('.movie-page .poster img');
    if (poster) {
      poster.src = movie.poster_url;
      poster.alt = `Постер фільму ${movie.title}`;
    }
    const title = document.querySelector('#movie-title');
    if (title) title.textContent = movie.title;
    const synopsis = document.querySelector('.movie-synopsis > p');
    if (synopsis) synopsis.textContent = movie.synopsis_uk;

    const facts = document.querySelectorAll('.movie-facts dd');
    const hours = Math.floor(Number(movie.duration_minutes) / 60);
    const minutes = Number(movie.duration_minutes) % 60;
    const duration = hours ? `${movie.duration_minutes} хв (${hours} год ${minutes} хв)` : `${movie.duration_minutes} хв`;
    [movie.original_title, movie.release_year, movie.director, duration, movie.genres_uk.join(', ')].forEach((value, index) => {
      if (facts[index]) facts[index].textContent = String(value);
    });
    const cast = document.querySelector('.movie-cast');
    if (cast) cast.replaceChildren(...movie.cast_uk.map((name) => {
      const item = document.createElement('li');
      item.textContent = name;
      return item;
    }));
    const official = document.querySelector('.movie-source');
    if (official) official.href = movie.official_url;

    const trailer = document.querySelector('.movie-trailer');
    if (trailer) {
      trailer.dataset.videoId = movie.trailer_video_id;
      const link = trailer.querySelector('.trailer-external');
      if (link) link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(movie.trailer_video_id)}`;
    }

    const evening = movie.evening_showtime || movie.showtimes[0];
    setSession(document.querySelector('.movie-schedule .session'), evening);
    const hall = document.querySelector('.cinema-hall');
    if (hall) {
      const choice = selectedShowtime(movie);
      if (choice) {
        hall.dataset.showtime = choice.showtime_key;
        hall.dataset.showtimeId = choice.id;
        hall.dataset.room = String(choice.hall_number);
        hall.dataset.sessionTime = timeText(choice.starts_at);
        renderSeatMap(hall, movie, choice, seatLayout);
        const hallTime = hall.querySelector('.hall-session time');
        const freeCount = hall.querySelector('.hall-session span:nth-child(2) strong');
        if (hallTime) hallTime.textContent = timeText(choice.starts_at);
        if (freeCount) freeCount.textContent = String(choice.available_count);
      }
    }

    document.querySelectorAll('.related-links a').forEach((link) => {
      const path = new URL(link.href, location.href).pathname;
      const slug = path.split('/').pop().replace(/\.html$/, '');
      const related = movies.find((item) => item.id === slug);
      if (!related) return;
      const image = link.querySelector('img');
      const label = link.querySelector('span');
      if (image) {
        image.src = related.poster_url;
        image.alt = '';
      }
      if (label) label.textContent = related.title;
    });
  }

  function cinemaApiUrls() {
    const urls = [];
    const isLocal = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
    if (location.protocol !== 'file:') urls.push(new URL('/api/cinema.php', location.href).href);
    if (isLocal || location.protocol === 'file:') {
      urls.push('http://127.0.0.1:8000/api/cinema.php');
      urls.push('http://localhost:8000/api/cinema.php');
    }
    return [...new Set(urls)];
  }

  async function fetchCinemaData() {
    let lastError;
    for (const url of cinemaApiUrls()) {
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error(`Cinema API returned ${response.status} at ${url}`);
        const payload = await response.json();
        const data = payload?.data;
        if (!Array.isArray(data?.movies) || !Array.isArray(data?.seat_layout)) {
          throw new Error(`Cinema API returned an invalid catalog at ${url}`);
        }
        return data;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('Cinema API is unavailable');
  }

  function showCatalogFallbackNotice() {
    const main = document.querySelector('main');
    if (!main || document.querySelector('.cinema-data-notice')) return;
    const notice = document.createElement('p');
    notice.className = 'cinema-data-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = 'Не вдалося оновити каталог із Supabase. Показані резервні дані сторінки; запустіть PHP-сервер командою php -S localhost:8000.';
    main.prepend(notice);
  }

  window.cinemaDataReady = fetchCinemaData()
    .then((data) => {
      const movies = data.movies;
      const seatLayout = data.seat_layout;
      hydrateHome(movies);
      hydrateMoviePage(movies, seatLayout);
      document.dispatchEvent(new CustomEvent('cinema-data-ready', { detail: data }));
      return data;
    })
    .catch((error) => {
      console.error('Cinema data could not be loaded from Supabase:', error);
      showCatalogFallbackNotice();
      return null;
    });
})();
