(() => {
  const key = 'roam-preview-editor-v1';
  const layouts = ['test1', 'test2', 'test3'];
  const blockKinds = { banner: '서브 배너', hero: '메인 배너', video: '영상', button: '버튼' };
  const block = (id, kind, label, props = {}) => ({ id, kind, label, enabled: true, ...props });
  const defaults = () => ({
    layout: 'test2',
    blocks: [
      block('intro', 'banner', '상단 안내 배너'),
      block('hero', 'hero', '메인 배너', { slides: [{ image: 'assets/test2-5g500-main-banner.png', link: '' }] }),
      block('video', 'video', '동영상 배너'),
      block('new', 'button', '처음이라면 비교하고 선택하세요', { caption: '신규 구매 · 보안을 위한 선택', link: '#/shop' }),
      block('extend', 'button', '마이페이지에서 안전 결제', { caption: '기존 고객 · 이용기간 즉시 연장', link: '#/my/devices' }),
      block('best', 'fixed', '베스트셀러 상품'),
      block('guide', 'button', '이용안내', { link: '#/guide' }),
      block('faq', 'button', '자주하는 질문', { link: '#/faq' })
    ],
    products: {}
  });

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && layouts.includes(saved.layout)) {
        const blocks = Array.isArray(saved.blocks) && saved.blocks.length && saved.blocks.every(item =>
          item && typeof item.id === 'string' && typeof item.label === 'string'
        ) ? saved.blocks : defaults().blocks;
        const products = saved.products && typeof saved.products === 'object' && !Array.isArray(saved.products)
          ? Object.fromEntries(Object.entries(saved.products).filter(([id, item]) =>
            item && id === item.id && typeof item.title === 'string' && Array.isArray(item.options) &&
            item.options.every(option => option && typeof option.name === 'string')
          ))
          : {};
        return { ...saved, blocks, products };
      }
    } catch {}
    return null;
  }

  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function safeUrl(value, type) {
    const url = String(value ?? '').trim();
    if (!url) return '';
    if (type === 'link' && /^#\/[a-z\d/_-]*$/i.test(url)) return url;
    if (type === 'image' && (/^(?:\.\/)?assets\/[a-z\d/_.-]+$/i.test(url) || /^data:image\/(png|jpeg|webp|gif);base64,[a-z\d+/=]+$/i.test(url))) return url;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return parsed.href;
    } catch {}
    return '';
  }

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function withLink(child, value) {
    const href = safeUrl(value, 'link');
    if (!href) return child;
    const anchor = element('a');
    anchor.href = href;
    if (!href.startsWith('#')) { anchor.target = '_blank'; anchor.rel = 'noopener'; }
    anchor.append(child);
    return anchor;
  }

  function picture(src, label) {
    const img = new Image();
    img.src = safeUrl(src, 'image');
    img.alt = label;
    return img;
  }

  let galleryTimer;
  function gallery(block) {
    const slides = (block.slides || []).filter(slide => safeUrl(slide.image, 'image'));
    if (!slides.length) return null;
    const frame = element('figure', 'test2-banner editor-gallery');
    const stage = element('div', 'editor-gallery-stage');
    frame.append(stage);
    let index = 0;
    const show = () => stage.replaceChildren(withLink(picture(slides[index].image, block.label), slides[index].link));
    show();
    if (slides.length < 2) return frame;
    const controls = element('div', 'editor-gallery-controls');
    for (const [direction, label] of [[-1, '이전 배너'], [1, '다음 배너']]) {
      const button = element('button', 'btn btn-ghost', label);
      button.type = 'button';
      button.onclick = () => { index = (index + direction + slides.length) % slides.length; show(); };
      controls.append(button);
    }
    frame.append(controls);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      galleryTimer = setInterval(() => {
        if (frame.matches(':hover') || frame.contains(document.activeElement) || document.hidden) return;
        index = (index + 1) % slides.length;
        show();
      }, 5000);
    }
    return frame;
  }

  function applyHome(app, settings, layout) {
    clearInterval(galleryTimer);
    if (!settings || layout !== 'test2') return;
    const home = app.querySelector('.test2-home');
    if (!home) return;
    const native = Object.fromEntries([
      ['intro', '.test2-intro'], ['video', '.test2-video'],
      ['best', '.test2-bestsellers'], ['reviews', '.social-proof']
    ].map(([id, selector]) => [id, home.querySelector(selector)]));
    const blocks = [];
    for (const item of settings.blocks) {
      if (!item.enabled) continue;
      let node;
      if (item.kind === 'fixed') node = native[item.id];
      if (item.kind === 'hero') node = gallery(item);
      if (item.kind === 'banner') {
        if (safeUrl(item.image, 'image')) {
          node = element('figure', 'test2-banner');
          node.append(withLink(picture(item.image, item.label), item.link));
        } else if (native[item.id]) node = withLink(native[item.id], item.link);
      }
      if (item.kind === 'video') {
        const url = safeUrl(item.url, 'video');
        if (url) {
          node = element('section', 'test2-video');
          const video = element('video');
          video.src = url;
          video.muted = video.defaultMuted = true;
          video.playsInline = video.controls = video.loop = true;
          video.autoplay = item.autoplay !== false;
          video.setAttribute('aria-label', item.label);
          node.append(video);
        } else {
          node = native[item.id];
          if (item.autoplay === false && node) {
            const player = node.querySelector('[data-youtube-id]');
            if (player) player.dataset.autoplay = '0';
            const video = node.querySelector('video');
            if (video) video.autoplay = false;
          }
        }
      }
      if (item.kind === 'button') {
        node = element('div', 'editor-home-button');
        const customImage = safeUrl(item.image, 'image');
        let content;
        if (customImage) {
          content = picture(customImage, item.label);
        } else {
          content = element('div', 'test2-action');
          const copy = element('span', 'test2-action-copy');
          if (item.caption) copy.append(element('span', 'test2-action-label', item.caption));
          copy.append(element('strong', '', item.label));
          content.append(copy, element('span', 'test2-action-arrow', '›'));
        }
        node.append(withLink(content, item.link));
      }
      if (node) blocks.push(node);
    }
    home.classList.add('editor-home');
    home.replaceChildren(...blocks, ...[native.reviews].filter(Boolean));
  }

  window.PreviewEditor = { key, layouts, blockKinds, defaults, read, escape, safeUrl, applyHome };
})();
