(() => {
  const api = window.PreviewEditor;
  if (!api || !Array.isArray(window.PreviewStock)) return;
  const get = id => document.getElementById(id);
  const draft = api.read() || api.defaults();
  const uid = () => {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  };
  let pendingUploads = 0;

  const create = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (label, action) => {
    const node = create('button', label);
    node.type = 'button';
    node.onclick = action;
    return node;
  };
  const fields = (...children) => {
    const group = create('div', '', 'fields');
    group.append(...children);
    return group;
  };
  const fold = label => {
    const node = create('details');
    const summary = create('summary', label);
    summary.append(create('span', '편집', 'edit-label'));
    summary.append(create('span', '', 'item-thumbnails'));
    node.append(summary);
    return node;
  };
  function status(message, error = false) {
    get('status').textContent = message;
    get('status').classList.toggle('error', error);
  }
  function field(label, obj, key, options = {}) {
    const wrap = create('label', label);
    const input = create(options.choices ? 'select' : options.multiline ? 'textarea' : 'input');
    if (options.choices) {
      for (const [value, text] of options.choices) input.add(new Option(text, value));
    } else if (!options.multiline) input.type = options.type || 'text';
    if (options.type === 'number') { input.min = 0; input.step = 1; }
    input.placeholder = options.placeholder || '';
    input.value = obj[key] ?? '';
    input.oninput = () => { obj[key] = options.type === 'number' ? Number(input.value) : input.value; };
    wrap.append(input);
    return wrap;
  }
  function toggle(label, obj, key) {
    const wrap = create('label', '', 'check');
    const input = create('input');
    input.type = 'checkbox';
    input.checked = obj[key] !== false;
    input.onchange = () => { obj[key] = input.checked; };
    wrap.append(input, document.createTextNode(label));
    return wrap;
  }
  function previewSource(value) {
    const src = api.safeUrl(value, 'image');
    return !src || src.startsWith('data:') || src.startsWith('https:') ? src : '../' + src;
  }
  function renderThumbnails(card, images) {
    const row = card.querySelector('.item-thumbnails');
    row.replaceChildren(...images.filter(([src]) => previewSource(src)).slice(0, 4).map(([src, label]) => {
      const image = create('img');
      image.src = previewSource(src);
      image.alt = label;
      image.loading = 'lazy';
      image.onerror = () => image.remove();
      return image;
    }));
  }
  function imageField(label, obj, key, {fallback = '', onChange = () => {}} = {}) {
    const section = fields();
    const url = field(label + ' 주소', obj, key, { placeholder: 'https://… 또는 이미지 파일 선택' });
    const urlInput = url.querySelector('input');
    const upload = create('label', label + ' 파일');
    const file = create('input');
    const preview = create('img', '', 'media-preview');
    preview.alt = label;
    const open = button('', () => {
      const dialog = get('imageDialog');
      const image = get('imageDialogContent');
      get('imageDialogTitle').textContent = label + ' 미리보기';
      image.alt = label;
      image.src = preview.src;
      dialog.showModal();
    });
    open.className = 'media-open';
    open.setAttribute('aria-label', label + ' 크게 보기');
    open.append(preview);
    const filename = create('small', '', 'media-name muted');
    function show() {
      const savedSrc = previewSource(obj[key]);
      const src = savedSrc || (!obj[key] ? previewSource(fallback) : '');
      open.hidden = !src;
      if (src) preview.src = src;
      else preview.removeAttribute('src');
      urlInput.value = savedSrc.startsWith('data:') ? '' : obj[key] || '';
      filename.textContent = savedSrc.startsWith('data:') ? '이미지 파일이 등록되어 있습니다.' :
        src && !savedSrc ? '현재 기본 이미지' : '';
    }
    const refresh = () => { show(); onChange(); };
    urlInput.addEventListener('change', refresh);
    preview.onerror = () => { open.hidden = true; filename.textContent = '이미지를 불러오지 못했습니다.'; };
    file.type = 'file';
    file.accept = 'image/jpeg,image/png,image/webp,image/gif';
    file.onchange = () => {
      const chosen = file.files[0];
      if (!chosen) return;
      if (!/^image\/(jpeg|png|webp|gif)$/.test(chosen.type) || chosen.size > 2 * 1024 * 1024) {
        status('이미지는 JPG·PNG·WebP·GIF, 최대 2MB까지 등록할 수 있습니다.', true);
        file.value = '';
        return;
      }
      const reader = new FileReader();
      pendingUploads++;
      reader.onload = () => { obj[key] = reader.result; refresh(); };
      reader.onerror = () => status('이미지를 읽지 못했습니다.', true);
      reader.onloadend = () => pendingUploads--;
      reader.readAsDataURL(chosen);
    };
    upload.append(file);
    show();
    section.append(url, upload, open, filename, button('이미지 지우기', () => { obj[key] = ''; file.value = ''; refresh(); }));
    return section;
  }
  function reorder(list, index, direction, render) {
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    render();
  }
  function orderControls(list, index, render) {
    const group = create('div', '', 'actions');
    const up = button('↑ 위로', () => reorder(list, index, -1, render));
    const down = button('↓ 아래로', () => reorder(list, index, 1, render));
    up.disabled = index === 0;
    down.disabled = index === list.length - 1;
    group.append(up, down);
    return group;
  }
  const linkField = item => field('이동 링크', item, 'link', { placeholder: '#/shop, #/faq 또는 https://…' });

  function renderBlocks(openId) {
    const list = get('blocks');
    list.replaceChildren();
    draft.blocks.forEach((item, index) => {
      const fixed = item.kind === 'fixed';
      const type = api.blockKinds[item.kind] || '상품 영역';
      const node = fold((index + 1) + '. ' + item.label + ' · ' + (item.enabled ? '사용' : '미사용'));
      node.open = item.id === openId;
      const updateThumbs = () => renderThumbnails(node, item.kind === 'hero'
        ? (item.slides || []).map((slide, i) => [slide.image, '메인 배너 ' + (i + 1)])
        : [[item.image, item.label]]);
      updateThumbs();
      const controls = orderControls(draft.blocks, index, () => renderBlocks(item.id));
      if (!fixed) controls.append(button('섹션 삭제', () => { draft.blocks.splice(index, 1); renderBlocks(); }));
      node.append(fields(controls));
      if (!fixed) {
        const enabled = toggle('사용', item, 'enabled');
        enabled.querySelector('input').addEventListener('change', () => renderBlocks(item.id));
        node.append(fields(enabled, field(item.kind === 'button' ? '버튼 이름' : '관리용 이름', item, 'label')));
      }
      if (item.kind === 'hero') {
        const render = () => renderBlocks(item.id);
        item.slides ||= [];
        const slides = fields(create('p', '이미지 한 장은 고정, 두 장 이상은 롤링으로 표시됩니다.', 'muted'));
        item.slides.forEach((slide, slideIndex) => {
          const card = create('div', '', 'slide');
          const order = orderControls(item.slides, slideIndex, render);
          order.append(button('이미지 항목 삭제', () => { item.slides.splice(slideIndex, 1); render(); }));
          card.append(create('h3', '롤링 이미지 ' + (slideIndex + 1)), order, imageField('배너 이미지', slide, 'image', {onChange:updateThumbs}), linkField(slide));
          slides.append(card);
        });
        slides.append(button('롤링 이미지 추가', () => { item.slides.push({ image: '', link: '' }); render(); }));
        node.append(slides);
      }
      if (item.kind === 'video') {
        node.append(fields(field('외부 영상 파일 주소', item, 'url', { placeholder: 'https://…/video.mp4' }),
          create('p', '브라우저에서 직접 열 수 있는 HTTPS 영상 파일 주소를 입력하세요. 기본 영상 주소를 비우면 테스트2의 기본 영상이 표시됩니다.', 'muted'),
          toggle('음소거 자동 재생', item, 'autoplay')));
      }
      if (item.kind === 'button') node.append(fields(field('보조 문구', item, 'caption'), linkField(item), imageField('버튼 이미지', item, 'image', {onChange:updateThumbs})));
      if (item.kind === 'banner') node.append(fields(imageField('배너 이미지', item, 'image', {onChange:updateThumbs}), linkField(item)));
      if (fixed) node.append(fields(create('p', type + ' · 상품 관리에 등록된 상품이 표시됩니다.', 'muted')));
      list.append(node);
    });
  }

  function stockProduct(product) {
    return {
      id: product.id, title: product.names.alpha, description: product.desc,
      image: 'assets/' + product.image, detailImage: 'assets/test1/product-detail-guide.png', type: product.type,
      price: product.device, options: product.plans.map(([name, price]) => ({ name, price })), enabled: true
    };
  }
  function renderProducts(openId) {
    const list = get('products');
    list.replaceChildren();
    const base = window.PreviewStock.map(stockProduct);
    const items = [...base.map(item => draft.products[item.id] || item), ...Object.values(draft.products).filter(item => !base.some(stock => stock.id === item.id))];
    const removed = items.filter(item => item.deleted === true);
    const deletedPanel = get('deletedProductsPanel');
    deletedPanel.hidden = removed.length === 0;
    get('deletedProductsCount').textContent = '(' + removed.length + ')';
    get('deletedProducts').replaceChildren(...removed.map(item => {
      const row = create('div', '', 'row deleted-product');
      row.append(create('p', item.title || '제목 없는 상품'), button('복구', () => {
        item.deleted = false;
        renderProducts(item.id);
        status('상품을 복구했습니다. 쇼핑몰에 반영하려면 저장 후 적용을 눌러주세요.');
      }));
      return row;
    }));
    for (const source of items.filter(item => item.deleted !== true)) {
      const card = fold(source.title + (source.enabled === false ? ' · 미사용' : ''));
      const updateThumbs = () => renderThumbnails(card, [[source.image, '대표 이미지'], [source.detailImage, '상세 이미지']]);
      updateThumbs();
      const mount = () => {
        if (card.children.length > 1) return;
        const item = draft.products[source.id] ||= source;
        card.append(fields(
          toggle('상품 목록에 표시', item, 'enabled'),
          field('상품 제목', item, 'title'),
          field('간단한 설명', item, 'description', { multiline: true }),
          field('상품 유형', item, 'type', { choices: [['5G','5G 라우터'],['LTE','LTE 라우터'],['EGG','에그'],['SIM','SIM / eSIM']] }),
          field('기본 판매가 (원)', item, 'price', { type: 'number' }),
          imageField('대표 이미지', item, 'image', {onChange:updateThumbs}), imageField('상품 상세 이미지', item, 'detailImage', {onChange:updateThumbs})
        ));
        const options = fields(create('h3', '상품 옵션'));
        const editor = fields();
        function showOptions() {
          editor.replaceChildren(...item.options.map((option, index) => {
            const row = fields(field('옵션명', option, 'name'), field('추가 금액 (원)', option, 'price', {type:'number'}),
              button('옵션 삭제', () => { item.options.splice(index, 1); showOptions(); }));
            row.classList.add('plan-editor');
            return row;
          }));
        }
        showOptions();
        options.append(editor, button('옵션 추가', () => { item.options.push({name:'',price:0}); showOptions(); }));
        const remove = button('상품 삭제', () => {
          item.deleted = true;
          renderProducts();
          get('deletedProductsPanel').open = true;
          status('삭제 목록으로 이동했습니다. 쇼핑몰에 반영하려면 저장 후 적용을 눌러주세요.');
        });
        remove.classList.add('danger');
        card.append(options, fields(remove));
      };
      card.addEventListener('toggle', () => { if (card.open) mount(); });
      if (source.id === openId) { card.open = true; mount(); }
      list.append(card);
    }
    if (!list.children.length) list.append(create('p', '표시할 상품이 없습니다.', 'muted'));
  }

  function validateUrl(value, type, context) {
    if (String(value || '').trim() && !api.safeUrl(value, type)) throw Error(context + ' 주소를 확인해주세요.');
  }
  function save() {
    try {
      if (pendingUploads) throw Error('이미지 파일을 읽는 중입니다. 조금 뒤에 다시 저장해주세요.');
      validateUrl(draft.logo, 'image', '로고 이미지');
      for (const item of draft.blocks) {
        validateUrl(item.link, 'link', item.label + ' 링크');
        validateUrl(item.image, 'image', item.label + ' 이미지');
        validateUrl(item.url, 'video', item.label + ' 영상');
        if (item.kind === 'video' && /(?:youtube\.com|youtu\.be)/i.test(item.url || '')) throw Error('동영상은 YouTube 주소 대신 직접 재생할 수 있는 HTTPS 파일 주소를 입력해주세요.');
        if (item.enabled && item.kind === 'button' && (!item.label.trim() || !item.link?.trim())) throw Error('사용하는 버튼에는 이름과 이동 링크가 필요합니다.');
        if (item.enabled && item.kind === 'banner' && item.id !== 'intro' && !item.image) throw Error('사용하는 서브 배너에는 이미지를 등록해주세요.');
        if (item.enabled && item.kind === 'video' && item.id !== 'video' && !item.url) throw Error('추가한 영상에 재생 주소를 입력해주세요.');
        if (item.enabled && item.kind === 'hero' && !item.slides?.some(slide => api.safeUrl(slide.image, 'image'))) throw Error('메인 배너에 이미지를 한 장 이상 등록해주세요.');
        for (const slide of item.slides || []) {
          validateUrl(slide.image, 'image', item.label + ' 롤링 이미지');
          validateUrl(slide.link, 'link', item.label + ' 롤링 링크');
        }
      }
      for (const item of Object.values(draft.products)) {
        if (item.deleted === true) continue;
        if (!item.title.trim()) throw Error('상품 제목을 입력해주세요.');
        if (!Number.isSafeInteger(item.price) || item.price < 0) throw Error(item.title + '의 기본 판매가를 확인해주세요.');
        if (item.options.some(option => !option.name.trim() || !Number.isSafeInteger(option.price) || option.price < 0)) throw Error(item.title + '의 옵션명과 추가 금액을 확인해주세요.');
        validateUrl(item.image, 'image', item.title + ' 대표 이미지');
        validateUrl(item.detailImage, 'image', item.title + ' 상세 이미지');
      }
      localStorage.setItem(api.key, JSON.stringify(draft));
      status('저장했습니다. 쇼핑몰 보기를 눌러 확인하세요.');
      return true;
    } catch (error) {
      status(error.name === 'QuotaExceededError' ? '브라우저 저장 공간이 부족합니다. 파일 크기를 줄이거나 HTTPS 이미지 주소를 사용해주세요.' : error.message, true);
      return false;
    }
  }
  get('layout').value = draft.layout;
  const showLayout = () => { get('homeEditor').hidden = draft.layout !== 'test2'; };
  get('layout').onchange = () => { draft.layout = get('layout').value; showLayout(); };
  get('logoFields').append(imageField('상단 로고', draft, 'logo', {fallback:'assets/test1/tron-logo.png'}));
  for (const [value, label] of Object.entries(api.blockKinds)) get('blockType').add(new Option(label, value));
  get('addBlock').onclick = () => {
    const kind = get('blockType').value;
    const item = { id: uid(), kind, label: api.blockKinds[kind], enabled: false };
    draft.blocks.push(item);
    renderBlocks(item.id);
  };
  get('addProduct').onclick = () => {
    const id = 'preview-' + uid();
    draft.products[id] = { id, title: '새 상품', description: '', type: '5G', price: 0, enabled: true, options: [] };
    renderProducts(id);
  };
  get('save').onclick = save;
  renderBlocks();
  renderProducts();
  showLayout();
  document.body.dataset.editorReady = 'true';
  for (const id of ['save', 'blockType', 'addBlock', 'addProduct']) get(id).disabled = false;
  status('기존 섹션과 상품을 불러왔습니다. 항목 오른쪽의 편집을 눌러 변경할 수 있습니다.');
})();
