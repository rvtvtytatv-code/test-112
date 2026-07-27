(() => {
  const menuToggle = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.main-nav');

  function closeMenu() {
    nav?.classList.remove('is-open');
    menuToggle?.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('menu-open');
  }

  menuToggle?.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    menuToggle.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('menu-open', open);
  });

  nav?.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeMenu));

  if (window.matchMedia('(pointer: fine)').matches) {
    window.addEventListener('pointermove', (event) => {
      document.documentElement.style.setProperty('--pointer-x', `${event.clientX}px`);
      document.documentElement.style.setProperty('--pointer-y', `${event.clientY}px`);
    }, { passive: true });
  }

  const revealItems = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    revealItems.forEach((item) => observer.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add('is-visible'));
  }

  document.querySelectorAll('[data-video-card]').forEach((card) => {
    const video = card.querySelector('video');
    const toggle = card.querySelector('.play-toggle');
    if (!video) return;

    const markReady = () => card.classList.add('is-ready');
    if (video.readyState >= 2) markReady();
    video.addEventListener('loadeddata', markReady, { once: true });

    const updateToggle = () => {
      if (!toggle) return;
      toggle.textContent = video.paused ? 'PLAY' : 'PAUSE';
      toggle.setAttribute('aria-label', video.paused ? 'Воспроизвести видео' : 'Поставить видео на паузу');
    };

    toggle?.addEventListener('click', () => {
      if (video.paused) video.play().catch(() => {});
      else video.pause();
      updateToggle();
    });

    video.addEventListener('play', updateToggle);
    video.addEventListener('pause', updateToggle);
  });

  const form = document.querySelector('#lead-form');
  const status = document.querySelector('#form-status');
  const submit = form?.querySelector('button[type="submit"]');

  function setStatus(message, type = '') {
    if (!status) return;
    status.textContent = message;
    status.className = `form-status ${type}`.trim();
  }

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    setStatus('');

    if (!form.checkValidity()) {
      form.reportValidity();
      setStatus('Проверьте обязательные поля.', 'error');
      return;
    }

    const data = Object.fromEntries(new FormData(form).entries());
    const buttonText = submit?.querySelector('span');
    if (submit) submit.disabled = true;
    if (buttonText) buttonText.textContent = 'СИГНАЛ ОТПРАВЛЯЕТСЯ...';

    try {
      const response = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.name,
          contact: data.contact,
          company: data.company,
          projectType: data.projectType,
          message: data.message,
          website: data.website,
          page: window.location.href
        })
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Не удалось отправить заявку.');

      form.reset();
      setStatus('СИГНАЛ ПРИНЯТ. Заявка отправлена менеджеру в Telegram.', 'success');
    } catch (error) {
      setStatus(error.message || 'Ошибка отправки. Попробуйте ещё раз.', 'error');
    } finally {
      if (submit) submit.disabled = false;
      if (buttonText) buttonText.textContent = 'ОТПРАВИТЬ СИГНАЛ';
    }
  });

  const year = document.querySelector('#year');
  if (year) year.textContent = new Date().getFullYear();
})();
